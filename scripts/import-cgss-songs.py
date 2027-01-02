#!/usr/bin/env python3
"""Put the songs of Starlight Stage on the music page, under 在线资源.

    python3 scripts/import-cgss-songs.py FOLDER --key NUMBER            every song
    python3 scripts/import-cgss-songs.py FOLDER --key NUMBER 1001 3084  only these

FOLDER holds files of the game under their own names: master.mdb (titles, tempi, singers),
song_NUMBER.acb (the sound) and the cover, vr_music_jacket_NUMBER.unity3d or the smaller
jacket_NUMBER.unity3d, side by side or in folders.
--key is the number the songs of the game are locked with; it is not kept here.

Each song becomes an MP3, a cover for the song that plays, and a picture of about one kilobyte
for the list. Songs that are already here stay as they are. Needs numpy, Pillow, UnityPy, lz4 and
ffmpeg. The result goes to assets/local-songs, which Git ignores. Keep it to yourself. Restart
the server afterwards: rooms play only what was there when it started.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import importlib.util
import json
import re
import sqlite3
import tempfile
from pathlib import Path

import lz4.block
from PIL import Image

HERE = Path(__file__).resolve().parent
SONGS = HERE.parent / "assets/local-songs"


def script(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), HERE / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def clean(title):
    """A title in one line, without the spaces the game puts around its marks."""
    title = re.sub(r"\s*\\n\s*(?=[（(\[])", "", title)
    title = re.sub(r"(?<=[A-Za-z,!])\\n(?=[A-Za-z])", " ", title).replace("\\n", "")
    title = re.sub(r"(?<=[^\x00-\x7f]) (?:[!?] ?)+", lambda found: found[0].translate({33: "！", 63: "？", 32: None}), title)
    title = re.sub(r" (?=[!?])", "", title)
    return re.sub(r"\s+", " ", title).strip()


CREDIT = re.compile(r"^(?:作詞|作曲|編曲|作編曲|原曲|ギター|(?:Re)?[Mm]ixed by)")
PROJECT = re.compile(r"^THE IDOLM@STER|^(?:U149|コラボ) Version$")


def singers(text):
    """Who sings, or else who mixed it."""
    lines = [line.strip() for line in (text or "").replace("\\n", "\n").split("\n")]
    last = next((i for i, line in enumerate(lines) if CREDIT.match(line)), len(lines))
    names = [name for line in lines[:last] for name in re.findall(r"([^、，（）]+)（CV[：:][^）]*）", line)]
    if not names:
        names = [line for line in lines[:last] if line and not PROJECT.match(line)]
    return [name.strip() for name in names] or [by.replace("\n", "") for by in re.findall(r"^(?:Rem|M)ixed by .+(?:\n.+)*", "\n".join(lines), re.M)][:1]


SOUNDS = dict(zip(
    "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわゐゑをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽゔぁぃぅぇぉ",
    "a i u e o ka ki ku ke ko sa shi su se so ta chi tsu te to na ni nu ne no ha hi fu he ho ma mi mu me mo ya yu yo ra ri ru re ro wa i e o n "
    "ga gi gu ge go za ji zu ze zo da ji zu de do ba bi bu be bo pa pi pu pe po vu a i u e o".split()))


def latin(kana):
    """Hepburn without long marks, for those who have no Japanese keyboard."""
    text = "".join(chr(ord(sign) - 96) if "ァ" <= sign <= "ヴ" else sign for sign in kana)
    out = ""
    for i, sign in enumerate(text):
        if sign in "ゃゅょ" and out.endswith(("i", "u", "e")):
            out = out[:-1] + ("" if out.endswith(("shi", "chi", "ji")) else "y") + {"ゃ": "a", "ゅ": "u", "ょ": "o"}[sign]
        elif sign in "ぁぃぅぇぉ" and i and text[i - 1] in "ふゔてでしちじうつ":
            out = out[:-1] + ("w" if text[i - 1] == "う" else "") + SOUNDS[sign]
        elif sign == "っ":
            out += SOUNDS.get(text[i + 1:i + 2], "")[:1].replace("c", "t")
        elif sign.isalnum() and sign != "ー":
            out += SOUNDS.get(sign, sign)
    return out


def order(song):
    text = "".join(chr(ord(sign) - 96) if "ァ" <= sign <= "ヶ" else sign for sign in song["kana"])
    return re.sub(r"[^ぁ-ゖa-z0-9]", "", text.lower()), song["id"]


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("folder", type=Path)
    parser.add_argument("numbers", type=int, nargs="*")
    parser.add_argument("--key", type=int, required=True)
    args = parser.parse_intermixed_args()
    show, idol = script("export-mltd-show"), script("import-cgss-model")
    files = {path.name: path for path in args.folder.rglob("*") if path.suffix in (".acb", ".unity3d", ".mdb")}

    packed = files["master.mdb"].read_bytes()
    with tempfile.NamedTemporaryFile(suffix=".sqlite") as plain:
        plain.write(packed if packed.startswith(b"SQLite") else lz4.block.decompress(packed[16:], uncompressed_size=int.from_bytes(packed[4:8], "little")))
        plain.flush()
        table = sqlite3.connect(plain.name)
        # Copies for the first of April have no real tempo.
        # The second table has the full titles of versions that are otherwise named like the song itself.
        rows = table.execute("select m.id, coalesce(c.name, m.name), m.name_kana, m.bpm, i.discription from music_data m "
                             "left join music_info i on i.id = m.id left join music_name_change c on c.music_id = m.id "
                             "where m.bpm between 40 and 400").fetchall()
        jackets = dict(table.execute("select music_data_id, jacket_id from live_data order by id desc"))
        table.close()

    SONGS.mkdir(parents=True, exist_ok=True)

    def one(row):
        number, title, kana, tempo, about = row
        sound = files.get(f"song_{number:04d}.acb")
        if not sound or args.numbers and number not in args.numbers:
            return None
        name = f"cgss-{number}"
        song, cover, small = (SONGS / (name + end) for end in (".mp3", ".webp", "-s.webp"))
        if not song.is_file():
            part = song.with_suffix(".part.mp3")
            show.unlock(sound.read_bytes(), part, args.key)
            part.replace(song)
        jacket = next((files[file] for kind in ("vr_music_jacket", "jacket") if (file := f"{kind}_{jackets.get(number, 0):04d}.unity3d") in files), None)
        if jacket and not (cover.is_file() and small.is_file()):
            pictures = [item.read().image for item in idol.load(jacket) if item.type.name == "Texture2D"]
            picture = max(pictures, key=lambda image: image.width).convert("RGB")
            picture.resize((256, 256), Image.LANCZOS).save(cover, quality=82, method=6)
            picture.resize((80, 80), Image.LANCZOS).save(small, quality=50, method=6)
        seen = hashlib.sha256(b"".join(path.read_bytes() for path in (song, cover, small) if path.is_file())).hexdigest()[:8]
        return {"id": name, "title": clean(title), "artists": singers(about), "bpm": tempo,
                "kana": kana, "latin": latin(kana), "cover": cover.is_file(), "version": seen}

    with ThreadPoolExecutor(8) as workers:
        made = [song for song in workers.map(one, rows) if song]
    index = SONGS / "index.json"
    known = {song["id"]: song for song in json.loads(index.read_text(encoding="utf-8"))} if index.is_file() else {}
    known.update((song["id"], song) for song in made)
    index.write_text(json.dumps(sorted(known.values(), key=order), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(made)} songs, {len(known)} in the list")


if __name__ == "__main__":
    main()
