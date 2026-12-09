// @ts-check
/* Top-K_MAX voisins d'un jeu parmi les jeux qui passent les filtres, mis en cache tant que les réglages ne changent pas
 * (appeler invalidate() quand le filtre `pass`, les options ou β changent).
 * Candidats : jeux partageant au moins une étiquette d'un attribut pondéré ; tous les jeux en cosinus souple
 * (deux jeux sans étiquette commune peuvent y être proches). */
import { attrPair, cfgKey } from "./metrics.js";
import { GEM_RHO } from "./gems.js";
import { K_MAX } from "./bfs.js";

/**
 * @param {{N: any[], ATTRS: any, ATTR_KEYS: string[], franchise: Set<number>[], gemQ: ArrayLike<number>}} data
 */
export function createNeighborIndex({ N, ATTRS, ATTR_KEYS, franchise, gemQ }) {
  let cache = new Map();
  const seen = new Uint8Array(N.length);
  /**
   * @param {number} u  indice du jeu
   * @param {{metric: string, w: Record<string, number>}} cfg
   * @param {{gems: boolean, gemBeta: number, noFranchise: boolean, noReimpl: boolean, noExpLine: boolean}} opts
   * @param {Uint8Array} pass  1 si le jeu passe les filtres
   * @returns {any[][]}  [indice, similarité (, score pépite)]
   */
  function neighbors(u, cfg, opts, pass) {
    const ck = `${cfgKey(ATTR_KEYS, cfg)}|${opts.gems ? 1 : 0}|${u}`;
    const hit = cache.get(ck);
    if (hit) return hit;
    const top = rank([...scoreAll(u, cfg, opts, pass)], opts);
    cache.set(ck, top);
    return top;
  }
  /** Jeu v écarté par les options pour le jeu u (même franchise, réimplémentation, gamme d'extensions). */
  function excluded(/** @type {number} */ u, /** @type {number} */ v, /** @type {any} */ opts) {
    const fu = franchise[u],
      ru = N[u].ri;
    if (opts.noFranchise && fu.size && [...franchise[v]].some((t) => fu.has(t))) return true;
    if (opts.noReimpl && ru >= 0 && N[v].ri === ru) return true;
    return opts.noExpLine && N[u].xl >= 0 && N[v].xl === N[u].xl;
  }
  /**
   * Similarité s(u, v) > 0 de u avec chaque candidat v qui passe les filtres et les options.
   * @returns {Map<number, number>}
   */
  function scoreAll(
    /** @type {number} */ u,
    /** @type {any} */ cfg,
    /** @type {any} */ opts,
    /** @type {Uint8Array} */ pass,
  ) {
    const active = ATTR_KEYS.filter((k) => cfg.w[k] > 0);
    let cand;
    if (cfg.metric === "soft") cand = N.map((_, i) => i);
    else {
      cand = [];
      for (const key of active) {
        for (const t of ATTRS[key].set[u])
          for (const v of ATTRS[key].post[t])
            if (!seen[v]) {
              seen[v] = 1;
              cand.push(v);
            }
      }
      cand.forEach((v) => {
        seen[v] = 0;
      });
    }
    /** @type {Record<string, Float64Array>} */
    const ctx = {};
    if (cfg.metric === "soft")
      for (const key of active) if (ATTRS[key].npmi) ctx[key] = ATTRS[key].sTimes(ATTRS[key].vec[u]);
    const out = new Map();
    for (const v of cand) {
      if (v === u || !pass[v] || excluded(u, v, opts)) continue;
      let s = 0;
      for (const key of active) s += cfg.w[key] * attrPair(ATTRS, key, cfg.metric, u, v, ctx);
      if (s > 0) out.set(v, Math.min(s, 1));
    }
    return out;
  }
  /**
   * Top-K_MAX d'une liste [v, s, …] : par s (puis note bayésienne), ou en mode pépites, parmi s ≥ ρ·s_max,
   * par s·q_v^β (score inséré en 3e position, le reste de l'entrée est conservé).
   * @param {any[][]} out @param {any} opts
   */
  function rank(out, opts) {
    if (opts.gems) {
      const sMax = out.reduce((m, x) => Math.max(m, x[1]), 0);
      return out
        .filter((x) => x[1] >= GEM_RHO * sMax)
        .map(([v, s, ...rest]) => [v, s, s * Math.pow(gemQ[v], opts.gemBeta), ...rest])
        .sort((a, b) => b[2] - a[2])
        .slice(0, K_MAX);
    }
    out.sort((a, b) => b[1] - a[1] || N[b[0]].b - N[a[0]].b); // score, puis note bayésienne
    return out.slice(0, K_MAX);
  }
  /**
   * Voisins communs de plusieurs jeux au centre C = {c_1 … c_m} : score agrégé S(v) des similarités s(v, c_j)
   *   min  (« ET », ressemble à tous) : S(v) = min_j s(v, c_j)
   *   mean (« Moyenne »)              : S(v) = (1/m) Σ_j s(v, c_j)   (s = 0 si v n'est pas candidat pour c_j)
   * Un jeu écarté par les options pour l'un des centres est écarté. Puis top-K_MAX comme neighbors (pépites comprises).
   * @param {number[]} centers @param {{metric: string, w: Record<string, number>}} cfg @param {any} opts
   * @param {Uint8Array} pass @param {"min" | "mean"} agg
   * @returns {any[][]}  [indice, S, (score pépite,) similarités par centre]
   */
  function multiNeighbors(centers, cfg, opts, pass, agg) {
    const ck = `${cfgKey(ATTR_KEYS, cfg)}|${opts.gems ? 1 : 0}|${centers.join(",")}|${agg}`;
    const hit = cache.get(ck);
    if (hit) return hit;
    const maps = centers.map((c) =>
      scoreAll(c, cfg, { ...opts, noFranchise: false, noReimpl: false, noExpLine: false }, pass),
    );
    const cset = new Set(centers);
    /** @type {Set<number>} */
    const cand = new Set();
    maps.forEach((m) => m.forEach((_, v) => cand.add(v)));
    const out = [];
    for (const v of cand) {
      if (cset.has(v) || centers.some((c) => excluded(c, v, opts))) continue;
      const sims = maps.map((m) => m.get(v) ?? 0);
      const S = agg === "mean" ? sims.reduce((a, b) => a + b, 0) / sims.length : Math.min(...sims);
      if (S > 0) out.push([v, S, sims]);
    }
    const top = rank(out, opts);
    cache.set(ck, top);
    return top;
  }
  return {
    neighbors,
    multiNeighbors,
    invalidate() {
      cache = new Map();
    },
  };
}
