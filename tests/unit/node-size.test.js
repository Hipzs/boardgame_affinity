import { test } from "node:test";
import assert from "node:assert/strict";
import { nodeRadius, yearRank, rankOf, SIZE_MODES, R_MIN, R_MAX } from "../../web/lib/node-size.js";

const g = (o = {}) => ({ r: 1000, w: 3, av: 7, y: 2016, ...o });
const YR0 = yearRank([2000, 2010, 2020, 2020, null]);
const YR = { yRank: YR0 };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test("avis (défaut) : log10(avis) linéaire de 500 (R_MIN) à 150 000 (R_MAX), saturé", () => {
  near(nodeRadius(g({ r: 500 }), "r", YR), R_MIN);
  near(nodeRadius(g({ r: 150000 }), "r", YR), R_MAX);
  near(nodeRadius(g({ r: 10 }), "r", YR), R_MIN);
  near(nodeRadius(g({ r: 1e6 }), "r", YR), R_MAX);
  near(nodeRadius(g({ r: Math.sqrt(500 * 150000) }), "inconnu", YR), (R_MIN + R_MAX) / 2);
});
test("convoitise et revente : linéaire en rang du score, rang des scores négatifs ou nuls compris", () => {
  const cr = rankOf([-40, 0, 0, 60]);
  near(cr(-50), 0);
  near(cr(0), 0.5);
  near(cr(100), 1);
  near(nodeRadius(g(), "cr", { yRank: YR0, cr: 1 }), R_MAX);
  near(nodeRadius(g(), "cr", { yRank: YR0, cr: 0 }), R_MIN);
  near(nodeRadius(g(), "cr", { yRank: YR0, cr: 0.5 }), (R_MIN + R_MAX) / 2);
  near(nodeRadius(g(), "cr", YR), R_MIN); // inconnu
});
test("plage de tailles large : rapport R_MAX / R_MIN ≥ 6", () => assert.ok(R_MAX / R_MIN >= 6));
test("poids, note, année : linéaires entre R_MIN et R_MAX, saturés", () => {
  near(nodeRadius(g({ w: 1 }), "w", YR), R_MIN);
  near(nodeRadius(g({ w: 5 }), "w", YR), R_MAX);
  near(nodeRadius(g({ w: 3 }), "w", YR), (R_MIN + R_MAX) / 2);
  near(nodeRadius(g({ av: 5 }), "av", YR), R_MIN);
  near(nodeRadius(g({ av: 9 }), "av", YR), R_MAX);
  near(nodeRadius(g({ av: 7 }), "av", YR), (R_MIN + R_MAX) / 2);
  near(nodeRadius(g({ y: 1950 }), "y", YR), R_MIN);
  near(nodeRadius(g({ y: 2027 }), "y", YR), R_MAX);
  assert.ok(nodeRadius(g({ y: 2020 }), "y", YR) > nodeRadius(g({ y: 2010 }), "y", YR));
});
test("rang des années : part des jeux plus anciens, moitié des ex aequo, inconnues ignorées", () => {
  near(YR0(1990), 0);
  near(YR0(2000), 0.125);
  near(YR0(2015), 0.5);
  near(YR0(2020), 0.75);
  near(YR0(2030), 1);
});
test("valeur inconnue : taille minimale", () => {
  near(nodeRadius(g({ w: null }), "w", YR), R_MIN);
  near(nodeRadius(g({ y: null }), "y", YR), R_MIN);
  near(nodeRadius(g({ y: 0 }), "y", YR), R_MIN);
});
test("modes", () => assert.deepEqual(SIZE_MODES, ["r", "w", "av", "y", "cr"]));
