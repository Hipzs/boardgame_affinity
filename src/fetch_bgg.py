#!/usr/bin/env python3
"""Télécharge les données BoardGameGeek à jour via l'API XML v2 (jeton d'application requis).

Produit dans data/raw/ les mêmes fichiers que le dump TidyTuesday 2022 (mêmes colonnes, listes sérialisées
"['A', 'B']"), donc le reste du pipeline (build_matrix, build_map, export_web) ne change pas :
  - details.csv  : description, joueurs, durée, âge, catégories, mécaniques, familles, extensions,
                   réimplémentations, auteurs, illustrateurs, éditeurs, possédé / échange / recherché / souhaits ;
  - ratings.csv  : rang, moyenne, moyenne bayésienne, nombre d'avis ;
  - weights.csv  : poids (complexité moyenne, 1–5) et nombre de votes de poids.

Liste des jeux :
  1. data/raw/boardgames_ranks.csv (dump officiel https://boardgamegeek.com/data_dumps/bg_ranks, à télécharger
     connecté à BGG et dézipper) : jeux de base (is_expansion = 0) avec au moins --min-ratings avis ;
  2. sinon, les identifiants du details.csv existant (rafraîchit les jeux connus, sans les nouveautés).

Jeton : fichier ~/.bgg_token (le jeton seul, ou une ligne `export BGG_TOKEN=...`), ou variable BGG_TOKEN.
Il n'est jamais affiché.

Reprise : chaque lot reçu est ajouté à data/raw/bgg_api/items.jsonl ; relancer le script reprend où il
s'est arrêté. --build-only reconstruit les CSV depuis ce cache sans rien télécharger.

Noms traduits (recherche par titre français, etc.) : --names 500 -> data/raw/names.csv (jeux d'au moins 500 avis).

Usage : python3 src/fetch_bgg.py [--min-ratings 30] [--delay 5] [--limit N] [--build-only] [--names MIN]
Données BGG : usage non commercial, citer BoardGameGeek comme source.
"""
import argparse
import json
import os
import re
import shutil
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
CACHE = RAW / "bgg_api"
ITEMS = CACHE / "items.jsonl"
BACKUP = RAW / "tidytuesday_2022"
API = "https://boardgamegeek.com/xmlapi2/thing"
BATCH = 20  # maximum d'identifiants par requête accepté par /thing
UA = "boardgame_affinity-fetch/1.0"
LINKS = ["boardgamecategory", "boardgamemechanic", "boardgamefamily", "boardgameexpansion",
         "boardgameimplementation", "boardgamedesigner", "boardgameartist", "boardgamepublisher"]


def read_token():
    tok = os.environ.get("BGG_TOKEN", "").strip()
    p = Path.home() / ".bgg_token"
    if not tok and p.exists():
        for line in p.read_text().splitlines():
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            m = re.match(r"^(?:export\s+)?BGG_TOKEN\s*=\s*['\"]?([^'\"\s]+)", line)
            tok = m.group(1) if m else line
    if not tok:
        sys.exit("Jeton BGG introuvable : mettre le jeton dans ~/.bgg_token (voir l'en-tête du script).")
    return tok


def game_ids(min_ratings):
    ranks = RAW / "boardgames_ranks.csv"
    if ranks.exists():
        r = pd.read_csv(ranks)
        if "is_expansion" in r:
            r = r[r["is_expansion"] == 0]
        r = r[r["usersrated"].fillna(0) >= min_ratings]
        print(f"Liste : {ranks.name}, {len(r)} jeux de base avec >= {min_ratings} avis")
        return [int(x) for x in r.sort_values("usersrated", ascending=False)["id"]]
    src = BACKUP / "details.csv" if (BACKUP / "details.csv").exists() else RAW / "details.csv"
    ids = [int(x) for x in pd.read_csv(src, usecols=["id"])["id"]]
    print(f"Liste : identifiants de {src.relative_to(ROOT)} ({len(ids)} jeux, sans les nouveautés)")
    return ids


