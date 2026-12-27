#!/usr/bin/env python3
"""Move stage shows between computers. Git ignores them, and the model pack leaves them out.

    python3 scripts/shows-pack.py pack                      writes dist/imas-shows.zip
    python3 scripts/shows-pack.py import imas-shows.zip     adds them to this copy

Importing keeps shows that are already here and replaces ones with the same id.
Restart the server afterwards: it lists the songs when it starts.
"""

import argparse
import json
import re
import shutil
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SHOWS = ROOT / "assets/local-shows"
FILE = re.compile(r"([a-z0-9-]{1,32})/[A-Za-z0-9_][A-Za-z0-9_.-]*\.(?:json|bin|webp|mp3)")


def check(name, text, files):
    """Everything a show cannot do without is there."""
    show = json.loads(text)
    if not isinstance(show, dict) or show.get("id") != name:
        raise SystemExit(f"{name}/show.json belongs to something else")
    needed = {show["file"], "dance.bin", *(f"{member}.{kind}" for member in show["cast"] for kind in ("json", "bin"))}
    if missing := needed - files:
        raise SystemExit(f"{name} is incomplete: no {sorted(missing)[0]}")
    return show["title"]


def pack(target, shows=SHOWS):
    titles, names = [], []
    for folder in sorted(path.parent for path in shows.glob("*/show.json")):
        files = {path.name for path in folder.iterdir() if path.is_file() and not path.name.startswith(".")}
        titles.append(check(folder.name, (folder / "show.json").read_text(encoding="utf-8"), files))
        names += [f"{folder.name}/{file}" for file in sorted(files)]
    if not titles:
        raise SystemExit("There are no stage shows here")
    if unknown := [name for name in names if not FILE.fullmatch(name)]:
        raise SystemExit("Unexpected file: " + unknown[0])
    target.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
        for name in names:
            archive.write(shows / name, name)
    return titles


def unpack(source, shows=SHOWS):
    with zipfile.ZipFile(source) as archive:
        names, found = [name for name in archive.namelist() if not name.endswith("/")], {}
        for name in names:
            match = FILE.fullmatch(name)
            if not match:
                raise SystemExit("Unexpected file in the pack: " + name)
            found.setdefault(match[1], set()).add(name.split("/")[1])
        if not found or any("show.json" not in files for files in found.values()):
            raise SystemExit("This is not a pack of stage shows")
        titles = [check(show, archive.read(f"{show}/show.json"), files) for show, files in found.items()]
        shows.mkdir(parents=True, exist_ok=True)
        # Everything is unpacked before anything here is replaced.
        with tempfile.TemporaryDirectory(dir=shows, prefix=".import-") as folder:
            for name in names:
                target = Path(folder) / name
                target.parent.mkdir(exist_ok=True)
                with archive.open(name) as packed, open(target, "wb") as written:
                    shutil.copyfileobj(packed, written)
            for show in found:
                shutil.rmtree(shows / show, ignore_errors=True)
                (Path(folder) / show).rename(shows / show)
    return titles


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    commands = parser.add_subparsers(dest="command", required=True)
    make = commands.add_parser("pack", help="put this copy's shows into one file")
    make.add_argument("target", type=Path, nargs="?", default=ROOT / "dist/imas-shows.zip")
    add = commands.add_parser("import", help="add the shows from such a file")
    add.add_argument("source", type=Path)
    args = parser.parse_args()
    if args.command == "pack":
        titles = pack(args.target)
        print(f"{args.target}  {args.target.stat().st_size / 1e6:.1f} MB: {', '.join(titles)}")
    else:
        if not zipfile.is_zipfile(args.source):
            raise SystemExit(f"Not a pack of stage shows: {args.source}")
        print(f"Imported {', '.join(unpack(args.source))}. Restart the server to see them.")


if __name__ == "__main__":
    main()
