// @ts-check
/** @import { RawData } from "../types" */
import { kwNorm } from "./keywords.js";
/* Données : index et libellés dérivés de window.BGG_DATA (web/data/games.js, produit par src/export_web.py). */

/** Étiquettes « simples » filtrables par champ : clé du jeu -> dictionnaire. */
/** @type {Record<string, "fam" | "des" | "art" | "pub">} */
export const TAG_KEYS = { f: "fam", d: "des", ar: "art", pu: "pub" };
/** Nom affiché de chaque rubrique d'étiquettes. */
/** @type {Record<string, string>} */
export const TAG_NAMES = { f: "Famille", d: "Auteur", ar: "Illustrateur", pu: "Éditeur" };
/** Familles BGG administratives, sans intérêt pour une recherche de ressemblance. */
export const FAM_SKIP = /^(Admin|Crowdfunding|Digital Implementations|Game|Versions & Editions|Misc):/;

/** Forme comparable d'un titre : minuscules, sans accents, ponctuation remplacée par des espaces. */
export const searchNorm = (/** @type {string} */ x) =>
  kwNorm(x)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * @param {RawData} D  données brutes (format de export_web.py)
 */
export function loadDataset(D) {
  const N = D.nodes;
  const label = (/** @type {number} */ i) => `${N[i].n}${N[i].y ? ` (${N[i].y})` : ""}`;
  const byLabel = new Map(N.map((_, i) => [label(i).toLowerCase(), i]));
  const byId = new Map(N.map((g, i) => [g.id, i]));
  // Noms comparés sans casse, accents ni ponctuation (« dune imperium » trouve « Dune: Imperium ») :
  // nom anglais, puis titres traduits (alternate names BGG, champ an).
  const names = N.map((g) => searchNorm(g.n));
  const alts = N.map((g) => (g.an || []).map(searchNorm));
  /**
   * Jeux dont le nom (ou un titre traduit) contient la saisie, au plus `limit`, par pertinence :
   * nom exact, titre traduit exact, nom commençant par la saisie, nom la contenant, titre traduit commençant par
   * la saisie, puis le contenant ; à pertinence égale, le plus connu d'abord (N trié par avis décroissants).
   * alt = titre traduit qui correspond (null si c'est le nom anglais).
   * @param {string} q @param {number} [limit]
   * @returns {{i: number, alt: string | null}[]}
   */
  function matchGames(q, limit = 8) {
    const f = searchNorm(q);
    if (!f) return [];
    /** @type {((i: number) => number)[]} renvoie l'indice du titre traduit trouvé (ou 0 pour le nom), -1 sinon */
    const tiers = [
      (i) => (names[i] === f ? 0 : -1),
      (i) => alts[i].indexOf(f),
      (i) => (names[i].startsWith(f) ? 0 : -1),
      (i) => (names[i].includes(f) ? 0 : -1),
      (i) => alts[i].findIndex((x) => x.startsWith(f)),
      (i) => alts[i].findIndex((x) => x.includes(f)),
    ];
    /** @type {{i: number, alt: string | null}[]} */
    const out = [];
    const seen = new Set();
    tiers.forEach((t, k) => {
      for (let i = 0; i < N.length && out.length < limit; i++) {
        if (seen.has(i)) continue;
        const j = t(i);
        if (j < 0) continue;
        seen.add(i);
        out.push({ i, alt: k === 1 || k >= 4 ? /** @type {string[]} */ (N[i].an)[j] : null });
      }
    });
    return out;
  }
  /** Indice d'un jeu d'après ce que tape l'utilisateur : libellé exact, sinon le meilleur de matchGames. */
  function resolve(/** @type {string} */ q) {
    q = q.trim().toLowerCase();
    if (!q) return -1;
    if (byLabel.has(q)) return byLabel.get(q);
    const m = matchGames(q, 1);
    return m.length ? m[0].i : -1;
  }
  /** Par rubrique d'étiquettes : libellé minuscule -> indice, fréquence, indices triés par fréquence décroissante. */
  /** @type {Record<string, Map<string, number>>} */
  const tagIndex = {};
  /** @type {Record<string, number[]>} */
  const tagFreq = {};
  /** @type {Record<string, number[]>} */
  const tagOrder = {};
  for (const [key, dname] of Object.entries(TAG_KEYS)) {
    const labels = D.dict[dname];
    tagIndex[key] = new Map(labels.map((l, i) => [l.toLowerCase(), i]));
    const freq = new Array(labels.length).fill(0);
    N.forEach((g) =>
      /** @type {number[]} */ (g[/** @type {"f" | "d" | "ar" | "pu"} */ (key)]).forEach((t) => freq[t]++),
    );
    tagFreq[key] = freq;
    tagOrder[key] = labels.map((_, i) => i).sort((a, b) => freq[b] - freq[a]);
  }
  return { D, N, byId, label, resolve, matchGames, tagIndex, tagFreq, tagOrder };
}
