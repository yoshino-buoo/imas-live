#!/usr/bin/env python3
"""Import the idols of Starlight Stage in one go, see import-cgss-model.py.

    python3 -B scripts/import-cgss-models.py FOLDER [ids ...] [--costume 3639]

FOLDER holds the game's files under their own names. Everybody wears the costume of their
first SSR card unless COSTUMES says otherwise. Costumes of one's own have four digits: 1, 2
or 3 for Cute, Cool and Passion, which one it is, and two for the idol. x0xx is the first.
"""

import argparse
import contextlib
import importlib.util
import io
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

COSTUMES = {"koharu": "1654", "yoshino": "3639"}

# The game's number, id used in ?avatar=, Japanese name as in imas-colors.js, Chinese name.
# Those who share a first name with somebody else go by their full one.
ROSTER = [line.split() for line in """
101 uzuki 島村卯月 岛村卯月
102 yuka 中野有香 中野有香
103 yukari 水本ゆかり 水本紫
104 mai 福山舞 福山舞
105 shiinanoriko 椎名法子 椎名法子
106 imaikana 今井加奈 今井加奈
107 mochidaarisa 持田亜里沙 持田亚里沙
108 kanako 三村かな子 三村加奈子
109 saori 奥山沙織 奥山沙织
110 misato 間中美里 间中美里
111 miho 小日向美穂 小日向美穗
112 chieri 緒方智絵里 绪方智绘里
113 kyoko 五十嵐響子 五十嵐响子
114 miyuki 柳瀬美由紀 柳濑美由纪
115 momoka 櫻井桃華 樱井桃华
116 tsubaki 江上椿 江上椿
117 hasumi 長富蓮実 长富莲实
118 chika 横山千佳 横山千佳
119 hiromi 関裕美 关裕美
120 yuu 太田優 太田优
121 atsumi 棟方愛海 栋方爱海
122 rina 藤本里奈 藤本里奈
123 oharamichiru 大原みちる 大原满
124 kozue 遊佐こずえ 游佐梢
125 kurumi 大沼くるみ 大沼胡桃
126 ichinoseshiki 一ノ瀬志希 一之濑志希
127 miku 前川みく 前川未来
128 erika 赤西瑛梨華 赤西瑛梨华
129 saya 松原早耶 松原早耶
130 yukino 相原雪乃 相原雪乃
131 frederica 宮本フレデリカ 宫本芙蕾德莉卡
132 sae 小早川紗枝 小早川纱枝
133 kotoka 西園寺琴歌 西园寺琴歌
134 anzu 双葉杏 双叶杏
135 feifei 楊菲菲 杨菲菲
136 azuki 桃井あずき 桃井小豆
137 seika 涼宮星花 凉宫星花
138 miyabi 月宮雅 月宫雅
139 rena 兵藤レナ 兵藤蕾娜
140 hitomi 丹羽仁美 丹羽仁美
141 karin 道明寺歌鈴 道明寺歌铃
145 kiyora 柳清良 柳清良
147 setsuna 井村雪菜 井村雪菜
148 wakaba 日下部若葉 日下部若叶
149 satomi 榊原里美 榊原里美
150 sachiko 輿水幸子 舆水幸子
151 miyako 安斎都 安斋都
152 asanofuka 浅野風香 浅野风香
153 onishiyuriko 大西由里子 大西由里子
154 nana 安部菜々 安部菜菜
155 shinobu 工藤忍 工藤忍
156 nene 栗原ネネ 栗原宁宁
157 koharu 古賀小春 古贺小春
158 clarice クラリス 克拉丽丝
159 mayu 佐久間まゆ 佐久间麻由
160 sakura 村松さくら 村松樱
161 hotaru 白菊ほたる 白菊萤
162 mirei 早坂美玲 早坂美玲
163 kanna 有浦柑奈 有浦柑奈
164 yuuki 乙倉悠貴 乙仓悠贵
165 miyo 原田美世 原田美世
166 akiha 池袋晶葉 池袋晶叶
167 rin 渋谷凛 涩谷凛
168 chiaki 黒川千秋 黑川千秋
169 sarina 松本沙理奈 松本沙理奈
170 aya 桐野アヤ 桐野绫
171 reiko 高橋礼子 高桥礼子
172 chinatsu 相川千夏 相川千夏
173 kawashimamizuki 川島瑞樹 川岛瑞树
174 kamiyanao 神谷奈緒 神谷奈绪
175 kamijoharuna 上条春菜 上条春菜
176 hina 荒木比奈 荒木比奈
177 ai 東郷あい 东乡爱
178 riina 多田李衣菜 多田李衣菜
179 seira 水木聖來 水木圣来
180 chie 佐々木千枝 佐佐木千枝
181 miyu 三船美優 三船美优
182 toko 服部瞳子 服部瞳子
183 manami 木場真奈美 木场真奈美
184 hajime 藤原肇 藤原肇
185 minami 新田美波 新田美波
186 midori 水野翠 水野翠
187 yoriko 古澤頼子 古泽赖子
188 arisu 橘ありす 橘爱丽丝
189 fumika 鷺沢文香 鹭泽文香
190 makino 八神マキノ 八神牧乃
191 layla ライラ 莱拉
192 nanami 浅利七海 浅利七海
193 helen ヘレン 海伦
194 matsunagaryo 松永涼 松永凉
195 chinami 小室千奈美 小室千奈美
196 noa 高峯のあ 高峰乃亚
197 kaede 高垣楓 高垣枫
198 ranko 神崎蘭子 神崎兰子
199 ijuinmegumi 伊集院惠 伊集院惠
200 shino 柊志乃 柊志乃
201 hojokaren 北条加蓮 北条加莲
202 kate ケイト 凯特
203 shiori 瀬名詩織 濑名诗织
204 honoka 綾瀬穂乃香 绫濑穗乃香
205 yukimi 佐城雪美 佐城雪美
210 shinohararei 篠原礼 篠原礼
211 rumi 和久井留美 和久井留美
212 yoshiokasaki 吉岡沙紀 吉冈沙纪
213 otoha 梅木音葉 梅木音叶
214 koume 白坂小梅 白坂小梅
215 ayaka 岸部彩華 岸部彩华
216 mutsumi 氏家むつみ 氏家睦
217 honami 西川保奈美 西川保奈美
218 yume 成宮由愛 成宫由爱
219 tomo 藤居朋 藤居朋
220 syuko 塩見周子 盐见周子
221 tamami 脇山珠美 胁山珠美
222 yasuha 岡崎泰葉 冈崎泰叶
223 kanade 速水奏 速水奏
224 izumi 大石泉 大石泉
225 matsuochizuru 松尾千鶴 松尾千鹤
226 nono 森久保乃々 森久保乃乃
227 anastasia アナスタシア 阿纳斯塔西娅
228 aki 大和亜季 大和亚季
229 haru 結城晴 结城晴
230 asuka 二宮飛鳥 二宫飞鸟
231 tsukasa 桐生つかさ 桐生司
232 hijiri 望月聖 望月圣
233 kako 鷹富士茄子 鹰富士茄子
234 mio 本田未央 本田未央
235 aiko 高森藍子 高森蓝子
236 meiko 並木芽衣子 并木芽衣子
237 ryuzakikaoru 龍崎薫 龙崎薰
238 kimuranatsuki 木村夏樹 木村夏树
239 kumiko 松山久美子 松山久美子
240 yoko 斉藤洋子 齐藤洋子
241 marina 沢田麻理菜 泽田麻理菜
242 miu 矢口美羽 矢口美羽
243 miria 赤城みりあ 赤城米莉亚
244 nagisa 愛野渚 爱野渚
245 itsuki 真鍋いつき 真锅树
246 yui 大槻唯 大槻唯
247 yuki 姫川友紀 姬川友纪
249 yuzu 喜多見柚 喜多见柚
250 suzuho 上田鈴帆 上田铃帆
251 naho 海老原菜帆 海老原菜帆
253 shizuku 及川雫 及川雫
254 reina 小関麗奈 小关丽奈
255 etomisaki 衛藤美紗希 卫藤美纱希
256 syoko 星輝子 星辉子
257 sanae 片桐早苗 片桐早苗
258 yuko 堀裕子 堀裕子
259 kai 西島櫂 西岛櫂
260 risa 的場梨沙 的场梨沙
261 tokiko 財前時子 财前时子
262 yoshino 依田芳乃 依田芳乃
263 yumi 相葉夕美 相叶夕美
264 nonomurasora 野々村そら 野野村空
265 ayuna 浜川愛結奈 滨川爱结奈
266 wakabayashitomoka 若林智香 若林智香
267 mika 城ヶ崎美嘉 城崎美嘉
268 rika 城ヶ崎莉嘉 城崎莉嘉
269 ema 仙崎恵磨 仙崎惠磨
270 hinoakane 日野茜 日野茜
271 kirari 諸星きらり 诸星琪拉莉
272 airi 十時愛梨 十时爱梨
273 natalia ナターリア 娜塔莉亚
274 natsumi 相馬夏美 相马夏美
275 makiharashiho 槙原志保 槙原志保
280 takumi 向井拓海 向井拓海
283 nina 市原仁奈 市原仁奈
284 hinako 喜多日菜子 喜多日菜子
285 sugisakaumi 杉坂海 杉坂海
286 mahiro 北川真尋 北川真尋
287 mary メアリー・コクラン 玛丽·科克伦
288 ibuki 小松伊吹 小松伊吹
289 sana 三好紗南 三好纱南
290 cathy キャシー・グラハム 凯西·格雷厄姆
291 emi 難波笑美 难波笑美
292 ayame 浜口あやめ 滨口菖蒲
293 tomoe 村上巴 村上巴
294 ako 土屋亜子 土屋亚子
295 aoi 首藤葵 首藤葵
296 kiyomi 冴島清美 冴岛清美
297 shin 佐藤心 佐藤心
298 hikaru 南条光 南条光
300 eve イヴ・サンタクロース 伊芙·圣诞克劳斯
304 akari 辻野あかり 辻野朱里
305 akira 砂塚あきら 砂塚明
306 riamu 夢見りあむ 梦见璃亚梦
307 chitose 黒埼ちとせ 黑埼千岁
308 chiyo 白雪千夜 白雪千夜
309 nagi 久川凪 久川凪
310 hayate 久川颯 久川飒
""".split("\n") if line]


