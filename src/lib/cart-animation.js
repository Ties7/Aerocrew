// 'Vlieg naar het tasje': een kopie van de productfoto vliegt in een boogje
// van de pagina naar het winkelwagen-icoon in de header.
// Geeft een Promise terug die klaar is als de foto is aangekomen.

const DURATION = 700;

/** Het zichtbare winkelwagen-icoon in de header */
function getCartIcon() {
  return [...document.querySelectorAll('[data-cart-icon]')].find((el) => el.getClientRects().length > 0);
}

function isInView(rect) {
  return rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
}

/**
 * @param {object} options
 * @param {HTMLElement} [options.image]  Productfoto om mee te laten vliegen (bv. de grote galerijfoto)
 * @param {HTMLElement} [options.from]   Startpunt als de foto niet in beeld is (bv. de knop)
 */
export function flyToCart({ image, from } = {}) {
  const target = getCartIcon();
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!target || reduceMotion || !document.body.animate) return Promise.resolve();

  const imageRect = image?.getBoundingClientRect();
  const source = imageRect && isInView(imageRect) ? image : from;
  if (!source) return Promise.resolve();

  const start = source.getBoundingClientRect();
  const end = target.getBoundingClientRect();
  const size = Math.min(96, start.width, start.height) || 48;

  // Twee lagen: de buitenste beweegt horizontaal, de binnenste verticaal
  // met een andere curve. Samen geeft dat een mooie boog.
  const outer = document.createElement('div');
  const inner = document.createElement('div');
  Object.assign(outer.style, {
    position: 'fixed',
    left: `${start.left + start.width / 2 - size / 2}px`,
    top: `${start.top + start.height / 2 - size / 2}px`,
    width: `${size}px`,
    height: `${size}px`,
    zIndex: '1000',
    pointerEvents: 'none',
  });
  Object.assign(inner.style, {
    width: '100%',
    height: '100%',
    borderRadius: '50%',
    overflow: 'hidden',
    backgroundColor: '#1B3A6B',
    boxShadow: '0 8px 24px rgba(27, 58, 107, 0.25)',
  });

  const img = source instanceof HTMLImageElement ? source : source.querySelector?.('img.gallery-image, img');
  if (img?.currentSrc || img?.src) {
    const copy = document.createElement('img');
    copy.src = img.currentSrc || img.src;
    copy.alt = '';
    Object.assign(copy.style, { width: '100%', height: '100%', objectFit: 'cover', backgroundColor: '#F3F6FB' });
    inner.append(copy);
  }

  outer.append(inner);
  document.body.append(outer);

  const dx = end.left + end.width / 2 - (start.left + start.width / 2);
  const dy = end.top + end.height / 2 - (start.top + start.height / 2);

  const horizontal = outer.animate(
    [{ transform: 'translateX(0)' }, { transform: `translateX(${dx}px)` }],
    { duration: DURATION, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards' }
  );
  inner.animate(
    [
      { transform: 'translateY(0) scale(1)', opacity: 1 },
      { transform: `translateY(${Math.min(dy, 0) - 60}px) scale(0.7)`, opacity: 1, offset: 0.35 },
      { transform: `translateY(${dy}px) scale(0.12)`, opacity: 0.6 },
    ],
    { duration: DURATION, easing: 'ease-in', fill: 'forwards' }
  );

  return horizontal.finished.then(() => outer.remove(), () => outer.remove());
}
