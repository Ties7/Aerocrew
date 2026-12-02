// Hulpfuncties om Shopify-productdata te tonen zoals in het Figma-design.

const priceFormatters = new Map();

/** Prijs als '€ 89,95' */
export function formatPrice({ amount, currencyCode }) {
  if (!priceFormatters.has(currencyCode)) {
    priceFormatters.set(
      currencyCode,
      new Intl.NumberFormat('nl-NL', { style: 'currency', currency: currencyCode })
    );
  }
  return priceFormatters.get(currencyCode).format(Number(amount));
}

// Kleurnamen die vaak in Shopify staan, gekoppeld aan de kleuren uit de styleguide.
// Een kleur met een eigen 'swatch' in Shopify gaat altijd voor.
const COLOR_NAMES = {
  navy: '#1B3A6B',
  marine: '#1B3A6B',
  'donkerblauw': '#1B3A6B',
  blauw: '#244D8F',
  blue: '#244D8F',
  'lichtblauw': '#C2D4F0',
  'light blue': '#C2D4F0',
  'sky': '#709ADB',
  zwart: '#1A1A1A',
  black: '#1A1A1A',
  wit: '#FFFFFF',
  white: '#FFFFFF',
  grijs: '#666666',
  grey: '#666666',
  gray: '#666666',
};

const COLOR_OPTION_NAMES = ['color', 'colour', 'kleur'];

/** Kleuren van een product, voor de kleurbolletjes */
export function getProductColors(product) {
  const option = product.options?.find((o) => COLOR_OPTION_NAMES.includes(o.name.toLowerCase()));
  if (!option) return [];

  return option.optionValues
    .map((value) => ({
      name: value.name,
      hex: value.swatch?.color ?? COLOR_NAMES[value.name.toLowerCase()],
    }))
    .filter((color) => color.hex);
}

/** Artikelcode linksboven op de productkaart (bv. 'AC—241'), uit de SKU van de eerste variant */
export function getProductCode(product) {
  return product.variants?.nodes?.find((v) => v.sku)?.sku ?? null;
}

const SIZE_OPTION_NAMES = ['size', 'maat'];
const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];

/** Volgorde van maten: XS, S, M, ... en daarna de rest alfabetisch */
export function sortSizes(sizes) {
  const rank = (s) => {
    const index = SIZE_ORDER.indexOf(s.toUpperCase());
    return index === -1 ? SIZE_ORDER.length : index;
  };
  return [...sizes].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'nl'));
}

/** Maten waarin een product op voorraad is */
export function getAvailableSizes(product) {
  const sizes = new Set();
  for (const variant of product.variants?.nodes ?? []) {
    if (!variant.availableForSale) continue;
    const size = variant.selectedOptions?.find((o) => SIZE_OPTION_NAMES.includes(o.name.toLowerCase()));
    if (size) sizes.add(size.value);
  }
  return [...sizes];
}

/** Alle maten die in een product voorkomen (ook uitverkochte) */
export function getAllSizes(product) {
  const option = product.options?.find((o) => SIZE_OPTION_NAMES.includes(o.name.toLowerCase()));
  return option ? option.optionValues.map((v) => v.name) : [];
}

/**
 * Badge rechtsboven op de productkaart, op basis van Shopify-tags:
 * tag 'nieuw' → NIEUW (navy), tag 'bijna-op' → BIJNA OP (wit).
 */
export function getProductBadge(product) {
  const tags = (product.tags ?? []).map((t) => t.toLowerCase());
  if (tags.includes('nieuw')) return { label: 'Nieuw', tone: 'dark' };
  if (tags.includes('bijna-op') || tags.includes('bijna op')) return { label: 'Bijna op', tone: 'light' };
  return null;
}

/** Waarde van een metafield uit getProduct(), bv. getMetafield(product, 'gewicht') */
export function getMetafield(product, key) {
  return product.metafields?.find((field) => field?.key === key)?.value ?? null;
}

/** Is dit de kleur-optie (Kleur/Color)? */
export function isColorOption(name) {
  return COLOR_OPTION_NAMES.includes(name.toLowerCase());
}

/** Is dit de maat-optie (Maat/Size)? */
export function isSizeOption(name) {
  return SIZE_OPTION_NAMES.includes(name.toLowerCase());
}

/** Kleurcode bij een kleurnaam, met dezelfde regels als de kleurbolletjes */
export function getColorHex(optionValue) {
  return optionValue.swatch?.color ?? COLOR_NAMES[optionValue.name.toLowerCase()] ?? null;
}

/** Witte (of bijna witte) kleuren krijgen een randje, anders zijn ze onzichtbaar */
export function isLightColor(hex) {
  const value = (hex ?? '').replace('#', '');
  if (value.length !== 6) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 > 235;
}
