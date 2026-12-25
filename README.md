# boardgame_affinity

Interface web d'exploration de jeux de société par ressemblance : graphe des plus proches voisins et carte 2D, à partir des données BoardGameGeek.

- **Attributs** comparés : mécaniques, thème (catégories BGG), familles fines, description (mots-clés TF-IDF).
- **Métriques** : cosinus IDF, Jaccard, recouvrement, cosinus souple (co-occurrences NPMI).
- **Filtres** : garder / exclure des étiquettes, famille, auteur, illustrateur, éditeur, joueurs, durée, âge, notes, nombre d'avis (500 au moins par défaut, données dès 100 avis), franchise, réimplémentations, convoitise et revente (intervalles de centiles).
- **Vues** : graphe (parcours en largeur des k plus proches voisins), une carte t-SNE par attribut seul (mécaniques, thème, familles, description), comparateur d'accord entre métriques et attributs, mode « pépites cachées ».

## Essayer en ligne

L'interface est publiée sur GitHub Pages : https://hipzs.github.io/boardgame_affinity/ (le workflow `.github/workflows/pages.yml` publie `web/` à chaque push sur `main`). Les collections sont enregistrées dans le navigateur de chaque visiteur.

## Installation et données

Python 3 avec `pandas`, `numpy`, `scipy`, `scikit-learn`. Les données brutes ne sont pas versionnées : elles se téléchargent puis se régénèrent. Seul l'export final `web/data/games.js` est versionné, pour GitHub Pages : le commiter après chaque nouvel export.

`fetch_bgg.py` demande :

- un **jeton d'application BGG** (https://boardgamegeek.com/applications), seul dans `~/.bgg_token` ou dans la variable `BGG_TOKEN` ;
- la **liste des jeux** : dump officiel https://boardgamegeek.com/data_dumps/bg_ranks (connecté à BGG), dézippé en `data/raw/boardgames_ranks.csv`.

Il garde les jeux de base d'au moins 30 avis, écrit `details.csv`, `ratings.csv` et `weights.csv` (poids = complexité), et reprend où il s'était arrêté s'il est relancé. L'ancien dump figé (TidyTuesday 2022-01-25, sans poids) reste disponible : `bash src/download_data.sh`.

```bash
python3 src/fetch_bgg.py           # données BGG à jour via l'API XML (jeton requis, ≈ 1 h 30) -> data/raw/
python3 src/build_matrix.py        # matrice jeux x mécaniques -> data/processed/
python3 src/build_map.py           # 4 cartes 2D t-SNE, une par attribut (≈ 3 min, ≈ 8 Go de RAM) -> data/processed/map_xy.csv
python3 src/export_web.py          # attributs, NPMI, descriptions -> web/data/games.js
```

## Lancer l'interface

```bash
python3 web/serve.py 8765        # ou : npm run serve (sans cache navigateur)
```

Puis ouvrir http://localhost:8765 (pages : explorateur `index.html`, `collections.html`, carte des mécaniques `mechanics.html`). La bibliothèque d3 est chargée depuis cdnjs (connexion internet nécessaire).

## Développement

```bash
npm install          # une fois (typescript, eslint, prettier, playwright)
npm run check        # types, lint, format
npm test             # tests unitaires (logique pure de web/lib)
npm run test:e2e     # tests bout en bout sur la fixture (npx playwright install chromium la 1re fois)
```

Architecture et conventions : [web/ARCHITECTURE.md](web/ARCHITECTURE.md).

## Structure

```
src/
  download_data.sh   téléchargement du dump
  build_matrix.py    matrice binaire jeux x mécaniques, fréquences, IDF
  similarity.py      prototypes de similarité en Python (Jaccard, cosinus IDF, SVD)
  build_map.py       cartes 2D (t-SNE, ou UMAP si installé), alignées par Procrustes
  compare_maps.py    compare deux cartes (trustworthiness, recall@k, corrélation des distances)
  export_web.py      export des données pour l'interface
web/
  index.html, collections.html, mechanics.html    pages (balisage)
  lib/ ui/ pages/ styles/           code : voir web/ARCHITECTURE.md
  serve.py                          serveur de dev sans cache
tests/
  unit/ e2e/ fixtures/              node:test, Playwright, petite fixture de données
```

## Licence

Le **code** (`src/`, `web/` hors `web/data/`, `tests/`) est sous licence [MIT](LICENSE).

Les **données** (`web/data/games.js` et tout ce qui dérive du dump BGG) ne sont **pas** couvertes par la licence MIT : elles restent soumises aux conditions de BoardGameGeek (ci-dessous).

## Source et licence des données

Données BoardGameGeek, téléchargées via l'[API XML de BGG](https://boardgamegeek.com/wiki/page/BGG_XML_API) (version publiée : décembre 2026 ; avant : [TidyTuesday 2022-01-25](https://github.com/rfordatascience/tidytuesday/tree/master/data/2022/2022-01-25)). Usage non commercial ; BoardGameGeek doit être cité comme source.
