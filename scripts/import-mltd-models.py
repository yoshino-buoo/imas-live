#!/usr/bin/env python3
"""Import the everyday clothes of Theater Days characters in one go.

    python3 -B scripts/import-mltd-models.py FOLDER             everybody found there
    python3 -B scripts/import-mltd-models.py FOLDER mirai anna  or only some

FOLDER holds bundles you already have, named cb_pr001_014mir.unity3d (body) and
ch_pr001_014mir.unity3d (head). Needs numpy, Pillow and UnityPy. Give another
costume number with --costume. Colours come from assets/imas-colors.js.
"""

import argparse
import contextlib
import importlib.util
import io
import json
import re
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))


def script(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), HERE / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


# code, id used in ?avatar=, Japanese name, Chinese name
ROSTER = [line.split() for line in """
001har haruka 天海春香 天海春香
002chi chihaya 如月千早 如月千早
003mik miki 星井美希 星井美希
004yuk yukiho 萩原雪歩 萩原雪步
005yay yayoi 高槻やよい 高槻弥生
006mak makoto 菊地真 菊地真
007ior iori 水瀬伊織 水濑伊织
008tak takane 四条貴音 四条贵音
009rit ritsuko 秋月律子 秋月律子
010azu azusa 三浦あずさ 三浦梓
011ami ami 双海亜美 双海亚美
012mam mami 双海真美 双海真美
013hib hibiki 我那覇響 我那霸响
014mir mirai 春日未来 春日未来
015siz shizuka 最上静香 最上静香
016tsu tsubasa 伊吹翼 伊吹翼
017kth kotoha 田中琴葉 田中琴叶
018ele elena 島原エレナ 岛原埃琳娜
019min minako 佐竹美奈子 佐竹美奈子
020meg megumi 所恵美 所惠美
021mat matsuri 徳川まつり 德川茉莉
022ser serika 箱崎星梨花 箱崎星梨花
023aka akane 野々原茜 野野原茜
024ann anna 望月杏奈 望月杏奈
025roc roco ロコ 伴田路子
026yur yuriko 七尾百合子 七尾百合子
027say sayoko 高山紗代子 高山纱代子
028ari arisa 松田亜利沙 松田亚利沙
029umi umi 高坂海美 高坂海美
030iku iku 中谷育 中谷育
031tom tomoka 天空橋朋花 天空桥朋花
032emi emily エミリー 艾米莉
033sih shiho 北沢志保 北泽志保
034ayu ayumu 舞浜歩 舞滨步
035hin hinata 木下ひなた 木下日向
036kan kana 矢吹可奈 矢吹可奈
037nao nao 横山奈緒 横山奈绪
038chz chizuru 二階堂千鶴 二阶堂千鹤
039kon konomi 馬場このみ 马场木实
040tam tamaki 大神環 大神环
041fuk fuka 豊川風花 丰川风花
042miy miya 宮尾美也 宫尾美也
043nor noriko 福田のり子 福田法子
044miz mizuki 真壁瑞希 真壁瑞希
045kar karen 篠宮可憐 篠宫可怜
046rio rio 百瀬莉緒 百濑莉绪
047sub subaru 永吉昴 永吉昴
048rei reika 北上麗花 北上丽花
049mom momoko 周防桃子 周防桃子
050jul julia ジュリア 茱莉亚
051tmg tsumugi 白石紬 白石䌷
052kao kaori 桜守歌織 樱守歌织
101kot kotori 音無小鳥 音无小鸟
102mis misaki 青羽美咲 青羽美咲
201xxx shika 詩花 诗花
202xxx leon 玲音 玲音
""".split("\n") if line]
THEATER = range(14, 53)


def colours():
    """Image colour and type by Japanese name."""
    text = (HERE.parent / "assets/imas-colors.js").read_text(encoding="utf-8")
    found = {}
    for line in text.splitlines():
        if re.match(r'\{"id":"(765AS|MillionLive|Other)"', line):
            for group in json.JSONDecoder().raw_decode(line)[0]["groups"]:
                for idol in group["idols"]:
                    found[idol["n"]] = idol["c"], group["n"] or None
    return found


def convert(entry, body, head, about):
    code, name, japanese, chinese = entry
    log = io.StringIO()
    with tempfile.TemporaryDirectory() as folder, contextlib.redirect_stdout(log):
        script("export-mltd-model").unpack(body, head, Path(folder))
        # Kotori has always worked at 765 Production, Misaki joined with the theater.
        number = int(code[:3])
        group = "961" if number > 200 else "million" if number in THEATER or name == "misaki" else "765"
        script("import-fan-model").build(argparse.Namespace(
            source=Path(folder), id=name, body=None, hair=None, face=None, name=japanese, name_zh=chinese,
            color=about[0], group=group, type=about[1], order=number,
            blink="b_eye.eye_001", cheer="b_mouth.mouth_001", texture_size=1024), sys.exit)
    return f"{name}: {log.getvalue().splitlines()[-1]}"


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("folder", type=Path)
    parser.add_argument("ids", nargs="*")
    parser.add_argument("--costume", default="pr001")
    parser.add_argument("--head", default="", help="_v2 for the other look a few have, such as Sayoko without glasses")
    parser.add_argument("--jobs", type=int, default=4)
    args = parser.parse_args()
    if unknown := set(args.ids) - {entry[1] for entry in ROSTER}:
        parser.error("unknown: " + ", ".join(sorted(unknown)))
    about, failed = colours(), []
    with ProcessPoolExecutor(args.jobs) as pool:
        tasks = {}
        for entry in ROSTER:
            if args.ids and entry[1] not in args.ids:
                continue
            body, head = (args.folder / f"{kind}_{args.costume}_{entry[0]}{end}.unity3d" for kind, end in (("cb", ""), ("ch", args.head)))
            if body.is_file() and head.is_file():
                tasks[entry[1]] = pool.submit(convert, entry, body, head, about.get(entry[2], (None, None)))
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
