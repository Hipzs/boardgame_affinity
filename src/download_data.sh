#!/usr/bin/env bash
# Ancien dump BoardGameGeek figé (TidyTuesday 2022-01-25, sans poids) dans data/raw/.
# Données à jour : python3 src/fetch_bgg.py (API XML BGG, jeton requis).
# Données BGG : usage non commercial, citer BoardGameGeek comme source.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p data/raw
base="https://raw.githubusercontent.com/rfordatascience/tidytuesday/master/data/2022/2022-01-25"
for f in details.csv ratings.csv; do
  curl -sSfL -o "data/raw/$f" "$base/$f"
done
ls -l data/raw
