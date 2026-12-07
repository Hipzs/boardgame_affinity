// @ts-check
/* Taille des bulles du graphe selon un attribut du jeu (bascule « Taille » à côté de Graphe / Carte).
 * Tous les modes : rang de la valeur parmi les jeux affichés à l'écran (recalculé à chaque dessin), linéaire de
 * R_MIN (plus petite valeur à l'écran) à R_MAX (plus grande). La taille ne dépend donc que des jeux présents ; le rang
 * (plutôt que la valeur) évite qu'une valeur extrême écrase toutes les autres bulles au même diamètre.
 *   r  : nombre d'avis (défaut, popularité)        w  : poids BGG (complexité)
 *   av : note BGG moyenne                           y  : année de publication
 *   cr : convoitise et revente ensemble : centile convoitise − centile revente (centiles des curseurs Convoit./revente) ;
 *        grande bulle = plus souhaité et moins revendu que les autres jeux de l'écran.
 * Valeur inconnue (poids non voté, année absente) : R_MIN. */

export const SIZE_MODES = ["r", "w", "av", "y", "cr"];
/** @type {Record<string, {label: string, help: string}>} */
export const SIZE_INFO = {
  r: {
    label: "Avis",
    help: "Taille des bulles selon le nombre d'avis BGG (popularité), par rang parmi les jeux affichés : le moins connu de l'écran est le plus petit, le plus connu le plus grand.",
  },
  w: {
    label: "Poids",
    help: "Taille des bulles selon le poids BGG (complexité), par rang parmi les jeux affichés : le plus léger de l'écran est le plus petit, le plus lourd le plus grand.",
  },
  av: {
    label: "Note",
    help: "Taille des bulles selon la note BGG moyenne, par rang parmi les jeux affichés : la moins bonne note de l'écran est la plus petite, la meilleure la plus grande.",
  },
  y: {
    label: "Récent",
    help: "Taille des bulles selon l'année de publication, par rang parmi les jeux affichés : le plus ancien de l'écran est le plus petit, le plus récent le plus grand.",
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

/**
 * Rang normalisé parmi les jeux affichés : v -> (rang moyen − 1) / (n − 1) ∈ [0, 1], ex aequo au rang moyen ;
 * plus petite valeur -> 0, plus grande -> 1. Valeurs inconnues (null, undefined, 0 pour l'année) ignorées.
 * @param {(number | null | undefined)[]} values
 * @returns {(v: number) => number}
 */
export function screenRank(values) {
  const xs = /** @type {number[]} */ (values.filter((v) => v != null)).sort((a, b) => a - b);
  const n = xs.length;
  if (n <= 1) return () => 1;
  const below = (/** @type {number} */ v, /** @type {boolean} */ eq) => {
    let lo = 0,
      hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] < v || (eq && xs[mid] === v)) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return (v) => Math.max(0, Math.min(1, (below(v, false) + below(v, true) - 1) / 2 / (n - 1)));
}

/**
 * Rayon (px) d'une bulle : R_MIN si la valeur est inconnue, sinon linéaire en rang parmi les jeux affichés.
 * @param {number | null | undefined} v  valeur du jeu pour le mode courant
 * @param {(v: number) => number} rank  screenRank des valeurs des jeux affichés
 */
export const nodeRadius = (v, rank) => (v == null ? R_MIN : R_MIN + (R_MAX - R_MIN) * rank(v));
