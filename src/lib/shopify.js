const domain = import.meta.env.PUBLIC_SHOPIFY_DOMAIN;
const token = import.meta.env.PUBLIC_SHOPIFY_STOREFRONT_TOKEN;
const endpoint = `https://${domain}/api/2025-01/graphql.json`;

// Land voor nieuwe winkelwagens (bv. NL, voor euro's en de juiste verzending).
// Zet PUBLIC_SHOPIFY_COUNTRY=NL in .env zodra Nederland in Shopify als markt is ingesteld.
const country = import.meta.env.PUBLIC_SHOPIFY_COUNTRY;

export async function shopifyFetch(query, variables = {}) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Storefront-Access-Token': token,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    throw new Error(`Shopify API fout: ${response.status} ${response.statusText}`);
  }

  const json = await response.json();

  // fout in geparsede json of graphql fout in heeft gestopt (wel ontvangen maar wel fout in json)
  if (json.errors) {
    throw new Error(`Shopify GraphQL fout: ${JSON.stringify(json.errors)}`);
  }

  return json.data;
}

// Velden die elke productkaart en productpagina nodig heeft
const PRODUCT_FIELDS = `
  id
  handle
  title
  description
  createdAt
  tags
  featuredImage { url altText width height }
  priceRange { minVariantPrice { amount currencyCode } }
  options { name optionValues { name swatch { color } } }
  variants(first: 50) {
    nodes {
      id
      title
      sku
      availableForSale
      price { amount currencyCode }
      selectedOptions { name value }
      image { url altText width height }
    }
  }
`;

export async function getAllProducts() {
  const query = `
    query {
      products(first: 100, sortKey: CREATED_AT, reverse: true) {
        nodes { ${PRODUCT_FIELDS} }
      }
    }
  `;

  const data = await shopifyFetch(query);
  return data.products.nodes;
}

/** Alle collecties (categorieën), voor de collectiepagina's */
export async function getAllCollections() {
  const query = `
    query {
      collections(first: 50) {
        nodes { handle title description }
      }
    }
  `;

  const data = await shopifyFetch(query);
  return data.collections.nodes;
}

/** Eén collectie met haar producten, nieuwste eerst */
export async function getCollection(handle) {
  const query = `
    query Collection($handle: String!) {
      collection(handle: $handle) {
        handle
        title
        description
        products(first: 100, sortKey: CREATED, reverse: true) {
          nodes { ${PRODUCT_FIELDS} }
        }
      }
    }
  `;

  const data = await shopifyFetch(query, { handle });
  return data.collection;
}

export async function getBestsellers(amount = 4) {
  const query = `
    query Bestsellers($amount: Int!) {
      products(first: $amount, sortKey: BEST_SELLING) {
        nodes { ${PRODUCT_FIELDS} }
      }
    }
  `;

  const data = await shopifyFetch(query, { amount });
  return data.products.nodes;
}

/**
 * Eén product voor de productpagina, met alle foto's en extra velden.
 * De extra velden zijn Shopify-metafields in de namespace 'custom'
 * (Instellingen → Aangepaste gegevens → Producten). Ontbreken ze, dan zijn ze null.
 */
export async function getProduct(handle) {
  const query = `
    query Product($handle: String!) {
      product(handle: $handle) {
        ${PRODUCT_FIELDS}
        images(first: 10) { nodes { url altText width height } }
        collections(first: 1) { nodes { handle title } }
        metafields(identifiers: [
          { namespace: "custom", key: "gewicht" }
          { namespace: "custom", key: "seizoen" }
          { namespace: "custom", key: "details" }
          { namespace: "custom", key: "pasvorm" }
        ]) { key value }
      }
    }
  `;

  const data = await shopifyFetch(query, { handle });
  return data.product;
}

/**
 * Producten voor 'Combineert met'. Eerst de aanvullende producten die in
 * Shopify (Search & Discovery) zijn ingesteld, anders automatisch verwante.
 */
export async function getRecommendations(productId, amount = 2) {
  const query = `
    query Recommendations($productId: ID!, $intent: ProductRecommendationIntent) {
      productRecommendations(productId: $productId, intent: $intent) { ${PRODUCT_FIELDS} }
    }
  `;

  for (const intent of ['COMPLEMENTARY', 'RELATED']) {
    const data = await shopifyFetch(query, { productId, intent });
    const products = data.productRecommendations ?? [];
    if (products.length > 0) return products.slice(0, amount);
  }
  return [];
}

