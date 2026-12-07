import { test } from "node:test";
import assert from "node:assert/strict";
import { nodeRadius, screenRank, SIZE_MODES, R_MIN, R_MAX } from "../../web/lib/node-size.js";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test("rang à l'écran : plus petite valeur -> 0, plus grande -> 1, ex aequo au rang moyen, inconnues ignorées", () => {
  const rk = screenRank([2000, 2010, 2020, 2020, null, undefined]);
  near(rk(2000), 0);
  near(rk(2010), 1 / 3);
  near(rk(2020), (2 + 3) / 2 / 3);
  near(rk(1990), 0);
  near(rk(2030), 1);
});
test("rang à l'écran : un seul jeu ou aucun -> taille maximale", () => {
  near(screenRank([7])(7), 1);
  near(screenRank([])(7), 1);
});
test("rayon : R_MIN à R_MAX selon le rang parmi les jeux affichés, quelle que soit l'échelle", () => {
  for (const vals of [
    [500, 2000, 150000],
    [6.1, 6.2, 6.3],
    [-40, 0, 60],
  ]) {
    const rk = screenRank(vals);
    near(nodeRadius(vals[0], rk), R_MIN);
    near(nodeRadius(vals[1], rk), (R_MIN + R_MAX) / 2);
    near(nodeRadius(vals[2], rk), R_MAX);
  }
});
test("valeur inconnue : taille minimale", () => {
  const rk = screenRank([1, 2, 3]);
  near(nodeRadius(null, rk), R_MIN);
  near(nodeRadius(undefined, rk), R_MIN);
});
test("plage de tailles large : rapport R_MAX / R_MIN ≥ 6", () => assert.ok(R_MAX / R_MIN >= 6));
test("modes", () => assert.deepEqual(SIZE_MODES, ["r", "w", "av", "y", "cr"]));
