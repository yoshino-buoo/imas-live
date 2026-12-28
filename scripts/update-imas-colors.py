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
# Subject id -> "RRGGBB". These go before the dataset's colours. Record where each came from.
OVERRIDES: dict[str, str] = {
    # The colorCode of each idol on the official site of the シンデレラガール総選挙2026,
    # https://idolmaster-official.jp/cinderellagirls/vote2026 (read on 2026-12-28), all 190. For the idols with
    # a concert light of their own it is that light's colour. Helen's says "none, gold": hers is the
    # gold her name is written in there.
    "Aihara_Yukino": "d06447", "Akanishi_Erika": "eb306d", "Asano_Fuka": "618d75", "Abe_Nana": "ef4a81",
    "Ariura_Kanna": "ec4b6e", "Anzai_Miyako": "fa9063", "Igarashi_Kyoko": "fabbcb", "Ikebukuro_Akiha": "de2f4d",
    "Ichinose_Shiki": "a50050", "Imai_Kana": "ff3de5", "Imura_Setsuna": "ed3767", "Egami_Tsubaki": "e95b64",
    "Ohta_Yuu": "f851a7", "Ohnishi_Yuriko": "c90f74", "Ohnuma_Kurumi": "ffc1bd", "Ohara_Michiru": "d8843e",
    "Ogata_Chieri": "6cc24a", "Okuyama_Saori": "e87487", "Otokura_Yuuki": "e4bec3", "Kusakabe_Wakaba": "c4d673",
    "Kudo_Shinobu": "eb3249", "Clarice": "ffda7b", "Kurihara_Nene": "0f7bf8", "Kurosaki_Chitose": "ef3340",
    "Koga_Koharu": "c2e189", "Koshimizu_Sachiko": "c1a0da", "Kobayakawa_Sae": "e56db1", "Kohinata_Miho": "db3eb1",
    "Saionji_Kotoka": "e8cdd0", "Sakakibara_Satomi": "fec520", "Sakuma_Mayu": "da1884", "Sakurai_Momoka": "ef95cf",
    "Shiina_Noriko": "f8485e", "Shimamura_Uzuki": "f67599", "Shiragiku_Hotaru": "c964cf",
    "Shirayuki_Chiyo": "efd7e5", "Suzumiya_Seika": "f994c4", "Seki_Hiromi": "ffb3ab", "Tsukimiya_Miyabi": "ffd9db",
    "Tsujino_Akari": "e10600", "Domyoji_Karin": "d22630", "Nakano_Yuka": "e277cd", "Nagatomi_Hasumi": "ea8a91",
    "Niwa_Hitomi": "a80826", "Hayasaka_Mirei": "c800a1", "Harada_Miyo": "e94047", "Hyodo_Rena": "d8076b",
    "Fukuyama_Mai": "ff68b5", "Fujimoto_Rina": "623b2a", "Futaba_Anzu": "f8a3bc", "Maekawa_Miku": "ce0037",
    "Matsubara_Saya": "f743a6", "Manaka_Misato": "d1f9e6", "Mizumoto_Yukari": "eabedb", "Mimura_Kanako": "ffb1bb",
    "Miyamoto_Frederica": "a20067", "Munakata_Atsumi": "c7579a", "Muramatsu_Sakura": "eb6174",
    "Mochida_Arisa": "fd9286", "Momoi_Azuki": "93256c", "Yao_Fueifuei": "e56f66", "Yanagi_Kiyora": "e7cbee",
    "Yanase_Miyuki": "ff5d14", "Yusa_Kozue": "f4a6d7", "Yokoyama_Chika": "fc87bf", "Aikawa_Chinatsu": "7a508f",
    "Asari_Nanami": "009cbd", "Anastasia": "b1c9e8", "Ayase_Honoka": "f5d6ff", "Araki_Hina": "a0d884",
    "Ijuin_Megumi": "521078", "Ujiie_Mutsumi": "375637", "Umeki_Otoha": "75bbae", "Ohishi_Izumi": "74d1ea",
    "Okazaki_Yasuha": "ade5f6", "Kamijo_Haruna": "5bc2e7", "Kamiya_Nao": "9678d3", "Kawashima_Mizuki": "485cc7",
    "Kanzaki_Ranko": "84329b", "Kishibe_Ayaka": "f14fee", "Kiba_Manami": "8d8696", "Kirino_Aya": "c3396c",
    "Kiryu_Tsukasa": "ab4ec6", "Kurokawa_Chiaki": "bc1212", "Kate": "cf142b", "Komuro_Chinami": "acc0e6",
    "Sagisawa_Fumika": "606eb2", "Sasaki_Chie": "0072ce", "Sajo_Yukimi": "171c8f", "Shiomi_Syuko": "dce6ed",
    "Shinohara_Rei": "bb68fe", "Shibuya_Rin": "009cde", "Shirasaka_Koume": "abcae9", "Sunazuka_Akira": "7e93a7",
    "Sena_Shiori": "52c6c3", "Takagaki_Kaede": "47d7ac", "Takahashi_Reiko": "781000", "Takafuji_Kako": "5c068c",
    "Takamine_Noa": "9fe1fd", "Tada_Riina": "0077c8", "Tachibana_Arisu": "5c88da", "Togo_Ai": "9b274a",
    "Narumiya_Yume": "2b5cd5", "Nishikawa_Honami": "5756d8", "Nitta_Minami": "71c5e8", "Ninomiya_Asuka": "5f259f",
    "Hattori_Toko": "633aa1", "Hayami_Kanade": "003087", "Hiiragi_Shino": "ad1e66", "Hisakawa_Hayate": "7eddd3",
    "Fujii_Tomo": "9b58c2", "Fujiwara_Hajime": "9595d2", "Furusawa_Yoriko": "3f3c8b", "Helen": "e5bf5e",
    "Hojo_Karen": "2ad2c9", "Matsuo_Chizuru": "99e3fc", "Matsunaga_Ryo": "211551", "Matsumoto_Sarina": "2943cb",
    "Mizuki_Seira": "86dbff", "Mizuno_Midori": "43a0ab", "Mifune_Miyu": "12bfb2", "Mochizuki_Hijiri": "b7dde1",
    "Morikubo_Nono": "9cdbd9", "Yagami_Makino": "a6a4e0", "Yamato_Aki": "28724f", "Yuuki_Haru": "71dad4",
    "Yoshioka_Saki": "1b24c2", "Layla": "7ce0d3", "Wakiyama_Tamami": "407ec9", "Wakui_Rumi": "2e347e",
    "Aino_Nagisa": "ffcb49", "Aiba_Yumi": "f0e991", "Akagi_Miria": "ffcd00", "Ichihara_Nina": "f8e08e",
    "Eve_Santaclaus": "e5e1e6", "Ueda_Suzuho": "cc8a00", "Etou_Misaki": "fe85c7", "Ebihara_Naho": "819832",
    "Oikawa_Shizuku": "ffffff", "Ohtsuki_Yui": "f6be00", "Katagiri_Sanae": "fc4c02", "Kitagawa_Mahiro": "4fd962",
    "Kita_Hinako": "fcd757", "Kitami_Yuzu": "f8f283", "Kimura_Natsuki": "53565a", "Cathy_Graham": "ffdc00",
    "Koseki_Reina": "9b26b6", "Komatsu_Ibuki": "fffb4e", "Saito_Yoko": "cbfc9f", "Saejima_Kiyomi": "f6bd30",
    "Sato_Shin": "f04e98", "Sawada_Marina": "fca538", "Zaizen_Tokiko": "7d0837", "Shuto_Aoi": "fbe983",
    "Jougasaki_Mika": "fe9d1a", "Jougasaki_Rika": "fedd00", "Sugisaka_Umi": "d83c6a", "Senzaki_Ema": "d30d85",
    "Souma_Natsumi": "fcc138", "Takamori_Aiko": "cdea80", "Tsuchiya_Ako": "ffbe60", "Totoki_Airi": "df4661",
    "Natalia": "f4633a", "Namiki_Meiko": "feea9c", "Nanjo_Hikaru": "e4002b", "Namba_Emi": "e03c31",
    "Nishijima_Kai": "f16029", "Nonomura_Sora": "fc6e2e", "Hamakawa_Ayuna": "a42678", "Hamaguchi_Ayame": "440099",
    "Hisakawa_Nagi": "f8a4bd", "Hino_Akane": "f9423a", "Himekawa_Yuki": "ed8b00", "Hoshi_Syoko": "a6093d",
    "Hori_Yuko": "eca154", "Honda_Mio": "ffb81c", "Makihara_Shiho": "f97f4b", "Matsuyama_Kumiko": "ff7b2c",
    "Matoba_Risa": "ff00a0", "Manabe_Itsuki": "58eabd", "Miyoshi_Sana": "45f05b", "Mukai_Takumi": "b0008e",
    "Murakami_Tomoe": "ab192c", "Mary_Cochran": "f196ff", "Moroboshi_Kirari": "ffd100", "Yaguchi_Miu": "ec5800",
    "Yumemi_Riamu": "e89cdc", "Yorita_Yoshino": "c4bcb7", "Ryuzaki_Kaoru": "fae053", "Wakabayashi_Tomoka": "fdff4e",
}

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
        "// Community data, not an official colour chart. The colours in the script's\n"
        "// OVERRIDES come from the official pages named there.\n"
        f'window.IMAS_COLORS = {{"updated":"{date.today().isoformat()}","brands":[\n{lines}\n]}};\n', encoding="utf-8")
    for brand in brands:
        idols = [idol for group in brand["groups"] for idol in group["idols"]]
        print(f'{brand["id"]}: {sum(bool(i["c"]) for i in idols)}/{len(idols)} with colour, {len(brand["groups"])} group(s)')


if __name__ == "__main__":
    main()
