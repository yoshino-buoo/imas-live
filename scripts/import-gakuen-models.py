#!/usr/bin/env python3
"""Import Gakuen characters exported with their face, hair and body in one go.

    .venv/bin/python -B scripts/import-gakuen-models.py FOLDER              everybody found there
    .venv/bin/python -B scripts/import-gakuen-models.py FOLDER temari saki  or only some

Looks anywhere below FOLDER for exports as import-fan-model.py reads them, a *_face,
*_hair and *_body folder side by side, and knows each character by the face's
pictures. A swing.json beside them lets the hair hang. Only reads FOLDER.
"""

import argparse
import contextlib
import importlib.util
import io
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

# How a face looks while nothing happens, and in the middle of a call. Calm faces are
# each character's own. Reserved ones open their mouth less.
SMILE, SOFT, FLAT = "b_mouth.mouth_002", "b_mouth.mouth_031", "b_mouth.mouth_014"
JOY = "b_mouth.mouth_003=.85,b_brow.brow_002=.7,b_eye.eye_003=.1"
QUIET_JOY = "b_mouth.mouth_024=.9,b_brow.brow_002=.6,b_eye.eye_003=.08"

# code in file names, id used in ?avatar=, Japanese name, Chinese name, image colour, calm face, excited face
ROSTER = [
    ("hski", "saki", "花海咲季", "花海咲季", "#ea4a5b", SMILE, JOY),
    ("ttmr", "temari", "月村手毬", "月村手毬", "#4fa0ce", FLAT + "=.7", QUIET_JOY),
    ("fktn", "kotone", "藤田ことね", "藤田琴音", "#fad356", "b_mouth.mouth_016", JOY),
    ("amao", "mao", "有村麻央", "有村麻央", "#a453a6", SOFT + "=.7", JOY),
    ("kllj", "lilja", "葛城リーリヤ", "葛城莉莉娅", "#effdff", SOFT, JOY),
    ("kcna", "china", "倉本千奈", "仓本千奈", "#f8ac5e", SOFT, JOY),
    ("ssmk", "sumika", "紫雲清夏", "紫云清夏", "#a2fd47", SMILE, JOY),
    ("shro", "hiro", "篠澤広", "筱泽广", "#48c6da", FLAT, QUIET_JOY),
    ("hrnm", "rinami", "姫崎莉波", "姬崎莉波", "#f9c4d6", SMILE, JOY),
    ("hume", "ume", "花海佑芽", "花海佑芽", "#ef8472", SMILE, JOY),
    ("hmsz", "misuzu", "秦谷美鈴", "秦谷美铃", "#a0b6dc", SOFT, QUIET_JOY),
    ("jsna", "sena", "十王星南", "十王星南", "#f9c584", SMILE, JOY),
    ("atbm", "tsubame", "雨夜燕", "雨夜燕", "#a093f3", "b_brow.brow_003,b_brow.brow_014=.7," + FLAT + "=.7", QUIET_JOY),
    ("krnh", "rinha", "賀陽燐羽", "贺阳燐羽", None, FLAT, QUIET_JOY),
    ("hkne", "kanae", "氷渡香名江", "冰渡香名江", "#008969", FLAT, QUIET_JOY),
    ("nasr", "asari", "根緒亜紗里", "根绪亚纱里", None, SMILE, JOY),
]


def script(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), HERE / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def sources(folder):
    """The export that belongs to each code."""
    found = {}
    for face in sorted(folder.rglob("*_face/model.json")):
        for picture in face.parent.glob("t_chr_*_fce_col.png"):
            found.setdefault(picture.name.split("_")[2].split("-")[0], face.parent.parent)
    return found


def convert(order, entry, source):
    _, name, japanese, chinese, colour, rest, cheer = entry
    log = io.StringIO()
    with contextlib.redirect_stdout(log):
        script("import-fan-model").build(argparse.Namespace(
            source=source, id=name, body=None, hair=None, face=None, name=japanese, name_zh=chinese, color=colour,
            group="gakuen", type=None, order=order, blink="b_eye.eye_001", rest=rest, cheer=cheer, texture_size=1024), sys.exit)
    lines = log.getvalue().splitlines()
    return "\n  ".join([f"{name}: {lines[-1]}", *(line for line in lines if "hair bones" in line or "cut off" in line)])


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("folder", type=Path)
    parser.add_argument("ids", nargs="*")
    parser.add_argument("--jobs", type=int, default=4)
    args = parser.parse_args()
    if unknown := set(args.ids) - {entry[1] for entry in ROSTER}:
        parser.error("unknown: " + ", ".join(sorted(unknown)))
    found, failed, tasks = sources(args.folder), [], {}
    with ProcessPoolExecutor(args.jobs) as pool:
        for order, entry in enumerate(ROSTER, 1001):  # After everybody from Theater Days.
            if args.ids and entry[1] not in args.ids:
                continue
            if entry[0] in found:
                tasks[entry[1]] = pool.submit(convert, order, entry, found[entry[0]])
            else:
                print(f"{entry[1]}: no files")
        for name, task in tasks.items():
            try:
                print(task.result(), flush=True)
            except (Exception, SystemExit) as error:
                failed.append(name)
                print(f"{name}: FAILED {type(error).__name__}: {error}", flush=True)
    script("import-fan-model").refresh_index()
    print(f"{len(tasks) - len(failed)} imported, {len(failed)} failed")
    raise SystemExit(bool(failed))


if __name__ == "__main__":
    main()