def fetch(ids, token, delay):
    """Un lot ; 202 (file d'attente BGG), 429 (trop de requêtes) et 5xx -> attente croissante puis nouvel essai."""
    q = urllib.parse.urlencode({"id": ",".join(map(str, ids)), "stats": 1, "type": "boardgame"})
    req = urllib.request.Request(f"{API}?{q}", headers={"Authorization": f"Bearer {token}", "User-Agent": UA})
    wait = delay
    for _ in range(8):
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                if resp.status == 200:
                    return resp.read()
                code = resp.status
        except urllib.error.HTTPError as e:
            code = e.code
            if code in (401, 403):
                sys.exit(f"HTTP {code} : jeton refusé par BGG (vérifier ~/.bgg_token).")
        except (urllib.error.URLError, TimeoutError) as e:
            code = str(e)
        wait = min(wait * 2, 120)
        print(f"  réponse {code}, nouvel essai dans {wait:.0f} s", flush=True)
        time.sleep(wait)
    sys.exit("Abandon : BGG ne répond pas (relancer plus tard, la reprise est automatique).")


def val(el, path, cast=str):
    x = el.find(path)
    if x is None or x.get("value") in (None, ""):
        return None
    try:
        return cast(x.get("value"))
    except ValueError:
        return None


def parse(xml_bytes):
    out = []
    for it in ET.fromstring(xml_bytes).iter("item"):
        name = it.find("name[@type='primary']")
        st = it.find("statistics/ratings")
        rank = None
        if st is not None:
            rk = st.find("ranks/rank[@name='boardgame']")
            if rk is not None and rk.get("value", "").isdigit():
                rank = int(rk.get("value"))
        g = {"id": int(it.get("id")), "primary": name.get("value") if name is not None else "",
             "description": it.findtext("description") or "",
             "thumbnail": (it.findtext("thumbnail") or "").strip(), "rank": rank,
             "alternate": [n.get("value") for n in it.findall("name[@type='alternate']")]}
        for k in ("yearpublished", "minplayers", "maxplayers", "playingtime", "minplaytime", "maxplaytime",
                  "minage"):
            g[k] = val(it, k, int)
        for k in LINKS:
            g[k] = [l.get("value") for l in it.findall(f"link[@type='{k}']")]
        if st is not None:
            for k in ("usersrated", "owned", "trading", "wanting", "wishing", "numweights"):
                g[k] = val(st, k, int)
            for k in ("average", "bayesaverage", "averageweight"):
                g[k] = val(st, k, float)
        out.append(g)
    return out


def download(ids, token, delay, limit):
    CACHE.mkdir(parents=True, exist_ok=True)
    done = set()
    if ITEMS.exists():
        with ITEMS.open() as f:
            for line in f:
                done.update(json.loads(line)["asked"])
    todo = [i for i in ids if i not in done]
    if limit:
        todo = todo[:limit]
    n = (len(todo) + BATCH - 1) // BATCH
    print(f"{len(done)} déjà en cache, {len(todo)} à télécharger ({n} requêtes, ~{n * delay / 60:.0f} min)")
    t0 = time.time()
    for b in range(n):
        chunk = todo[b * BATCH:(b + 1) * BATCH]
        items = parse(fetch(chunk, token, delay))
        with ITEMS.open("a") as f:
            f.write(json.dumps({"asked": chunk, "items": items}, ensure_ascii=False) + "\n")
        if b % 25 == 0 or b == n - 1:
            el = time.time() - t0
            print(f"  {b + 1}/{n} lots, {el / 60:.1f} min écoulées, reste ~{el / (b + 1) * (n - b - 1) / 60:.0f} min",
                  flush=True)
        time.sleep(delay)


