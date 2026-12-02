// Eén plek voor alle categorielinks, zodat header, footer en homepage altijd gelijk lopen.
// Elke categorie is een Shopify-collectie; de `handle` moet overeenkomen met de
// handle van die collectie in Shopify (Producten → Collecties → URL-handle).

// `short` is de korte naam, gebruikt in de footer
export const categories = {
  nieuw: { handle: 'nieuw', label: 'Nieuw', short: 'Nieuw' },
  hoodies: { handle: 'hoodies-en-sweaters', label: 'Hoodies & sweaters', short: 'Hoodies' },
  polos: { handle: 'polos-en-shirts', label: "Polo's & shirts", short: "Polo's" },
  caps: { handle: 'caps', label: 'Caps', short: 'Caps' },
  accessoires: { handle: 'accessoires', label: 'Accessoires', short: 'Accessoires' },
};

/** @param {string} handle */
export const collectionUrl = (handle) => `/collections/${handle}`;

/** Hoofdmenu in de header. `muted` = grijze link (zoals 'Over Aerocrew' in het ontwerp) */
export const mainNav = [
  ...Object.values(categories).map((c) => ({ href: collectionUrl(c.handle), label: c.label, muted: false })),
  { href: '/over', label: 'Over Aerocrew', muted: true },
];

/** Kleinere links onderin het mobiele menu */
export const serviceNav = [
  { href: '/pages/verzending', label: 'Verzending' },
  { href: '/pages/retour', label: 'Retour' },
  { href: '/pages/contact', label: 'Contact' },
  { href: '/verlanglijst', label: 'Verlanglijst' },
  { href: '/account', label: 'Account' },
];
