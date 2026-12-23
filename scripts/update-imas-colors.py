#!/usr/bin/env python3
"""Rebuild assets/imas-colors.js from the community im@sparql dataset.

The page never contacts im@sparql itself. Run this when new idols are announced:

    python3 -B scripts/update-imas-colors.py

Idols without a colour in the dataset are kept with "c": null. Do not fill
them in by guessing. Add a confirmed value to OVERRIDES with its source.
"""

import argparse
from datetime import date
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ENDPOINT = "https://sparql.crssnky.xyz/spql/imas/query"
PREFIXES = """
PREFIX schema: <http://schema.org/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>
PREFIX imas: <https://sparql.crssnky.xyz/imasrdf/URIs/imas-schema.ttl#>
"""
PEOPLE = """
SELECT ?s ?label ?brand ?kind ?color ?type ?division ?kana ?name WHERE {
  ?s rdf:type ?kind; rdfs:label ?label; imas:Brand ?brand .
  FILTER(?kind IN (imas:Idol, imas:Staff))
  OPTIONAL { ?s imas:Color ?color }
  OPTIONAL { ?s imas:Type ?type }
  OPTIONAL { ?s imas:Division ?division }
  OPTIONAL { ?s imas:nameKana ?kana }
  OPTIONAL { ?s schema:name ?name FILTER(lang(?name) = "en") }
}
"""
UNITS = """
SELECT ?u ?label ?color ?s WHERE {
  ?u rdf:type imas:Unit; rdfs:label ?label; schema:member ?s .
  OPTIONAL { ?u imas:Color ?color }
}
"""
# Subject id -> "RRGGBB". Record where each confirmed colour came from.
OVERRIDES: dict[str, str] = {}

# Brand id, Chinese name, Japanese name, grouping.
BRANDS = [
    ("765AS", "765PRO ALLSTARS", "765PRO ALLSTARS", None),
    ("CinderellaGirls", "灰姑娘女孩", "シンデレラガールズ", "type"),
    ("MillionLive", "百万现场", "ミリオンライブ！", "division"),
    ("SideM", "SideM", "SideM", "unit"),
    ("ShinyColors", "闪耀色彩", "シャイニーカラーズ", "unit"),
    ("Gakuen", "学园偶像大师", "学園アイドルマスター", None),
    ("va-liv", "vα-liv", "vα-liv", None),
    ("DearlyStars", "Dearly Stars", "ディアリースターズ", None),
    ("Other", "其他（961PRO 等）", "その他（961プロなど）", None),
]
GROUPS = {
    "type": [("Cu", "Cute"), ("Co", "Cool"), ("Pa", "Passion")],
    "division": [("Princess", "Princess"), ("Fairy", "Fairy"), ("Angel", "Angel")],
}
# Official unit order. Names follow the dataset labels.
UNIT_ORDER = {
    "SideM": ["Jupiter", "DRAMATICSTARS", "Beit", "High×Joker", "W", "S.E.M", "彩", "FRAME", "神速一魂",
              "CafeParade", "もふもふえん", "F-LAGS", "Legenders", "THE虎牙道", "Altessimo", "C.FIRST"],
    "ShinyColors": ["illuminationSTARS", "L'Antica", "放課後クライマックスガールズ", "ALSTROEMERIA",
                    "Straylight", "noctchill", "SHHis", "CoMETIK"],
}
# Dataset ids run words together. These are the stylised unit names.
UNIT_NAMES = {
    "DRAMATICSTARS": "DRAMATIC STARS", "CafeParade": "Café Parade", "THE虎牙道": "THE 虎牙道",
    "illuminationSTARS": "illumination STARS",
}
ALLSTARS = ["天海春香", "如月千早", "星井美希", "萩原雪歩", "高槻やよい", "菊地真", "水瀬伊織", "四条貴音",
            "秋月律子", "三浦あずさ", "双海亜美", "双海真美", "我那覇響", "音無小鳥"]


def query(text):
    url = ENDPOINT + "?" + urlencode({"query": PREFIXES + text, "output": "json"})
    request = Request(url, headers={"Accept": "application/sparql-results+json", "User-Agent": "live-simulator-colors/1.0"})
    with urlopen(request, timeout=60) as response:
        rows = json.load(response)["results"]["bindings"]
    return [{key: cell["value"] for key, cell in row.items()} for row in rows]


