// Klantaccounts via Shopify's Customer Account API (Headless-kanaal).
//
// Inloggen gaat niet met een wachtwoord: Shopify toont een eigen inlogscherm
// waar de klant een eenmalige code per e-mail krijgt. Een nieuw e-mailadres
// krijgt daarbij automatisch een account. Wij doen de OAuth-stappen (met PKCE)
// helemaal in de browser, zodat de site statisch kan blijven.
//
// Nodig in .env:
//   PUBLIC_SHOPIFY_SHOP_ID              – nummer van de winkel (uit gid://shopify/Shop/…)
//   PUBLIC_SHOPIFY_CUSTOMER_CLIENT_ID   – Client ID uit Headless → Customer Account API

import { shopifyFetch } from './shopify.js';

const shopId = import.meta.env.PUBLIC_SHOPIFY_SHOP_ID;
const clientId = import.meta.env.PUBLIC_SHOPIFY_CUSTOMER_CLIENT_ID;
const API_VERSION = '2026-10';

const AUTH_BASE = `https://shopify.com/authentication/${shopId}`;
const GRAPHQL_URL = `https://shopify.com/${shopId}/account/customer/api/${API_VERSION}/graphql`;

export const TOKEN_KEY = 'customerToken';
const PENDING_KEY = 'customerLogin';

export const isConfigured = Boolean(shopId && clientId);

const callbackUrl = () => `${location.origin}/account/callback`;

// ---------- Opslag ----------

function readToken() {
  try {
    return JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null');
  } catch {
    return null;
  }
}

function saveToken(data, previous = {}) {
  const token = {
    accessToken: data.access_token,
    // Bij verversen stuurt Shopify niet altijd een nieuwe refresh/id token mee
    refreshToken: data.refresh_token ?? previous.refreshToken,
    idToken: data.id_token ?? previous.idToken,
    // Een minuut marge, zodat een token niet halverwege een verzoek verloopt
    expiresAt: new Date(Date.now() + (data.expires_in - 60) * 1000).toISOString(),
  };
  localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  return token;
}

function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

/** Is er een sessie? (Een verlopen token telt mee, die verversen we.) */
export function isLoggedIn() {
  const token = readToken();
  return Boolean(token?.accessToken && (token.refreshToken || new Date(token.expiresAt) > new Date()));
}

// ---------- PKCE-hulpjes ----------

function base64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

const randomString = (size = 32) => base64url(crypto.getRandomValues(new Uint8Array(size)));

async function challengeFor(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(digest);
}

async function requestToken(params) {
  const response = await fetch(`${AUTH_BASE}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, ...params }),
  });
  if (!response.ok) {
    throw new Error(`Inloggen mislukt (${response.status}). Probeer het opnieuw.`);
  }
  return response.json();
}

// ---------- Inloggen / uitloggen ----------

/**
 * Stuurt de klant naar het inlogscherm van Shopify.
 * @param {string} [next] pagina om na het inloggen naartoe te gaan
 */
export async function login(next = '/account') {
  if (!isConfigured) throw new Error('Inloggen is nog niet ingesteld voor deze winkel.');

  const verifier = randomString(48);
  const state = randomString();
  const nonce = randomString();
  sessionStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, state, nonce, next }));

  const url = new URL(`${AUTH_BASE}/oauth/authorize`);
  url.search = new URLSearchParams({
    client_id: clientId,
    scope: 'openid email customer-account-api:full',
    response_type: 'code',
    redirect_uri: callbackUrl(),
    state,
    nonce,
    code_challenge: await challengeFor(verifier),
    code_challenge_method: 'S256',
    locale: 'nl',
  }).toString();

  location.assign(url);
}

/**
 * Afronden na terugkomst van Shopify op /account/callback.
 * @returns {Promise<string>} pagina om naartoe te gaan
 */
export async function handleCallback() {
  const params = new URLSearchParams(location.search);
  const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null');
  sessionStorage.removeItem(PENDING_KEY);

  if (params.get('error')) {
    throw new Error('Inloggen is afgebroken. Probeer het opnieuw.');
  }
  if (!pending || !params.get('code') || params.get('state') !== pending.state) {
    throw new Error('Deze inloglink is verlopen. Probeer opnieuw in te loggen.');
  }

  const data = await requestToken({
    grant_type: 'authorization_code',
    redirect_uri: callbackUrl(),
    code: params.get('code'),
    code_verifier: pending.verifier,
  });
  const token = saveToken(data);

  // Een bestaande winkelwagen aan de klant koppelen (adres en e-mail alvast ingevuld bij afrekenen)
  linkCartToCustomer(token.accessToken).catch((error) => console.warn(error));

  return pending.next?.startsWith('/') ? pending.next : '/account';
}

/** Geldige access token, zo nodig ververst. Null als je niet (meer) ingelogd bent. */
export async function getToken() {
  const token = readToken();
  if (!token?.accessToken) return null;
  if (new Date(token.expiresAt) > new Date()) return token.accessToken;
  if (!token.refreshToken) {
    clearToken();
    return null;
  }

  try {
    const data = await requestToken({ grant_type: 'refresh_token', refresh_token: token.refreshToken });
    return saveToken(data, token).accessToken;
  } catch {
    clearToken();
    return null;
  }
}

/** Uitloggen, hier en bij Shopify. Stuurt daarna terug naar de homepage. */
export function logout() {
  const token = readToken();
  clearToken();

  if (!token?.idToken || !isConfigured) {
    location.assign('/');
    return;
  }

  const url = new URL(`${AUTH_BASE}/logout`);
  url.search = new URLSearchParams({
    id_token_hint: token.idToken,
    post_logout_redirect_uri: `${location.origin}/`,
  }).toString();
  location.assign(url);
}

// ---------- Gegevens ----------

async function customerFetch(query, variables = {}) {
  const accessToken = await getToken();
  if (!accessToken) return null;

  const response = await fetch(GRAPHQL_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      // Let op: zonder 'Bearer', zo wil de Customer Account API het
      Authorization: accessToken,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (response.status === 401) {
    clearToken();
    return null;
  }
  if (!response.ok) throw new Error(`Customer Account API fout: ${response.status}`);

  const json = await response.json();
  if (json.errors) throw new Error(`Customer Account API fout: ${JSON.stringify(json.errors)}`);
  return json.data;
}

/** Klantgegevens en de laatste bestellingen. Null als je niet ingelogd bent. */
export async function getCustomer() {
  const data = await customerFetch(`
    query Customer {
      customer {
        firstName
        lastName
        emailAddress { emailAddress marketingState }
        defaultAddress { formatted }
        orders(first: 20, sortKey: PROCESSED_AT, reverse: true) {
          nodes {
            id
            name
            processedAt
            financialStatus
            statusPageUrl
            totalPrice { amount currencyCode }
            lineItems(first: 50) { nodes { quantity } }
          }
        }
      }
    }
  `);
  return data?.customer ?? null;
}

async function linkCartToCustomer(customerAccessToken) {
  const cartId = localStorage.getItem('cartId');
  if (!cartId) return;
  await shopifyFetch(
    `mutation LinkCart($cartId: ID!, $buyerIdentity: CartBuyerIdentityInput!) {
      cartBuyerIdentityUpdate(cartId: $cartId, buyerIdentity: $buyerIdentity) {
        userErrors { message }
      }
    }`,
    { cartId, buyerIdentity: { customerAccessToken } },
  );
}
