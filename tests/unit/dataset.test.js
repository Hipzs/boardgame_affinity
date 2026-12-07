import { test } from "node:test";
import assert from "node:assert/strict";
import { loadDataset, TAG_KEYS } from "../../web/lib/dataset.js";
import { buildEmojiIndex } from "../../web/lib/emoji-index.js";
import { EMOJI } from "../../web/emoji.js";
import { loadFixture } from "./helpers.js";

test("dataset : libellés, résolution de saisie, index des étiquettes triés par fréquence", () => {
  const ds = loadDataset(loadFixture());
  const i = /** @type {number} */ (ds.byId.get(167791));
  assert.match(ds.label(i), /^Terraforming Mars/);
  assert.equal(ds.resolve("terraforming mars"), i);
  assert.equal(ds.resolve("TERRAFORMING"), i);
  assert.equal(ds.resolve(""), -1);
  assert.equal(ds.resolve("zzzzzz jeu inexistant"), -1);
  for (const key of Object.keys(TAG_KEYS)) {
    const o = ds.tagOrder[key],
      f = ds.tagFreq[key];
    for (let j = 1; j < o.length; j++) assert.ok(f[o[j - 1]] >= f[o[j]]);
  }
});
test("dataset : recherche par titre traduit, sans casse ni accents", () => {
  const D = loadFixture();
  const i = D.nodes.findIndex((g) => g.id === 167791);
  D.nodes[i] = { ...D.nodes[i], an: ["Terraformación de Marte", "Мars Тераформинг"] };
  const ds = loadDataset(D);
  assert.equal(ds.resolve("terraformacion de marte"), i);
  assert.equal(ds.resolve("TERRAFORMACIÓN"), i);
  assert.equal(ds.resolve("Тераформинг"), i);
  assert.equal(ds.resolve("terraforming:mars"), i); // ponctuation ignorée
  const m = ds.matchGames("terraformacion");
  assert.deepEqual(m[0], { i, alt: "Terraformación de Marte" });
  const p = ds.matchGames("terra", 5);
  assert.ok(p.length <= 5 && p[0].i === i && p[0].alt === null); // nom commençant par la saisie avant le reste
  assert.deepEqual(ds.matchGames("   "), []);
});
test("émojis : un émoji de thème dominant par jeu, « · » pour une étiquette inconnue", () => {
  const D = loadFixture();
  const E = buildEmojiIndex(D, EMOJI);
  assert.equal(E.DOM_EMO.length, D.nodes.length);
  assert.ok(E.DOM_EMO.some((e) => e && e !== "·"));
  assert.equal(E.emo("f", 0), "");
  const none = buildEmojiIndex(D, { themes: {}, families: {} });
  assert.equal(none.emo("c", 0), "·");
});
