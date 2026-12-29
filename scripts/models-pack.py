#!/usr/bin/env python3
"""Move imported character models between computers. Git ignores the models.

    python3 scripts/models-pack.py pack                       writes dist/imas-models.zip
    python3 scripts/models-pack.py pack --only cinderella     writes dist/imas-models-cinderella.zip
    python3 scripts/models-pack.py pack --without cinderella  leaves a series out
    python3 scripts/models-pack.py import imas-models.zip     adds them to this copy

The people of the crowd (assets/local-models/crowd) go along, except with --only.
Importing keeps models that are already here and replaces ones with the same id.
Reload the page afterwards; the server does not need a restart.
"""

import argparse
import json
import re
import shutil
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "assets/local-models"
FILE = re.compile(r"([a-z0-9]{1,32})/[A-Za-z0-9_][A-Za-z0-9_.-]*\.(?:json|bin|png|jpg|webp)")
NEEDED = {"model.json", "geometry.bin"}
# Not a character to choose, so index.json does not list it. See assets/audience-people.js.
CROWD, CROWD_NEEDED = "crowd", {"crowd.json", "crowd.bin"}


def read_index(text):
    index = json.loads(text)
    if not isinstance(index, list) or not all(
        isinstance(entry, dict) and re.fullmatch(r"[a-z0-9]{1,32}", str(entry.get("id"))) for entry in index
    ):
        raise SystemExit("index.json does not list models")
    return index


def pack(target, models=MODELS, only=None, without=None):
    if not (models / "index.json").is_file():
        raise SystemExit("There are no imported models here")
    index = read_index((models / "index.json").read_text(encoding="utf-8"))
    series = {entry.get("group") for entry in index}
    if unknown := {only, without} - series - {None}:
        raise SystemExit(f"No models of {unknown.pop()} here")
    index = [entry for entry in index if (not only or entry.get("group") == only) and (not without or entry.get("group") != without)]
    files = []
    for entry in index:
        names = {path.name for path in (models / entry["id"]).glob("*") if path.is_file() and not path.name.startswith(".")}
        if not NEEDED <= names:
            raise SystemExit(f"{entry['id']} is incomplete")
        files += [f"{entry['id']}/{name}" for name in sorted(names)]
    if not only and (models / CROWD).is_dir():
        names = {path.name for path in (models / CROWD).glob("*") if path.is_file() and not path.name.startswith(".")}
        if not CROWD_NEEDED <= names:
            raise SystemExit("The crowd is incomplete")
        files += [f"{CROWD}/{name}" for name in sorted(names)]
    if unknown := [name for name in files if not FILE.fullmatch(name)]:
        raise SystemExit("Unexpected file: " + unknown[0])
    target.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("index.json", json.dumps(index, ensure_ascii=False, indent=1) + "\n")
        for name in files:
            archive.write(models / name, name)
    return index


def unpack(source, models=MODELS):
    with zipfile.ZipFile(source) as archive:
        names = [name for name in archive.namelist() if not name.endswith("/")]
        if "index.json" not in names:
            raise SystemExit("This is not a model pack")
        added = read_index(archive.read("index.json"))
        ids = {entry["id"] for entry in added}
        folders = ids | ({CROWD} if any(name.startswith(CROWD + "/") for name in names) else set())
        for name in names:
            match = FILE.fullmatch(name)
            if name != "index.json" and not (match and match[1] in folders):
                raise SystemExit("Unexpected file in the pack: " + name)
        for model in folders:
            if not {f"{model}/{name}" for name in (CROWD_NEEDED if model == CROWD else NEEDED)} <= set(names):
                raise SystemExit(f"{model} is incomplete")
        models.mkdir(parents=True, exist_ok=True)
        # Everything is unpacked before anything here is replaced.
        with tempfile.TemporaryDirectory(dir=models, prefix=".import-") as folder:
            for name in names:
                target = Path(folder) / name
                target.parent.mkdir(exist_ok=True)
                with archive.open(name) as packed, open(target, "wb") as written:
                    shutil.copyfileobj(packed, written)
            present = models / "index.json"
            index = read_index(present.read_text(encoding="utf-8")) if present.is_file() else []
            for model in folders:
                shutil.rmtree(models / model, ignore_errors=True)
                (Path(folder) / model).rename(models / model)
            fresh = {entry["id"]: entry for entry in added}
            merged = [fresh.pop(entry["id"], entry) for entry in index] + list(fresh.values())
            draft = Path(folder) / "index.json"
            draft.write_text(json.dumps(merged, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            draft.replace(present)
    return added


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    commands = parser.add_subparsers(dest="command", required=True)
    make = commands.add_parser("pack", help="put this copy's models into one file")
    make.add_argument("target", type=Path, nargs="?")
    some = make.add_mutually_exclusive_group()
    some.add_argument("--only", metavar="SERIES", help="just this series, as in index.json's group")
    some.add_argument("--without", metavar="SERIES", help="all but this series")
    add = commands.add_parser("import", help="add the models from such a file")
    add.add_argument("source", type=Path)
    args = parser.parse_args()
    if args.command == "pack":
        target = args.target or ROOT / f"dist/imas-models{'-' + args.only if args.only else ''}.zip"
        index = pack(target, only=args.only, without=args.without)
        print(f"{target}  {target.stat().st_size / 1e6:.1f} MB, {len(index)} models")
    else:
        if not zipfile.is_zipfile(args.source):
            raise SystemExit(f"Not a model pack: {args.source}")
        print(f"Imported {len(unpack(args.source))} models. Reload the page to choose them.")


if __name__ == "__main__":
    main()