def tail(uri):
    return re.split(r"[/#]", uri)[-1]


def colour(value):
    return "#" + value.lower() if value and re.fullmatch(r"[0-9A-Fa-f]{6}", value) else None


def build(people_rows, unit_rows):
    people = {}
    for row in people_rows:
        entry = people.setdefault((row["brand"], row["s"]), {
            "id": tail(row["s"]), "n": row["label"], "kind": tail(row["kind"]),
            "c": None, "k": "", "r": "", "type": row.get("type"), "division": row.get("division"),
        })
        entry["c"] = entry["c"] or colour(OVERRIDES.get(entry["id"]) or row.get("color"))
        entry["k"] = entry["k"] or row.get("kana", "")
        entry["r"] = entry["r"] or row.get("name", "")
    units = {}
    for row in unit_rows:
        unit = units.setdefault(row["label"], {"c": None, "members": set()})
        unit["c"] = unit["c"] or colour(row.get("color"))
        unit["members"].add(row["s"])

    brands, problems = [], []
    for brand, zh, ja, grouping in BRANDS:
        # Staff only appear when the dataset gives them a colour of their own.
        members = {s: p for (b, s), p in people.items() if b == brand and (p["kind"] == "Idol" or p["c"])}
        if not members:
            problems.append(f"No people found for {brand}")
        if grouping == "unit":
            groups = []
            for label in UNIT_ORDER[brand]:
                unit = units.get(label, {"c": None, "members": set()})
                found = {s for s in unit["members"] if s in members}
                if not found:
                    problems.append(f"Unit {label} has no members in {brand}")
                groups.append((label, UNIT_NAMES.get(label, label), unit["c"], found))
            missing = set(members) - set().union(*(g[3] for g in groups))
            problems += [f"{members[s]['n']} ({brand}) is in no listed unit" for s in missing]
        elif grouping:
            groups = [(key, label, None, {s for s, p in members.items() if p[grouping] == key})
                      for key, label in GROUPS[grouping]]
            missing = set(members) - set().union(*(g[3] for g in groups))
            problems += [f"{members[s]['n']} ({brand}) has no {grouping}" for s in missing]
        else:
            groups = [("all", "", None, set(members))]

        def order(subject):
            person = members[subject]
            rank = ALLSTARS.index(person["n"]) if brand == "765AS" and person["n"] in ALLSTARS else len(ALLSTARS)
            return rank, person["k"] or person["n"]

        brands.append({"id": brand, "zh": zh, "ja": ja, "groups": [
            {"id": key, "n": label, **({"c": tint} if tint else {}),
             "idols": [{k: members[s][k] for k in ("id", "n", "k", "r", "c")} for s in sorted(found, key=order)]}
            for key, label, tint, found in groups
        ]})
    return brands, problems


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "assets/imas-colors.js")
    args = parser.parse_args()
    brands, problems = build(query(PEOPLE), query(UNITS))
    if problems:
        sys.exit("Refusing to write incomplete colours:\n  " + "\n  ".join(problems))
    lines = ",\n".join(json.dumps(brand, ensure_ascii=False, separators=(",", ":")) for brand in brands)
    args.output.write_text(
        "// Generated by scripts/update-imas-colors.py. Do not edit by hand.\n"
        "// Data: im@sparql (https://github.com/imas/imasparql), MIT License.\n"
        "// Copyright (c) 2017 IM@Study. Full notice: assets/imas-colors.LICENSE.txt\n"
        "// Community data, not an official colour chart.\n"
        f'window.IMAS_COLORS = {{"updated":"{date.today().isoformat()}","brands":[\n{lines}\n]}};\n', encoding="utf-8")
    for brand in brands:
        idols = [idol for group in brand["groups"] for idol in group["idols"]]
        print(f'{brand["id"]}: {sum(bool(i["c"]) for i in idols)}/{len(idols)} with colour, {len(brand["groups"])} group(s)')


if __name__ == "__main__":
    main()
