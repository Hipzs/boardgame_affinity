/* Vue graphe : rendu SVG d3 (nœuds, liens, zoom), infobulles, ligne de rendu. */
import { BUDGET, MAX_NODES, worst } from "../../lib/bfs.js";
import { METRICS } from "../../lib/metrics.js";
import { $, escapeHtml } from "../../ui/html.js";
import { thumbUrl } from "../../lib/thumb.js";
import { nodeRadius, screenRank, SIZE_MODES, SIZE_INFO, SIZE_FMT } from "../../lib/node-size.js";

export function install(app) {
  const {
    N,
    depthColor,
    ATTRS,
    ATTR_KEYS,
    DOM_EMO,
    BEH,
    markWish,
    markTrade,
    state,
    attrWeights,
    pairDetail,
    label,
    key,
    expand,
  } = app;
  Object.assign(app, { tipShow, tipHide, breakdown, nodeTip, render, drawSizeButtons }); // fonctions : disponibles dès le début (hissées)
  // --- Rendu SVG ----------------------------------------------------------------------------
  const svg = d3.select("#graph");
  const root = svg.append("g");
  const gLinks = root.append("g");
  const gHits = root.append("g");
  const gNodes = root.append("g");
  // Vignettes BGG (bascule Descendant / Note / Image) : URL par jeu, découpées en disque (clip partagé, relatif à l'image).
  const THUMB = N.map((g) => thumbUrl(g.im));
  svg
    .append("defs")
    .append("clipPath")
    .attr("id", "thumb-clip")
    .attr("clipPathUnits", "objectBoundingBox")
    .append("circle")
    .attr("cx", 0.5)
    .attr("cy", 0.5)
    .attr("r", 0.5);
  const zoom = d3
    .zoom()
    .scaleExtent([0.2, 5])
    .on("zoom", (e) => root.attr("transform", e.transform));
  svg.call(zoom).on("dblclick.zoom", null);
  const tip = $("#tooltip");
  // Nom affiché sur le graphe et la carte : précédé de l'émoji du thème dominant si la case « Émojis » est cochée.
  const gameName = (i) => (state.emoji && DOM_EMO[i] ? `${DOM_EMO[i]} ${N[i].n}` : N[i].n);
  let sim = null;
  app.current = { parent: new Map() };

  // Selon la bascule « Taille » : rang de la valeur parmi les jeux affichés à l'écran (recalculé à chaque dessin du
  // graphe, drawGraph) ; rayon minimal de 11 px quand la note est écrite dans la bulle, 10 px pour une vignette.
  const crScore = (/** @type {number} */ i) => BEH.wish.pct[i] - BEH.trade.pct[i];
  /** @type {Record<string, (i: number) => number | null | undefined>} */
  const SIZE_VAL = { r: (i) => N[i].r, w: (i) => N[i].w, av: (i) => N[i].av, y: (i) => N[i].y || null, cr: crScore };
  const sizeVal = (/** @type {number} */ i) => (SIZE_VAL[state.size] || SIZE_VAL.r)(i);
  let sizeRank = screenRank([]);
  const radius = (i) =>
    Math.max(nodeRadius(sizeVal(i), sizeRank), state.showRating ? 11 : 0, state.fill === "img" && THUMB[i] ? 10 : 0);
  // Bascule « Taille » (même style que Graphe / Carte), visible sur le graphe seulement.
  function drawSizeButtons() {
    $("#size-row").innerHTML = SIZE_MODES.map(
      (m) =>
        `<button type="button" class="view-btn${state.size === m ? " on" : ""}" data-size="${m}" ` +
        `aria-pressed="${state.size === m}" data-help="${escapeHtml(SIZE_INFO[m].help)}">${SIZE_INFO[m].label}</button>`,
    ).join("");
  }
  drawSizeButtons();
  // Légende sous la bascule : plus petite et plus grosse bulle du graphe affiché, avec leur valeur.
  function drawSizeLegend(/** @type {number[]} */ idx) {
    const get = sizeVal;
    const known = idx.filter((i) => get(i) != null);
    if (!known.length) return void ($("#size-legend").innerHTML = "");
    const val = (/** @type {number} */ i) => /** @type {number} */ (get(i));
    const lo = known.reduce((a, b) => (val(b) < val(a) ? b : a));
    const hi = known.reduce((a, b) => (val(b) > val(a) ? b : a));
    // Cercles de la légende à mi-échelle (une bulle de 24 px ferait une légende de 50 px de haut).
    const dot = (/** @type {number} */ i) => {
      const r = Math.max(1.5, radius(i) / 2);
      const d = Math.ceil(r) + 1;
      return `<svg width="${2 * d}" height="${2 * d}" aria-hidden="true"><circle cx="${d}" cy="${d}" r="${r.toFixed(1)}"/></svg>`;
    };
    const fmt = SIZE_FMT[state.size] || SIZE_FMT.r;
    $("#size-legend").innerHTML =
      `${dot(lo)}<span>${fmt(val(lo))}</span><span class="arrow">→</span>${dot(hi)}<span>${fmt(val(hi))}</span>` +
      `<span class="px">(${radius(lo).toFixed(0)} à ${radius(hi).toFixed(0)} px)</span>`;
  }
  // Légende des liens : plus faible et plus forte ressemblance s du graphe affiché, avec l'épaisseur correspondante.
  const LW_MIN = 0.8,
    LW_MAX = 7;
  function drawLinkLegend(/** @type {{s: number}[]} */ lk) {
    if (lk.length < 2) return void ($("#link-legend").innerHTML = "");
    const ss = lk.map((l) => l.s);
    const bar = (/** @type {number} */ w) =>
      `<svg width="22" height="10" aria-hidden="true"><line x1="1" y1="5" x2="21" y2="5" stroke-width="${w}"/></svg>`;
    const f = (/** @type {number} */ x) => x.toFixed(2).replace(".", ",");
    $("#link-legend").innerHTML =
      `<span>liens</span>${bar(LW_MIN)}<span>s ${f(Math.min(...ss))}</span><span class="arrow">→</span>` +
      `${bar(LW_MAX)}<span>s ${f(Math.max(...ss))}</span>`;
  }
  $("#size-row").addEventListener("click", (e) => {
    const b = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest("[data-size]"));
    if (!b || b.dataset.size === state.size) return;
    state.size = b.dataset.size;
    drawSizeButtons();
    app.hideHelp();
    if (state.center >= 0) render();
  });
  // Note moyenne BGG -> couleur (viridis, saturée en dehors de [5,5 ; 8,5]).
  const ratingColor = d3.scaleSequential(d3.interpolateViridis).domain([5.5, 8.5]).clamp(true);
  // Texte noir ou blanc selon la luminance du fond.
  const textOn = (bg) => {
    const c = d3.rgb(bg);
    return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b > 140 ? "#111" : "#fff";
  };

  // --- Infobulles -------------------------------------------------------------------------------
  // Fiche épinglée (clic sur un lien) : le survol ne la remplace pas ; fermée par ×, Échap, clic dans le vide ou redessin.
  let pinned = null;
  function tipShow(html, e) {
    if (pinned) return;
    tip.innerHTML = html;
    tip.hidden = false;
    tipMove(e);
  }
  // Place une infobulle près du pointeur, dans la zone du graphe (bascule à gauche / au-dessus près des bords).
  // Téléphone (≤ 820 px) : posée en bas de la scène (graphe ou carte), sur toute sa largeur, sous le doigt jamais.
  const phone = window.matchMedia("(max-width: 820px)");
  function placeTip(el, e) {
    const wrap = $("#graph-wrap");
    const r = wrap.getBoundingClientRect();
    el.classList.toggle("tip-docked", phone.matches);
    if (phone.matches) {
      const s = $("#stage").getBoundingClientRect();
      el.style.left = `${s.left - r.left + 6}px`;
      el.style.width = `${s.width - 12}px`;
      el.style.top = `${Math.max(4, s.bottom - r.top + wrap.scrollTop - el.offsetHeight - 6)}px`;
      return;
    }
    el.style.width = "";
    const x = e.clientX - r.left + 12,
      y = e.clientY - r.top + 12;
    el.style.left = `${Math.max(4, x + el.offsetWidth > r.width ? x - el.offsetWidth - 24 : x)}px`;
    el.style.top = `${Math.max(4, y + el.offsetHeight > r.height ? y - el.offsetHeight - 24 : y)}px`;
  }
  const tipMove = (e) => placeTip(tip, e);
  function tipHide() {
    if (pinned) return;
    tip.hidden = true;
  }
  function unpin() {
    if (!pinned) return;
    pinned = null;
    tip.classList.remove("pinned");
    gLinks.selectAll("line").classed("pinned", false);
    tipHide();
  }
  function pinLink(l, e) {
    unpin();
    tipShow(
      `<button type="button" class="tip-close" aria-label="Fermer">×</button>${linkTip(l.source.i, l.target.i, l.s, true)}`,
      e,
    );
    pinned = l;
    tip.classList.add("pinned");
    gLinks.selectAll("line").classed("pinned", (x) => x === l);
  }
  tip.addEventListener("click", (e) => {
    if (/** @type {HTMLElement} */ (e.target).closest(".tip-close")) unpin();
  });
  document.addEventListener("keydown", (e) => e.key === "Escape" && unpin());
  svg.on("click.unpin", unpin);

  // « s = … (Cosinus IDF) · méca 0,8 · thème 0,2 · … » : décomposition par attribut pondéré.
  function breakdown(u, v) {
    const { parts } = pairDetail(u, v);
    const w = attrWeights();
    return Object.entries(parts)
      .map(([k, x]) => `${ATTRS[k].short} ${x.toFixed(2)} (×${w[k].toFixed(2)})`)
      .join(" · ");
  }
  // Infobulle d'un jeu : titre, puis deux lignes de critères, puis le début de la description.
  //   ligne 1 : note moyenne · note bayésienne · avis · ressemblance avec le jeu parent
  //   ligne 2 : convoitise · revente (centile et ratio à la médiane) · niveau dans le graphe
  function nodeTip(i, level = null) {
    const g = N[i];
    const p = app.current.parent.get(i);
    const sig = (k, name) => {
      const cls = (k === "wish" ? markWish(i) : markTrade(i)) ? ` class="${k === "wish" ? "w" : "t"}"` : "";
      return `<span${cls}>${name} c${Math.round(BEH[k].pct[i])} (×${Math.exp(BEH[k].x[i] - BEH[k].median).toFixed(2)})</span>`;
    };
    // Votes : « ★ note des joueurs (note bayésienne BGG) »
    const l1 = [
      `★ ${g.av.toFixed(2)} (${g.b.toFixed(2)} BGG)`,
      `${g.r.toLocaleString("fr-FR")} avis`,
      p ? `s ${p[1].toFixed(3)} avec ${escapeHtml(N[p[0]].n)}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    const sims = app.current.multi?.get(i);
    const lm = sims
      ? `<span class="tl">${state.agg === "min" ? "ET" : "Moyenne"} ${(state.agg === "min" ? Math.min(...sims) : sims.reduce((a, b) => a + b, 0) / sims.length).toFixed(2)} : ` +
        app
          .centers()
          .map((c, j) => `${escapeHtml(N[c].n)} ${sims[j].toFixed(2)}`)
          .join(" · ") +
        `</span>`
      : "";
    const l2 = [
      sig("wish", "convoitise"),
      sig("trade", "revente"),
      level !== null ? (level === 0 ? (state.extra.length ? "au centre" : "jeu choisi") : `niveau ${level}`) : null,
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      `<b>${escapeHtml(label(i))}</b><span class="tl">${l1}</span>${lm}<span class="tl">${l2}</span>` +
      (g.ds ? `<span class="ds">${escapeHtml(g.ds)}</span>` : "")
    );
  }
  // Pourquoi ce lien ? s = Σ_k w_k s_k : part de chaque attribut (w_k s_k / s), puis étiquettes communes, les plus rares
  // d'abord (IDF décroissant : une mécanique que peu de jeux ont pèse plus). full (clic) : aussi les mécaniques propres
  // à chaque jeu et des listes plus longues ; survol : version courte.
  function linkTip(u, v, s, full = false) {
    const { parts } = pairDetail(u, v);
    const w = attrWeights();
    const byIdf = (k) => (a, b) => (ATTRS[k].idf ? ATTRS[k].idf[b] - ATTRS[k].idf[a] : 0);
    const names = (k, ts, max) => {
      const xs = [...ts].sort(byIdf(k)).map((t) => escapeHtml(ATTRS[k].dict[t]));
      return xs.length ? xs.slice(0, max).join(", ") + (xs.length > max ? ` … (+${xs.length - max})` : "") : "aucune";
    };
    const max = full ? 40 : 8;
    const keys = Object.keys(parts);
    const contrib = keys.map((k) => w[k] * parts[k]);
    const tot = contrib.reduce((a, b) => a + b, 0) || 1;
    const why =
      `<div class="why">` +
      keys
        .map(
          (k, j) =>
            `<span>${ATTRS[k].short}</span><span class="bar" style="width:${((100 * contrib[j]) / tot).toFixed(0)}%"></span>` +
            `<span class="num">${Math.round((100 * contrib[j]) / tot)} % · s ${parts[k].toFixed(2)} ×${w[k].toFixed(2)}</span>`,
        )
        .join("") +
      `</div>`;
    const commons = ATTR_KEYS.filter((k) => w[k] > 0 || k === "m" || k === "c")
      .map((k) => {
        const A = ATTRS[k];
        const shared = [...A.set[u]].filter((t) => A.set[v].has(t));
        let html = `<span class="tg"><b>${A.label} en commun (${shared.length})</b> : ${names(k, shared, max)}</span>`;
        if (full && k === "m") {
          const only = (a, b) => [...A.set[a]].filter((t) => !A.set[b].has(t));
          html +=
            `<span class="tg only"><b>Seulement ${escapeHtml(N[u].n)}</b> : ${names(k, only(u, v), 12)}</span>` +
            `<span class="tg only"><b>Seulement ${escapeHtml(N[v].n)}</b> : ${names(k, only(v, u), 12)}</span>`;
        }
        return html;
      })
      .join("");
    return (
      `<b>${escapeHtml(N[u].n)} ↔ ${escapeHtml(N[v].n)}</b><br>s = ${s.toFixed(3)} (${METRICS[state.metric].label})` +
      `${why}${commons}` +
      (full ? "" : `<span class="tg only">Cliquer le lien pour garder cette fiche ouverte.</span>`)
    );
  }

  function render() {
    const ex = expand();
    const { level, parent, links, truncated, pruned } = ex;
    // Plusieurs jeux au centre : similarité de chaque voisin commun avec chaque centre (infobulles, détails).
    const multi = new Map();
    if (state.extra.length) for (const e of app.multiNeighbors()) multi.set(e[0], e[e.length - 1]);
    app.current = { parent, level, multi };
    $("#tau-msg").textContent =
      state.tau > 0 ? `${pruned} lien${pruned > 1 ? "s" : ""} coupé${pruned > 1 ? "s" : ""}` : "";
    const nPass = app.pass.reduce((a, b) => a + b, 0);
    // Ligne sous Voisins / Profondeur : jeux affichés sur le maximum possible (pire cas W(k, d), budget 300).
    $("#kd-msg").textContent =
      `${level.size - 1 - state.extra.length} / ${worst(state.k, state.depth)} jeux affichés (max ${BUDGET}), ${links.filter((l) => !l.cross).length} liens d'arbre` +
      (state.cross ? `, ${links.filter((l) => l.cross).length} liens croisés` : "") +
      (truncated ? ` · tronqué à ${MAX_NODES} jeux` : "") +
      ` · ${nPass} / ${N.length} jeux passent les filtres` +
      (level.size === 1 ? " · aucun voisin : élargir les filtres" : "");
    if (state.view === "map") app.drawMap(ex);
    else drawGraph(ex);
    app.drawAgreement();
    app.select(
      state.selected >= 0 && (level.has(state.selected) || state.view === "map") ? state.selected : state.center,
    );
    app.applyPick();
  }

  function drawGraph({ level, parent, links }) {
    unpin();
    sizeRank = screenRank([...level.keys()].map(sizeVal));
    drawSizeLegend([...level.keys()]);
    const { width, height } = svg.node().getBoundingClientRect();
    const cx = width / 2,
      cy = height / 2;

    // Continuité des positions (corrige le « saut » à chaque actualisation) :
    // sans x/y, d3 place les nouveaux nœuds en spirale autour de (0,0), puis ils glissent vers le centre.
    // 1) on reprend les positions de la simulation précédente, translatées pour que le nouveau centre soit au milieu ;
    // 2) un nœud nouveau naît à côté de son parent (ordre BFS : le parent est déjà placé).
    const prev = new Map(sim ? sim.nodes().map((n) => [n.i, n]) : []);
    // Jeux au centre : épinglés sur un cercle de rayon 110 px autour du milieu (seul : au milieu), le jeu choisi à gauche.
    const CS = app.centers();
    const multi = CS.length > 1;
    const spot = new Map(
      CS.map((c, j) => {
        const a = Math.PI + (2 * Math.PI * j) / CS.length;
        return [c, multi ? { x: cx + 110 * Math.cos(a), y: cy + 110 * Math.sin(a) } : { x: cx, y: cy }];
      }),
    );
    const pc = prev.get(state.center);
    const dx = pc ? spot.get(state.center).x - pc.x : 0,
      dy = pc ? spot.get(state.center).y - pc.y : 0;
    const placed = new Map();
    const nodes = [...level.keys()].map((i) => {
      const n = { i, d: level.get(i) };
      const o = prev.get(i);
      if (o) {
        n.x = o.x + dx;
        n.y = o.y + dy;
      } else if (n.d === 0) {
        n.x = spot.get(i).x;
        n.y = spot.get(i).y;
      } else {
        const p = placed.get(parent.get(i)[0]) || { x: cx, y: cy };
        const a = Math.random() * 2 * Math.PI;
        n.x = p.x + 30 * Math.cos(a);
        n.y = p.y + 30 * Math.sin(a);
      }
      n.vx = 0;
      n.vy = 0;
      if (n.d === 0) {
        n.fx = spot.get(i).x;
        n.fy = spot.get(i).y;
      }
      placed.set(i, n);
      return n;
    });
    const reused = nodes.filter((n) => prev.has(n.i)).length;
    // Recentrage : la translation (dx, dy) est compensée par le zoom, puis on revient en douceur (panoramique animé).
    if (dx || dy) {
      const t = d3.zoomTransform(svg.node());
      svg.interrupt().call(zoom.transform, t.translate(-dx, -dy));
      svg.transition().duration(450).call(zoom.transform, t);
    }
    const lk = links.map((l) => ({ ...l }));

    // Épaisseur et opacité des liens : rang de s parmi les liens affichés (comme la taille des bulles) ;
    // liens croisés (pointillés) sur la même échelle, plus fins.
    const sRank = screenRank(lk.map((l) => l.s));
    const lw = (l) => (l.cross ? 0.6 : 1) * (LW_MIN + (LW_MAX - LW_MIN) * sRank(l.s));
    const lop = (l) => 0.35 + 0.6 * sRank(l.s);
    drawLinkLegend(lk);
    const lkey = (l) => key(l.source.i ?? l.source, l.target.i ?? l.target);

    const link = gLinks
      .selectAll("line")
      .data(lk, lkey)
      .join("line")
      .attr("class", (l) => `link${l.cross ? " cross" : ""}`)
      .attr("stroke-width", lw)
      .attr("stroke-opacity", lop)
      .classed("pinned", (l) => pinned != null && lkey(l) === lkey(pinned));
    // Zone de survol élargie (trait transparent de 9 px) : mécaniques et catégories communes.
    const hit = gHits
      .selectAll("line")
      .data(lk, lkey)
      .join("line")
      .attr("class", "hit")
      .on("click", (e, l) => {
        e.stopPropagation();
        pinLink(l, e);
      })
      .on("mouseenter", (e, l) => {
        link.classed("hover", (x) => x === l);
        tipShow(linkTip(l.source.i, l.target.i, l.s), e);
      })
      .on("mousemove", tipMove)
      .on("mouseleave", () => {
        link.classed("hover", false);
        tipHide();
      });

    const img = (n) => (state.fill === "img" ? THUMB[n.i] : null);
    const node = gNodes
      .selectAll("g.node")
      .data(nodes, (n) => n.i)
      .join((enter) => {
        const g = enter.append("g");
        g.append("image").attr("class", "thumb").attr("clip-path", "url(#thumb-clip)");
        g.append("circle").attr("class", "bubble");
        g.append("text").attr("class", "sig-plus").attr("dy", "0.35em");
        g.append("text").attr("class", "sig-minus").attr("dy", "0.35em");
        g.append("text").attr("class", "rating").attr("dy", "0.35em");
        g.append("text").attr("class", "label").attr("dy", "0.32em");
        return g;
      })
      .attr(
        "class",
        (n) =>
          `node d${n.d}${n.i === state.selected ? " selected" : ""}` +
          `${n.d === 0 && !app.pass[n.i] ? " filtered-out" : ""}` +
          `${img(n) ? " on-img" : ""}`,
      );
    const R = (n) => radius(n.i) + (n.d === 0 ? 3 : 0);
    // Remplissage : note (viridis), vignette BGG (cercle transparent posé sur l'image), sinon couleur de niveau.
    const fill = (n) => (state.fill === "av" ? ratingColor(N[n.i].av) : depthColor(n.d));
    // Signaux par jeu, hors de la bulle : « + » verts (convoitise) juste au-dessus, « − » rouges (revente) juste en dessous ;
    // « + » : 1 en bas de l'intervalle, 3 en haut ; « − » : l'inverse (3 en bas, 1 en haut).
    const sigLevel = (k, i) => {
      const [lo, hi] = app.sigInt[k];
      const t = hi > lo ? Math.max(0, (BEH[k].pct[i] - lo) / (hi - lo)) : 1;
      // revente : bas de l'intervalle (jeu gardé) = 3 « − », haut = 1
      return Math.min(3, 1 + Math.floor(3 * (k === "trade" ? 1 - t : t)));
    };
    const RATE_FS = (n) => Math.min(12, R(n) * 0.6);
    const SIG_FS = (n) => Math.max(9, Math.min(12, R(n) * 0.6));
    const sigText = (sel, mark, k, ch, sign) =>
      node
        .select(sel)
        .text((n) => (state.signals && mark(n.i) ? ch.repeat(sigLevel(k, n.i)) : ""))
        .attr("y", (n) => sign * (R(n) + 0.5 * SIG_FS(n) + 1))
        .style("font-size", (n) => `${SIG_FS(n).toFixed(1)}px`);
    // Sur une vignette, le contour garde la couleur de niveau (descendance).
    node
      .select("circle.bubble")
      .attr("r", R)
      .attr("fill", (n) => (img(n) ? "none" : fill(n)))
      .style("stroke", (n) => (img(n) ? depthColor(n.d) : null));
    node
      .select("image.thumb")
      .attr("href", (n) => img(n))
      .attr("display", (n) => (img(n) ? null : "none"))
      .attr("x", (n) => -R(n))
      .attr("y", (n) => -R(n))
      .attr("width", (n) => 2 * R(n))
      .attr("height", (n) => 2 * R(n))
      .attr("preserveAspectRatio", "xMidYMid slice");
    sigText("text.sig-plus", markWish, "wish", "+", -1);
    sigText("text.sig-minus", markTrade, "trade", "−", 1);
    node
      .select("text.rating")
      .text((n) => (state.showRating ? N[n.i].av.toFixed(1) : ""))
      // Note en bas de la bulle (le centre reste libre pour la vignette).
      .style("font-size", (n) => `${RATE_FS(n).toFixed(1)}px`)
      .attr("y", (n) => R(n) - 0.55 * RATE_FS(n) - 1)
      .style("fill", (n) => (img(n) ? "#fff" : textOn(fill(n))));
    node
      .select("text.label")
      .attr("x", (n) => R(n) + 5)
      .text((n) => (n.d === 0 || nodes.length <= 40 || (n.d === 1 && nodes.length <= 80) ? gameName(n.i) : ""));

    node
      .on("click", (e, n) => {
        e.stopPropagation();
        if (app.pick) app.togglePick(n.i);
        else app.select(n.i);
      })
      .on("dblclick", (e, n) => {
        e.stopPropagation();
        if (!app.pick) app.setCenter(n.i);
      })
      .on("mouseenter", (e, n) => {
        tipShow(nodeTip(n.i, n.d), e);
        app.highlight(n.i, lk);
      })
      .on("mousemove", tipMove)
      .on("mouseleave", () => {
        tipHide();
        app.highlight(-1, lk);
      })
      .call(
        d3
          .drag()
          .on("start", (e, n) => {
            if (!e.active) sim.alphaTarget(0.2).restart();
            n.fx = n.x;
            n.fy = n.y;
          })
          .on("drag", (e, n) => {
            n.fx = e.x;
            n.fy = e.y;
          })
          .on("end", (e, n) => {
            if (!e.active) sim.alphaTarget(0);
            if (n.d !== 0) {
              n.fx = null;
              n.fy = null;
            }
          }),
      );

    if (sim) sim.stop();
    // Énergie initiale réduite quand la plupart des nœuds gardent leur place : mouvement limité aux changements.
    const alpha0 = reused / nodes.length > 0.6 ? 0.3 : 1;
    sim = d3
      .forceSimulation(nodes)
      .alpha(alpha0)
      .force(
        "link",
        d3
          .forceLink(lk)
          .id((n) => n.i)
          .distance((l) => (l.cross ? 140 : 40 + 110 * (1 - l.s)))
          .strength((l) => (l.cross ? 0.05 : 0.7)),
      )
      .force("charge", d3.forceManyBody().strength(nodes.length > 120 ? -90 : -180))
      .force(
        "collide",
        d3.forceCollide((n) => radius(n.i) + (state.signals ? 8 : 3)), // + et − posés hors de la bulle,
      )
      // Plusieurs centres : les voisins communs (niveau 1) au milieu, entre les centres ; les niveaux suivants autour.
      .force(
        "radial",
        d3
          .forceRadial((n) => (multi ? (n.d <= 1 ? 0 : 110 + (n.d - 1) * 95) : n.d * 95), width / 2, height / 2)
          .strength((n) => (multi && n.d === 1 ? 0.04 : 0.25)),
      )
      .on("tick", ticked);
    // Dessin immédiat aux positions initiales : sinon les éléments nouveaux restent une frame en (0,0).
    ticked();
    function ticked() {
      for (const sel of [link, hit]) {
        sel
          .attr("x1", (l) => l.source.x)
          .attr("y1", (l) => l.source.y)
          .attr("x2", (l) => l.target.x)
          .attr("y2", (l) => l.target.y);
      }
      node.attr("transform", (n) => `translate(${n.x},${n.y})`);
    }
  }

  Object.assign(app, { svg, gLinks, gNodes, gameName, ratingColor, textOn, tipMove });
}
