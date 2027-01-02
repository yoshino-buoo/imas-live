#!/usr/bin/env python3
"""Put the songs of Theater Days on the music page, under 在线资源.

    python3 scripts/import-mltd-songs.py FOLDER --key NUMBER --titles FILE              every song of FILE
    python3 scripts/import-mltd-songs.py FOLDER --key NUMBER --titles FILE hzwend iv0000 only these

FOLDER holds files of the game under their own names: song3_CODE.acb.unity3d (the sound) and
jacket_CODE.unity3d (the cover), side by side or in folders. The game keeps titles as pictures
only, so FILE names them, one song a line, with tabs between: code, title, singers with 、 between
them, tempo, reading in kana, reading in Latin letters.
--key is the number the songs of the game are locked with; it is not kept here.

Songs that are already here stay as they are. Needs numpy, Pillow, UnityPy and ffmpeg. The result
goes to assets/local-songs, which Git ignores. Keep it to yourself. Restart the server afterwards:
rooms play only what was there when it started.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
import importlib.util
from pathlib import Path

import UnityPy

import song_library as library


def exporter():
    spec = importlib.util.spec_from_file_location("export_mltd_show", Path(__file__).resolve().parent / "export-mltd-show.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("folder", type=Path)
    parser.add_argument("codes", nargs="*")
    parser.add_argument("--key", type=int, required=True)
    parser.add_argument("--titles", type=Path, required=True)
    args = parser.parse_intermixed_args()
    show = exporter()
    files = {path.name: path for path in args.folder.rglob("*.unity3d")}
    rows = [line.split("\t") for line in args.titles.read_text(encoding="utf-8").splitlines() if line.strip()]
    library.SONGS.mkdir(parents=True, exist_ok=True)

    def one(row):
        code, title, artists, tempo, kana, reading = row
        sound, jacket = files.get(f"song3_{code}.acb.unity3d"), files.get(f"jacket_{code}.unity3d")
        if not sound or args.codes and code not in args.codes:
            return None
        name = f"mltd-{code}"
        song, cover, small = library.files(name)
        if not song.is_file():
            part = song.with_suffix(".part.mp3")
            show.sound(sound, part, args.key)
            part.replace(song)
        if jacket and not (cover.is_file() and small.is_file()):
            library.pictures(name, max((item.read().image for item in UnityPy.load(str(jacket)).objects if item.type.name == "Texture2D"), key=lambda image: image.width))
        return library.entry(name, "million", title, [who for who in artists.split("、") if who], float(tempo) if "." in tempo else int(tempo), kana, reading)

    with ThreadPoolExecutor(8) as workers:
        library.keep([song for song in workers.map(one, rows) if song])


if __name__ == "__main__":
    main()