def script(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), HERE / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def colours():
    """Image colour by Japanese name."""
    for line in (HERE.parent / "assets/imas-colors.js").read_text(encoding="utf-8").splitlines():
        if line.startswith('{"id":"CinderellaGirls"'):
            return {idol["n"]: idol["c"] for group in json.JSONDecoder().raw_decode(line)[0]["groups"] for idol in group["idols"]}
    return {}


def convert(folder, entry, costume, colour):
    log, single = io.StringIO(), script("import-cgss-model")
    number, name_id, japanese, chinese = entry
    with contextlib.redirect_stdout(log):
        single.convert(argparse.Namespace(
            folder=folder, number=int(number), id=name_id, name=japanese, name_zh=chinese, color=colour, order=4000 + int(number),
            build=None, skin=0, type=single.TYPES[int(costume[0]) - 1], costume=costume, ribbon=0), sys.exit)
    lines = [line.split(". Open")[0] for line in log.getvalue().splitlines()]
    return f"{name_id} {costume}: " + " | ".join(line for line in lines if any(word in line for word in ("of face", "left out", "cut off", "Wrote")))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("folder", type=Path)
    parser.add_argument("ids", nargs="*")
    parser.add_argument("--costume", help="one costume of the idol's own, for a single id")
    parser.add_argument("--jobs", type=int, default=4)
    args = parser.parse_args()
    if unknown := set(args.ids) - {entry[1] for entry in ROSTER}:
        parser.error("unknown: " + ", ".join(sorted(unknown)))
    if args.costume and len(args.ids) != 1:
        parser.error("--costume needs exactly one id")
    known, failed = colours(), []
    with ProcessPoolExecutor(args.jobs) as pool:
        tasks = {}
        for entry in ROSTER:
            number, name = entry[:2]
            if args.ids and name not in args.ids:
                continue
            found = sorted(path.name.split("_")[4] for path in args.folder.glob(f"3d_chara_head_{number:>04}_[123]0??_hq.unity3d"))
            costume = args.costume or COSTUMES.get(name) or (found[0] if found else None)
            if costume:
                tasks[name] = pool.submit(convert, args.folder, entry, costume, known.get(entry[2]))
            else:
                print(f"{name}: no file")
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
