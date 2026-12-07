// @ts-check
/* Taille des bulles du graphe selon un attribut du jeu (bascule « Taille » à côté de Graphe / Carte).
 *   r  : nombre d'avis (défaut, popularité) : 4 + 2,2·log10(avis), soit ≈ 10 à 15 px pour 500 à 150 000 avis
 *   w  : poids BGG, linéaire de 1 (R_MIN) à 5 (R_MAX)
 *   av : note BGG moyenne, linéaire de 5,5 à 8,5 (même plage que « Couleur = note »), saturée au-delà
 *   y  : année de publication, par rang : part des jeux affichés à l'écran publiés avant lui (0 = le plus ancien, 1 = le
 *        plus récent). Les années sont très concentrées après 2010 : une échelle linéaire écraserait les écarts.
 * Valeur inconnue (poids non voté, année absente) : R_MIN. */

export const SIZE_MODES = ["r", "w", "av", "y"];
/** @type {Record<string, {label: string, help: string}>} */
export const SIZE_INFO = {
  r: { label: "Avis", help: "Taille des bulles ∝ log du nombre d'avis BGG (popularité)." },
  w: { label: "Poids", help: "Taille des bulles selon le poids BGG (complexité) : de 1 (petite) à 5 (grande)." },
  av: {
    label: "Note",
    help: "Taille des bulles selon la note BGG moyenne : de 5,5 ou moins (petite) à 8,5 ou plus (grande).",
  },
  y: {
    label: "Récent",
    help: "Taille des bulles selon l'année de publication, par rang parmi les jeux affichés : un jeu plus récent que 90 % des jeux à l'écran a une bulle à 90 % de la taille maximale.",
  },
};
export const R_MIN = 4;
export const R_MAX = 16;

const lin = (/** @type {number} */ t) => R_MIN + (R_MAX - R_MIN) * Math.max(0, Math.min(1, t));

/**
 * Rang des années : y -> part des jeux d'année connue strictement antérieure, plus la moitié des ex aequo (∈ [0, 1]).
 * @param {(number | null | undefined)[]} years
 * @returns {(y: number) => number}
 */
export function yearRank(years) {
  const ys = /** @type {number[]} */ (years.filter((y) => y)).sort((a, b) => a - b);
  const n = Math.max(1, ys.length);
  const below = (/** @type {number} */ y, /** @type {boolean} */ eq) => {
    let lo = 0,
      hi = ys.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ys[mid] < y || (eq && ys[mid] === y)) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return (y) => (below(y, false) + below(y, true)) / 2 / n;
}

/**
 * Rayon (px) de la bulle du jeu g.
 * @param {{r: number, w?: number | null, av: number, y?: number | null}} g
 * @param {string} mode  un de SIZE_MODES
 * @param {(y: number) => number} yRank  rang des années (yearRank)
 */
export function nodeRadius(g, mode, yRank) {
  switch (mode) {
    case "w":
      return g.w == null ? R_MIN : lin((g.w - 1) / 4);
    case "av":
      return lin((g.av - 5.5) / 3);
    case "y":
      return !g.y ? R_MIN : lin(yRank(g.y));
    default:
      return 4 + 2.2 * Math.log10(Math.max(g.r, 10));
  }
}
