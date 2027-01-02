"""What the song importers share: the pictures, the readings and the list of assets/local-songs."""

import hashlib
import json
from pathlib import Path
import unicodedata

SONGS = Path(__file__).resolve().parents[1] / "assets/local-songs"

SOUNDS = dict(zip(
    "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわゐゑをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽゔぁぃぅぇぉ",
    "a i u e o ka ki ku ke ko sa shi su se so ta chi tsu te to na ni nu ne no ha hi fu he ho ma mi mu me mo ya yu yo ra ri ru re ro wa i e o n "
    "ga gi gu ge go za ji zu ze zo da ji zu de do ba bi bu be bo pa pi pu pe po vu a i u e o".split()))


def hiragana(text):
    return "".join(chr(ord(sign) - 96) if "ァ" <= sign <= "ヶ" else sign for sign in text)


def latin(kana):
    """Hepburn without long marks, for those who have no Japanese keyboard."""
    text, out = hiragana(kana), ""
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
    """Titles in Latin letters first, by the alphabet, then Japanese ones by their reading."""
    title = "".join(sign for sign in unicodedata.normalize("NFKC", song["title"]).lower() if sign.isalnum())
    kana = "".join(sign for sign in hiragana(song["kana"]).lower() if sign.isalnum() and sign != "ー")
    return (0, title, song["id"]) if title[:1].isascii() else (1, kana, song["id"])


def files(name):
    """The sound, the cover for the song that plays, and the tiny picture for the list."""
    return tuple(SONGS / (name + end) for end in (".mp3", ".webp", "-s.webp"))


def pictures(name, picture):
    from PIL import Image
    _, cover, small = files(name)
    picture = picture.convert("RGB")
    picture.resize((256, 256), Image.LANCZOS).save(cover, quality=82, method=6)
    picture.resize((80, 80), Image.LANCZOS).save(small, quality=50, method=6)


def entry(name, series, title, artists, tempo, kana, reading=None):
    """One song of the list. Pages keep its files until what is in them changes."""
    there = [path for path in files(name) if path.is_file()]
    return {"id": name, "series": series, "title": title, "artists": artists, "bpm": tempo, "kana": kana, "latin": reading or latin(kana),
            "cover": files(name)[1].is_file(), "version": hashlib.sha256(b"".join(path.read_bytes() for path in there)).hexdigest()[:8]}


def keep(made):
    """Add songs to the list. Those of other games stay."""
    index = SONGS / "index.json"
    known = {song["id"]: song for song in json.loads(index.read_text(encoding="utf-8"))} if index.is_file() else {}
    known.update((song["id"], song) for song in made)
    index.write_text(json.dumps(sorted(known.values(), key=order), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(made)} songs, {len(known)} in the list")
