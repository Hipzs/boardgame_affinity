// @ts-check
/* Vignette BGG d'un jeu (200×150, CDN cf.geekdo-images.com) à partir du champ court `im` de games.js
 * (« clé/signature/fichier », voir thumb_key dans src/export_web.py). */

/** Modes de remplissage des bulles : d = couleur de niveau (descendant), av = note BGG, img = vignette du jeu. */
export const FILL_MODES = ["d", "av", "img"];
/** @type {Record<string, {label: string, help: string}>} */
export const FILL_INFO = {
  d: {
    label: "Descendant",
    help: "Couleur des bulles selon le niveau de descendance depuis le jeu central (1er voisin, 2e niveau…).",
  },
  av: {
    label: "Note",
    help: "Couleur des bulles selon la note BGG (viridis, de 5,5 à 8,5). S'applique aussi à la carte.",
  },
  img: {
    label: "Image",
    help: "Vignette du jeu (images BoardGameGeek) dans chaque bulle, de 10 px de rayon au moins. Sans vignette : couleur de niveau. Sur la carte : couleur de niveau.",
  },
};

/**
 * @param {string | null | undefined} im
 * @returns {string | null}
 */
export function thumbUrl(im) {
  if (!im) return null;
  const [key, sig, file] = im.split("/");
  if (!key || !sig || !file) return null;
  return `https://cf.geekdo-images.com/${key}__small/img/${sig}=/fit-in/200x150/filters:strip_icc()/${file}`;
}
