// @ts-check
/* Taille des bulles du graphe selon un attribut du jeu (bascule « Taille » à côté de Graphe / Carte).
 *   r  : nombre d'avis (défaut, popularité) : log10(avis), linéaire de 500 avis (R_MIN) à 150 000 (R_MAX)
 *   w  : poids BGG, linéaire de 1 (R_MIN) à 5 (R_MAX)
 *   av : note BGG moyenne, linéaire de 5,5 à 8,5 (même plage que « Couleur = note »), saturée au-delà
 *   y  : année de publication, par rang : part des jeux affichés à l'écran publiés avant lui (0 = le plus ancien, 1 = le
 *        plus récent). Les années sont très concentrées après 2010 : une échelle linéaire écraserait les écarts.
 *   cr : convoitise et revente ensemble : score = centile convoitise − centile revente (centiles des curseurs
 *        Convoit./revente), puis rang de ce score parmi les jeux affichés (le filtre « Convoité, gardé » resserre
 *        les scores : sans rang, les bulles se ressembleraient) ; grande bulle = plus souhaité et moins revendu.
 * Valeur inconnue (poids non voté, année absente) : R_MIN. */

export const SIZE_MODES = ["r", "w", "av", "y", "cr"];
/** @type {Record<string, {label: string, help: string}>} */
export const SIZE_INFO = {
  r: {
    label: "Avis",
    help: "Taille des bulles selon le log du nombre d'avis BGG (popularité) : de 500 (petite) à 150 000 (grande).",
  },
  w: { label: "Poids", help: "Taille des bulles selon le poids BGG (complexité) : de 1 (petite) à 5 (grande)." },
  av: {
    label: "Note",
    help: "Taille des bulles selon la note BGG moyenne : de 5,5 ou moins (petite) à 8,5 ou plus (grande).",
  },
  y: {
    label: "Récent",
    help: "Taille des bulles selon l'année de publication, par rang parmi les jeux affichés : un jeu plus récent que 90 % des jeux à l'écran a une bulle à 90 % de la taille maximale.",
  },
  cr: {
    label: "Conv./rev.",
    help: "Taille des bulles selon convoitise et revente ensemble (centile de convoitise − centile de revente), par rang parmi les jeux affichés : grande = le plus souhaité et le moins revendu de l'écran.",
  },
};
const nf1 = (/** @type {number} */ v) =>
  v.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/**
 * Valeur affichée dans la légende des tailles (plage des jeux à l'écran), par mode.
 * @type {Record<string, (v: number) => string>}
 */
export const SIZE_FMT = {
  r: (v) => `${Math.round(v).toLocaleString("fr-FR")} avis`,
  w: (v) => `poids ${nf1(v)}`,
  av: (v) => `note ${nf1(v)}`,
  y: (v) => String(v),
  cr: (v) => `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}`,
};

export const R_MIN = 3;
export const R_MAX = 24;
const LOG_R_LO = Math.log10(500),
  LOG_R_HI = Math.log10(150000);

const lin = (/** @type {number} */ t) => R_MIN + (R_MAX - R_MIN) * Math.max(0, Math.min(1, t));

/**
 * Rang dans un échantillon : v -> part des valeurs strictement inférieures, plus la moitié des ex aequo (∈ [0, 1]).
 * @param {number[]} values
 * @returns {(v: number) => number}
 */
export function rankOf(values) {
  const xs = [...values].sort((a, b) => a - b);
  const n = Math.max(1, xs.length);
  const below = (/** @type {number} */ v, /** @type {boolean} */ eq) => {
    let lo = 0,
      hi = xs.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] < v || (eq && xs[mid] === v)) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return (v) => (below(v, false) + below(v, true)) / 2 / n;
}

/**
 * Rang des années (années inconnues ignorées).
 * @param {(number | null | undefined)[]} years
 */
export const yearRank = (years) => rankOf(/** @type {number[]} */ (years.filter((y) => y)));

/**
 * Rayon (px) de la bulle du jeu g.
 * @param {{r: number, w?: number | null, av: number, y?: number | null}} g
 * @param {string} mode  un de SIZE_MODES
 * @param {{yRank: (y: number) => number, cr?: number}} ctx
 *   yRank : rang des années (yearRank) ; cr : rang ∈ [0, 1] du score convoitise − revente du jeu
 */
export function nodeRadius(g, mode, { yRank, cr }) {
  switch (mode) {
    case "w":
      return g.w == null ? R_MIN : lin((g.w - 1) / 4);
    case "av":
      return lin((g.av - 5.5) / 3);
    case "y":
      return !g.y ? R_MIN : lin(yRank(g.y));
    case "cr":
      return cr == null ? R_MIN : lin(cr);
    default:
      return lin((Math.log10(Math.max(g.r, 1)) - LOG_R_LO) / (LOG_R_HI - LOG_R_LO));
  }
}