// Alles wat de winkelwagenpagina nodig heeft. De wijzig-functies geven dit ook
// terug, zodat de pagina na een wijziging niet opnieuw hoeft te laden.
const CART_FIELDS = `
  id
  checkoutUrl
  totalQuantity
  discountCodes { code applicable }
  cost {
    subtotalAmount { amount currencyCode }
    totalAmount { amount currencyCode }
  }
  lines(first: 50) {
    nodes {
      id
      quantity
      merchandise {
        ... on ProductVariant {
          id
          title
          sku
          availableForSale
          image { url altText }
          price { amount currencyCode }
          selectedOptions { name value }
          product { title handle }
        }
      }
      cost {
        totalAmount { amount currencyCode }
      }
    }
  }
`;

export async function createCart(merchandiseId, quantity = 1) {
  // kondigt aan: deze schrijfactie heeft een lijst met cart regels nodig, genaamd $lines
  // roept Shopify's cart aanmaak actie aan, met $lines als de input
  const query = `
    mutation CreateCart($input: CartInput!) {
      cartCreate(input: $input) {
        cart { ${CART_FIELDS} }
        userErrors {
          field
          message
        }
      }
    }
  `;

  const input = { lines: [{ merchandiseId, quantity }] };
  if (country) input.buyerIdentity = { countryCode: country };

  const data = await shopifyFetch(query, { input });
  const { cart, userErrors } = data.cartCreate;

  if (userErrors.length > 0) {
    throw new Error(userErrors.map((e) => e.message).join(', '));
  }

  return cart;
}

export async function addCartLine(cartId, merchandiseId, quantity = 1) {
  const query = `
    mutation AddCartLine($cartId: ID!, $lines: [CartLineInput!]!) {
      cartLinesAdd(cartId: $cartId, lines: $lines) {
        cart { ${CART_FIELDS} }
        userErrors {
          field
          message
        }
      }
    }
  `;

  const data = await shopifyFetch(query, { cartId, lines: [{ merchandiseId, quantity }] });
  const { cart, userErrors } = data.cartLinesAdd;

  const cartdontexist = userErrors.some((e) => e.message.includes('cart does not exist'));

  if (cartdontexist) {
    return createCart(merchandiseId, quantity);
  }

  if (userErrors.length > 0) {
    throw new Error(userErrors.map((e) => e.message).join(', '));
  }

  return cart;
}

export async function getCart(cartId) {
  const query = `
    query GetCart($id: ID!) {
      cart(id: $id) { ${CART_FIELDS} }
    }
  `;
  const data = await shopifyFetch(query, { id: cartId });
  return data.cart;
}

export async function updateCartLine(cartId, lineId, quantity) {
  const query = `
    mutation UpdateCartLine($cartId: ID!, $lines: [CartLineUpdateInput!]!) {
      cartLinesUpdate(cartId: $cartId, lines: $lines) {
        cart { ${CART_FIELDS} }
        userErrors {
          field
          message
        }
      }
    }
  `;
  const data = await shopifyFetch(query, { cartId, lines: [{ id: lineId, quantity }] });
  const { cart, userErrors } = data.cartLinesUpdate;

  if (userErrors.length > 0) {
    throw new Error(userErrors.map((e) => e.message).join(', '));
  }

  return cart;
}

export async function removeCartLine(cartId, lineId) {
  const query = `
    mutation RemoveCartLine($cartId: ID!, $lineIds: [ID!]!) {
      cartLinesRemove(cartId: $cartId, lineIds: $lineIds) {
        cart { ${CART_FIELDS} }
        userErrors {
          field
          message
        }
      }
    }
  `;
  const data = await shopifyFetch(query, { cartId, lineIds: [lineId] });
  const { cart, userErrors } = data.cartLinesRemove;

  if (userErrors.length > 0) {
    throw new Error(userErrors.map((e) => e.message).join(', '));
  }

  return cart;
}
/** Kortingscode toepassen (een lege lijst haalt de code weer weg) */
export async function updateDiscountCodes(cartId, codes) {
  const query = `
    mutation UpdateDiscountCodes($cartId: ID!, $codes: [String!]!) {
      cartDiscountCodesUpdate(cartId: $cartId, discountCodes: $codes) {
        cart { ${CART_FIELDS} }
        userErrors {
          field
          message
        }
      }
    }
  `;
  const data = await shopifyFetch(query, { cartId, codes });
  const { cart, userErrors } = data.cartDiscountCodesUpdate;

  if (userErrors.length > 0) {
    throw new Error(userErrors.map((e) => e.message).join(', '));
  }

  return cart;
}

