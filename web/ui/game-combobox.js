// @ts-check
/* Liste de suggestions sous le champ « Jeu » (remplace <datalist>, absent ou peu fiable sur mobile).
 * Suggestions dès la 1re lettre : nom anglais ou titre traduit (affiché en dessous), les plus pertinents puis les
 * plus connus d'abord (dataset.matchGames). Clavier : ↑ ↓ pour choisir, Entrée pour afficher, Échap pour fermer. */
import { escapeHtml } from "./html.js";

/**
 * @param {{input: HTMLInputElement, list: HTMLElement, match: (q: string, limit?: number) => {i: number, alt: string | null}[],
 *          label: (i: number) => string, emoji?: (i: number) => string, onPick: (i: number) => void,
 *          onEnter: () => void, limit?: number}} o
 *   onPick : un jeu de la liste est choisi ; onEnter : Entrée sans suggestion sélectionnée (recherche du texte saisi).
 */
export function createGameCombobox({ input, list, match, label, emoji = () => "", onPick, onEnter, limit = 8 }) {
  /** @type {{i: number, alt: string | null}[]} */
  let items = [];
  let active = -1;
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", list.id);
  input.setAttribute("aria-expanded", "false");
  list.setAttribute("role", "listbox");

  function close() {
    items = [];
    active = -1;
    list.hidden = true;
    list.innerHTML = "";
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function draw() {
    list.innerHTML = items
      .map(({ i, alt }, k) => {
        const e = emoji(i);
        return (
          `<li id="${list.id}-${k}" role="option" data-k="${k}" aria-selected="${k === active}"` +
          `${k === active ? ' class="on"' : ""}>${e ? `<span class="emo">${e}</span> ` : ""}${escapeHtml(label(i))}` +
          `${alt ? `<small>« ${escapeHtml(alt)} »</small>` : ""}</li>`
        );
      })
      .join("");
    list.hidden = !items.length;
    input.setAttribute("aria-expanded", String(items.length > 0));
    if (active >= 0) input.setAttribute("aria-activedescendant", `${list.id}-${active}`);
    else input.removeAttribute("aria-activedescendant");
    list.querySelector(".on")?.scrollIntoView({ block: "nearest" });
  }
  function update() {
    items = input.value.trim() ? match(input.value, limit) : [];
    active = -1;
    draw();
  }
  function pick(/** @type {number} */ k) {
    const it = items[k];
    close();
    if (it) onPick(it.i);
  }

  input.addEventListener("input", update);
  input.addEventListener("focus", () => {
    if (input.value.trim()) update();
  });
  input.addEventListener("blur", close);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!items.length) update();
      if (!items.length) return;
      e.preventDefault();
      const d = e.key === "ArrowDown" ? 1 : -1;
      active = (active + d + items.length + 1) % (items.length + 1); // la position items.length = aucune sélection
      if (active === items.length) active = -1;
      draw();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (active >= 0) pick(active);
      else {
        close();
        onEnter();
      }
    } else if (e.key === "Escape") close();
  });
  // pointerdown + preventDefault : le champ garde le focus, donc pas de blur (qui fermerait la liste) avant le choix.
  list.addEventListener("pointerdown", (e) => e.preventDefault());
  list.addEventListener("click", (e) => {
    const li = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest("[data-k]"));
    if (li) pick(Number(li.dataset.k));
  });
  return { close };
}