def build(min_ratings):
    rows = {}
    with ITEMS.open() as f:
        for line in f:
            for g in json.loads(line)["items"]:
                rows[g["id"]] = g  # le plus récent l'emporte
    df = pd.DataFrame(rows.values())
    df = df[df["usersrated"].fillna(0) >= min_ratings].sort_values("usersrated", ascending=False)
    df = df.reset_index(drop=True)
    df["num"] = df.index

    if (RAW / "details.csv").exists() and not BACKUP.exists():
        BACKUP.mkdir(parents=True)
        for f in ("details.csv", "ratings.csv"):
            if (RAW / f).exists():
                shutil.move(RAW / f, BACKUP / f)
        print(f"Ancien dump TidyTuesday 2022 déplacé dans {BACKUP.relative_to(ROOT)}/")

    det = df[["num", "id", "primary", "description", "yearpublished", "minplayers", "maxplayers", "playingtime",
              "minplaytime", "maxplaytime", "minage"]].copy()
    for k in LINKS:
        det[k] = df[k].map(lambda l: repr(list(l)) if len(l) else None)
    for k in ("owned", "trading", "wanting", "wishing"):
        det[k] = df[k]
    for c in ("yearpublished", "minplayers", "maxplayers", "playingtime", "minplaytime", "maxplaytime", "minage",
              "owned", "trading", "wanting", "wishing"):
        det[c] = det[c].astype("Int64")
    det.to_csv(RAW / "details.csv", index=False)

    rat = pd.DataFrame({"num": df["num"], "id": df["id"], "name": df["primary"],
                        "year": df["yearpublished"].astype("Int64"), "rank": df["rank"].astype("Int64"),
                        "average": df["average"], "bayes_average": df["bayesaverage"],
                        "users_rated": df["usersrated"].astype("Int64"),
                        "url": df["id"].map(lambda i: f"/boardgame/{i}"), "thumbnail": df["thumbnail"]})
    rat.to_csv(RAW / "ratings.csv", index=False)

    w = df[df["numweights"].fillna(0) > 0]
    pd.DataFrame({"id": w["id"], "weight": w["averageweight"], "numweights": w["numweights"]}).to_csv(
        RAW / "weights.csv", index=False)
    (RAW / "SOURCE.txt").write_text(f"BGG XML API2, téléchargé le {time.strftime('%Y-%m-%d')}\n")
    print(f"{len(df)} jeux (>= {min_ratings} avis) -> details.csv, ratings.csv ; poids : {len(w)} jeux")


def fetch_names(token, delay, min_ratings):
    """Noms traduits (alternate names BGG) des jeux d'au moins min_ratings avis -> data/raw/names.csv.
    Reprise : les lots déjà reçus sont dans data/raw/bgg_api/names.jsonl."""
    rat = pd.read_csv(RAW / "ratings.csv")
    ids = [int(x) for x in rat[rat["users_rated"] >= min_ratings]["id"]]
    cache = CACHE / "names.jsonl"
    done = {}
    if cache.exists():
        with cache.open() as f:
            for line in f:
                done.update({int(k): v for k, v in json.loads(line).items()})
    todo = [i for i in ids if i not in done]
    n = (len(todo) + BATCH - 1) // BATCH
    print(f"Noms traduits : {len(done)} en cache, {len(todo)} à télécharger ({n} requêtes, ~{n * delay / 60:.0f} min)")
    for b in range(n):
        chunk = todo[b * BATCH:(b + 1) * BATCH]
        got = {g["id"]: g["alternate"] for g in parse(fetch(chunk, token, delay))}
        got.update({i: [] for i in chunk if i not in got})
        with cache.open("a") as f:
            f.write(json.dumps(got, ensure_ascii=False) + "\n")
        done.update(got)
        if b % 25 == 0 or b == n - 1:
            print(f"  {b + 1}/{n} lots", flush=True)
        time.sleep(delay)
    pd.DataFrame({"id": list(done), "alternate": [repr(v) if v else None for v in done.values()]}).to_csv(
        RAW / "names.csv", index=False)
    print(f"{sum(1 for v in done.values() if v)} jeux avec au moins un nom traduit -> names.csv")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--min-ratings", type=int, default=30, help="seuil du dump (TidyTuesday 2022 : 30)")
    ap.add_argument("--delay", type=float, default=5.0, help="secondes entre deux requêtes")
    ap.add_argument("--limit", type=int, default=0, help="nombre maximal de jeux à télécharger (essai)")
    ap.add_argument("--build-only", action="store_true")
    ap.add_argument("--no-build", action="store_true", help="télécharger sans réécrire les CSV")
    ap.add_argument("--names", type=int, metavar="MIN", help="seulement les noms traduits des jeux d'au moins MIN avis")
    a = ap.parse_args()
    if a.names:
        return fetch_names(read_token(), a.delay, a.names)
    if not a.build_only:
        download(game_ids(a.min_ratings), read_token(), a.delay, a.limit)
    if not a.no_build:
        build(a.min_ratings)


if __name__ == "__main__":
    main()
