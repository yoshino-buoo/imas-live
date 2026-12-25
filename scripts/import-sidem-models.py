#!/usr/bin/env python3
"""Import the idols of SideM LIVE ON ST@GE! in one go, see import-sidem-model.py.

    python3 -B scripts/import-sidem-models.py FOLDER [ids ...] [--costume 00]

FOLDER holds files named like ch001_00_touma_l_1p000_00.HASH.unity3d. Costumes 00, 01,
02, 700, 801 and 802 exist for everybody.
"""

import argparse
import contextlib
import importlib.util
import io
import json
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

# id used in ?avatar=, Japanese name as in imas-colors.js, Chinese name. In the game's order,
# from ch001. Three share a first name with somebody else and go by their full one.
ROSTER = [line.split() for line in """
touma 天ヶ瀬冬馬 天濑冬马
shouta 御手洗翔太 御手洗翔太
hokuto 伊集院北斗 伊集院北斗
teru 天道輝 天道辉
kaoru 桜庭薫 樱庭薰
kashiwagitsubasa 柏木翼 柏木翼
kei 都築圭 都筑圭
rei 神楽麗 神乐丽
kyoji 鷹城恭二 鹰城恭二
pierre ピエール 皮埃尔
minori 渡辺みのり 渡边实
yusuke 蒼井悠介 苍井悠介
kyosuke 蒼井享介 苍井享介
hideo 握野英雄 握野英雄
seiji 信玄誠司 信玄诚司
ryu 木村龍 木村龙
kirio 猫柳キリオ 猫柳キリオ
shoma 華村翔真 华村翔真
kuro 清澄九郎 清澄九郎
hayato 秋山隼人 秋山隼人
jun 冬美旬 冬美旬
natsuki 榊夏来 榊夏来
haruna 若里春名 若里春名
shiki 伊瀬谷四季 伊濑谷四季
suzaku 紅井朱雀 红井朱雀
genbu 黒野玄武 黑野玄武
yukihiro 神谷幸広 神谷幸广
soichiro 東雲荘一郎 东云庄一郎
asselin アスラン=BBⅡ世 阿斯兰=BBⅡ世
makio 卯月巻緒 卯月卷绪
mizushimasaki 水嶋咲 水岛咲
okamuranao 岡村直央 冈村直央
shiro 橘志狼 橘志狼
kanon 姫野かのん 姬野花音
michio 硲道夫 硲道夫
rui 舞田類 舞田类
jiro 山下次郎 山下次郎
takeru 大河タケル 大河武
michiru 円城寺道流 圆城寺道流
ren 牙崎漣 牙崎涟
ryo 秋月涼 秋月凉
daigo 兜大吾 兜大吾
kazuki 九十九一希 九十九一希
amehiko 葛之葉雨彦 葛之叶雨彦
sora 北村想楽 北村想乐
chris 古論クリス 古论克里斯
""".split("\n") if line]


def script(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), HERE / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def colours():
    """Image colour by Japanese name."""
    for line in (HERE.parent / "assets/imas-colors.js").read_text(encoding="utf-8").splitlines():
        if line.startswith('{"id":"SideM"'):
            return {idol["n"]: idol["c"] for group in json.JSONDecoder().raw_decode(line)[0]["groups"] for idol in group["idols"]}
    return {}


def convert(number, entry, bundle, colour):
    log = io.StringIO()
    with contextlib.redirect_stdout(log):
        script("import-sidem-model").convert(bundle, *entry, colour, 3000 + number, sys.exit)
    lines = log.getvalue().splitlines()
    return f"{entry[0]}: " + " | ".join(line for line in lines if re.match(r"body:|\d+ poses|Wrote", line)).split(". Open")[0]


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("folder", type=Path)
    parser.add_argument("ids", nargs="*")
    parser.add_argument("--costume", default="00")
    parser.add_argument("--jobs", type=int, default=4)
    args = parser.parse_args()
    if unknown := set(args.ids) - {entry[0] for entry in ROSTER}:
        parser.error("unknown: " + ", ".join(sorted(unknown)))
    known, failed = colours(), []
    with ProcessPoolExecutor(args.jobs) as pool:
        tasks = {}
        for number, entry in enumerate(ROSTER, 1):
            if args.ids and entry[0] not in args.ids:
                continue
            found = sorted(args.folder.glob(f"ch{number:03}_{args.costume}_*.unity3d"))
            if found:
                tasks[entry[0]] = pool.submit(convert, number, entry, found[0], known.get(entry[1]))
            else:
                print(f"{entry[0]}: no file")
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
