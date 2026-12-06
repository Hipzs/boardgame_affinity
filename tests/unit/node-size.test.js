import { test } from "node:test";
import assert from "node:assert/strict";
import { nodeRadius, yearRank, SIZE_MODES, R_MIN, R_MAX } from "../../web/lib/node-size.js";

const g = (o = {}) => ({ r: 1000, w: 3, av: 7, y: 2016, ...o });
const YR = yearRank([2000, 2010, 2020, 2020, null]);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test("avis (défaut) : formule historique 4 + 2,2·log10(avis)", () => {
  near(nodeRadius(g(), "r", YR), 4 + 2.2 * 3);
  near(nodeRadius(g({ r: 1 }), "r", YR), 4 + 2.2);
  near(nodeRadius(g(), "inconnu", YR), 4 + 2.2 * 3);
});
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
  near(YR(1990), 0);
  near(YR(2000), 0.125);
  near(YR(2015), 0.5);
  near(YR(2020), 0.75);
  near(YR(2030), 1);
});
test("valeur inconnue : taille minimale", () => {
  near(nodeRadius(g({ w: null }), "w", YR), R_MIN);
  near(nodeRadius(g({ y: null }), "y", YR), R_MIN);
  near(nodeRadius(g({ y: 0 }), "y", YR), R_MIN);
});
test("modes", () => assert.deepEqual(SIZE_MODES, ["r", "w", "av", "y"]));
