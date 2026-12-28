# THE IDOLM@STER Live Practice（偶像大师打 Call 模拟器）

在浏览器里用 Live 视频做背景，站在最前排打 Call。支持 B 站、YouTube、直播和标签页捕获，棒色收录偶像大师各企划的应援色，可以多人联机、聊天和同步视频。

> **继承关系**
>
> 本仓库是 [Ames575/MygoLivePractice](https://github.com/Ames575/MygoLivePractice)（MyGO!!!!! Live 模拟器）的偶像大师改版，从它的提交 [`d5d8f0d`](https://github.com/Ames575/MygoLivePractice/commit/d5d8f0da9f4983efaa0a977f1838a0aa1f9fea37)（2026-12-23）开始修改，并保留了此前的全部提交记录。原项目的创意和基础场景来自 [Let's Masai](https://letsmasai.omanchos.com/)。
>
> 3D 场景、打 Call 动作、地下艺、多人联机等核心功能由原项目的作者和贡献者完成，名单见[贡献者与致谢](#贡献者与致谢)。本仓库的改动见[与原项目的区别](#与原项目的区别)。
>
> 原项目没有附带开源许可证，相关权利归原作者所有。本仓库也不另外授予许可，使用或再分发原项目的代码前请先联系原作者。原作者如有异议，请提 Issue，会及时处理。

本项目是非官方同人作品，与万代南梦宫娱乐及偶像大师系列的权利方无关。「THE IDOLM@STER」等名称和角色归各自权利方所有。仓库不含游戏模型、音乐或视频。

## 与原项目的区别

| 功能 | 说明 |
| --- | --- |
| 背景视频 | 首次打开直接贴链接播放，之后打开网页会自动展开视频面板 |
| 棒色 | 企划 → 属性或组合 → 偶像，可搜索中文、日文、假名和罗马音，支持收藏、最近使用和左右手分别设色 |
| 周围观众 | 棒色可跟随自己，或按同组、同企划、全企划混色 |
| 舞台灯颜色 | 在「棒色」选单底部，默认是几组颜色轮换，也可跟随自己的棒色、按同组或同企划的应援色轮换，或自选两种颜色 |
| 底部按钮 | 一排式底栏：左手、身体和跳、右手。点一下打一次。顶部的「自动跟拍」开着时，点一下开始跟着 BPM 自动打，再点停止，里打、里跳和快挥也支持。左手按钮上方是「敲化棒」，下面的灯管显示剩余时间，亮着时再点重敲。右手按钮上方是「双手同步」，锁上后按一边的持物、挥棒、举挥，两只手一起动；键盘和手柄仍然左右分开。JUMP 两边的 4 格可以在「更多 → 圈和其他 → 自定义中间按钮」里换成任意动作，其余动作都在「更多」里。蓄力、架起、冲浪、开圈、死墙、拍照等特殊动作会停掉正在自动打的动作。「自动跟拍」开着时，后按的动作会立刻打断前面的，地下艺也一样：点另一个地下艺直接切换，再点同一个就停止。按钮上的提示在电脑上是键盘按键，接入手柄后是手柄按键，触屏不显示，键盘和手柄的按键都在「设置」里改 |
| 自动跟拍 | 打开顶部的「自动跟拍」后，需要连点的动作点一次开始、再点一次停止，并按 BPM 落在拍点上。跟着歌点几下 BPM 可以对准速度和拍点 |
| 新旧场景 | 「设置 → 相机 → 场景」可以换回细化之前的旧场景。「场景细节」只影响新场景：自动时电脑用精细，手机用轻量，轻量会去掉高光、墙面凹凸、光柱里的薄雾和各处光晕，画面平一些。屏幕颜色会淡淡地照到舞台和栏杆上，地面和旧场景一样不反光，角色只带一点色调和很淡的轮廓光，YouTube 和 B 站官方播放器读不到画面颜色，改用中性光 |
| B 站清晰度 | B 站点播默认以 720P 播放，不用登录，由浏览器直接从 B 站 CDN 加载。没有 720P 时改用 360P，直链不可用时改用 B 站官方播放器。可在「设置 → 相机」改为 360P 省流量 |
| 自动识别 BPM | 打开 BPM 旁的声波按钮后，页面会听 B 站视频和直播、BGM 或共享了声音的标签页，约 10 秒后显示识别出的 BPM 并持续校准拍点，换歌后自动跟上。声音只在浏览器里分析。B 站直播只识别速度，跟着音乐点一下 BPM 可以对准拍点；识别时会另外读取一份直播流，听十几秒、歇二十多秒，以节省流量。YouTube 和 B 站官方播放器放的视频不允许读取声音，请改用标签页捕获 |
| 联机视频 | 房主和管理员可以暂停、继续和拖动进度，全房间同步。每个人都能在左上角的「状况」里看到自己的线路、速度和缓冲，并用「刷新视频」重新加载自己这边，并回到房间当前进度 |
| 舞台深度 | 右上角随时切换，不影响视频和联机，各玩家分别选择。「近屏舞台」约 1 米深，大屏立在台口。「原舞台」保留原来的 6 米 |
| 大屏 | 按窗口自动取最大且不裁切的尺寸，隐藏界面时再放大 |
| 舞台站人 | 默认关闭。选推、「推的视角」和成员设置一并隐藏，指推固定指向屏幕 |
| 原 MyGO 演出 | 默认关闭，代码和加载接口保留 |

打 Call 动作、地下艺、UO、联机、手柄等功能与原项目相同。

### 站点开关

编辑 [assets/site-config.js](assets/site-config.js)：

- `stage`：首次打开时的舞台深度，`'near'` 或 `'deep'`。之后以玩家在右上角的选择为准。
- `performers`：舞台上是否站人，以及选推、「推的视角」和成员设置。
- `concertPack`：是否加载 `performances/` 里的精细模型和演出。这套接口也负责观众造型，在背景视频模式下同样可用。以后接入偶像大师模型时，替换资源并打开它。

下文关于《迷星叫》《焚音打》、精细模型和成员视角的说明，以及依赖它们的浏览器检查脚本，只在 `concertPack` 和 `performers` 都打开时适用。

### 界面结构

- `assets/ui.css`：视觉样式和响应式布局，最后加载。左右手颜色 `--pen-l`、`--pen-r` 来自当前棒色。
- `assets/dock.js`、`assets/dock.css`：一排式底栏。底栏默认内容在 `dock.js` 开头的 `fixed` 和 `usual` 里修改，「更多」在 `sections` 里修改。它按下 `index.html` 里 `#actionState` 的隐藏按钮，这些按钮只保存各动作的状态，不会显示。
- `assets/shortcuts.js`、`assets/shortcuts.css`：「设置 → 键盘」页，和「手柄」页并排。
- `assets/character-select.js`、`assets/character-select.css`：选人页面。
- `assets/panels.js`：所有面板共用的标题栏、关闭方式和互斥规则。新增面板时登记到其中的 `toggles` 和 `titles`。它也决定面板开在哪：宽屏时在各自按钮下方，不越过画面中央，也不压住底栏；手机上是底部抽屉。带分页的面板高度固定，其余面板的高度变化会平滑过渡。

### 导入自己的观众造型

`scripts/import-fan-model.py` 把已导出的人形模型（Unity 人形骨骼命名、T 姿势）转成自己的观众造型，用法见脚本开头。需要在虚拟环境里另装 `numpy`。每次导入会画好头像和全身立绘，并更新选人页面。

MLTD 的模型先用 `scripts/export-mltd-model.py` 拆开自己已有的 `cb_`（身体）和 `ch_`（头部）文件，再把输出文件夹交给上面的脚本导入。它需要另装 `UnityPy`。一次导入多人的默认服装用 `scripts/import-mltd-models.py 文件夹`，名单、译名和分组写在脚本里。裙摆没有物理摆动，会跟着大腿动，避免抬腿时穿出来。

学园偶像大师的模型用 `scripts/import-gakuen-models.py 文件夹` 一次导入，平时和兴奋时的表情按角色写在脚本里。这些模型的头发原本是撑开的，靠游戏里的物理垂下来；导出文件夹里有 `swing.json` 时，`scripts/fan_hair.py` 会先让头发垂好，再固定成静止姿势。材质里的阴影、光泽和高光数据存进贴图闲置的透明通道，页面据此按原版的方式打光，不增加绘制次数。

Song for Prism 的模型如果已经导出成 `rig.json`，用 `scripts/import-scsp-model.py` 导入，用法见脚本开头。原版的眼睛画在脸后面，靠遮罩透出来，导入时会改贴到眼眶表面。刘海落在脸上的影子也在导入时画进贴图，描边颜色和头发的高光环只对带这些参数的模型生效。`rig.json` 旁边有 `ring.json` 时，头发上的光环用游戏自己的贴图，按里面的中心、半径和倾角摆放。

SideM LIVE ON ST@GE! 的角色文件（`ch编号_服装_名字….unity3d`）用 `scripts/import-sidem-models.py 文件夹` 一次导入，`--costume` 选服装编号，单人用 `scripts/import-sidem-model.py`。这些脸没有形状变形，闭眼和张嘴取自文件里自带的表情动画。同样需要 `UnityPy`。

デレステ的文件（保持游戏里的文件名放在一个文件夹里）用 `scripts/import-cgss-model.py 文件夹 角色编号 id` 导入，`--build` 写角色的「身高_体重_胸围」体型编号，`--costume` 选服装，默认是人人都有的 0001。头和身体是分开的文件，脚本会接到一起，表情同样取自自带的动画。全员一起导入用 `scripts/import-cgss-models.py 文件夹`：默认穿各自第一张 SSR 的服装，例外写在脚本的 `COSTUMES` 里，也可以用 `id --costume 3639` 给一个人换装。文件夹里有 `3d_chara_body_服装编号` 时，头发、裙子、袖子和飘带会用游戏自己的布料参数在页面里摆动。还需要 `lz4`。

导入时会按每个角色的手型计算握棒姿势，存进 `model.json` 的 `grip`。以前导入的模型运行一次 `scripts/fan_grip.py` 就能补上，立绘用 `scripts/fan_figure.py` 补。

点工具栏上的人物名打开选人页面：点头像先看立绘，点「换上」才加载模型。页面按 `--group` 分段（`765` 本家、`million` 剧场、`961`、`cinderella` 346、`gakuen` 初星学园、`shiny` 283、`sidem` 315），剧场再按 `--type` 分成 Princess、Fairy、Angel，346 分成 Cute、Cool、Passion。人名统一显示日文，搜索支持中文、日文、假名和罗马字。也可以用 `?avatar=<id>` 直接打开。模型在有人穿上时才下载，最多保留最近的 4 个，其余会释放。

人物按 MLTD 的画法着色：光跟着镜头走，只有原色和一层窄阴影，再加一圈约 1 像素的描边，没有渐变和高光。デレステ的模型自带每个顶点的描边粗细（顶点色），导入时一起存下，描边按它变化，颜色取旁边的阴影色再压暗，眉毛和眼皮不描。着色器在 `assets/audience-avatars.js` 的 `materialFor` 里。

造型只用于玩家，周围观众仍是简易人物。联机时，连接同一台服务器的玩家能看到彼此的造型。头发和衣服没有物理摆动，表情只有眨眼，以及平静到兴奋的变化。

输出在 `assets/local-models/`，已被 Git 忽略。服务器会公开 `assets/` 下的所有文件，对外部署前请确认模型允许分发。

### 舞台演出

不放视频时，可以让角色在台上跳一首歌。`scripts/export-mltd-show.py` 把自己已有的 Theater Days 资源包（舞蹈、台本、歌曲、服装和头部）转成一份演出，用法见脚本开头；`scripts/export-cgss-show.py` 对 Starlight Stage 的资源包做同样的事，灯光、光束和大屏影片也按原台本来。需要 `numpy`、`Pillow`、`UnityPy` 和 `ffmpeg`。结果在 `assets/local-shows/`，Git 会忽略它，发布包也不含它；请只在本机使用。

重启服务后，「背景视频」面板里会出现「舞台演出」，点进去选歌，歌曲也在背景音乐的歌单中，房间内由房主选歌，所有人同步。演出时：

- 自动借用原舞台，结束或播放视频后恢复原来的选择。播放视频会停掉歌曲和演出。
- 舞蹈、队形、表情、口型、灯色、大屏和观众荧光棒颜色按台本走，机位仍用页面已有的视角。「棒色」里另选过观众或舞台灯颜色时，以自己选的为准。
- 台面有倒影和十字阴影，设置里的「场景细节」选轻量时省去倒影。
- 原台本靠切镜头换位的歌，可以在导出时用 `--stand` 给每人一个全程不变的位置。
- 开演前先加载，人物、舞台和音乐都就绪才开始，不倒数。

演出不在角色模型包里，单独打包，默认写入 `dist/imas-shows.zip`。在另一台电脑的仓库目录导入后重启服务：

```sh
python3 scripts/shows-pack.py pack
python3 scripts/shows-pack.py import imas-shows.zip
```

### 在另一台电脑上使用角色模型

Git 仓库不含角色模型。在已有模型的电脑上打包，默认写入 `dist/imas-models.zip`：

```sh
python3 scripts/models-pack.py pack
```

也可以按企划分开打包，例如灰姑娘单独一个 `dist/imas-models-cinderella.zip`，其他企划一个。两个包可以先后导入，互不影响：

```sh
python3 scripts/models-pack.py pack --only cinderella
python3 scripts/models-pack.py pack --without cinderella
```

把压缩包拷到另一台电脑，在仓库目录导入，刷新页面就能选。已有的其他模型会保留，编号相同的会替换。

```sh
python3 scripts/models-pack.py import imas-models.zip
```

### 更新应援色

应援色存放在 `assets/imas-colors.js`，网页运行时不联网查询。有新偶像时运行：

```sh
python3 -B scripts/update-imas-colors.py
```

数据来自社区维护的 [im@sparql](https://github.com/imas/imasparql)（MIT 许可），不是官方色表。能找到官方颜色的，以脚本里 `OVERRIDES` 记录的官方来源为准，例如 346 的 190 人取自「シンデレラガール総選挙2026」官网。两处都没有的偶像会标为「暂无应援色」。

---

# 原项目文档

右上角点「日本語」切换日语，点「中文」切回简体中文。浏览器会记住手动选择。链接带有 `?lang=ja` 或 `?lang=zh` 时优先使用指定语言，也可以组合为 `?song=tanebi&lang=ja`。切换时会保留播放进度、机位和房间连接。昵称、聊天、公告及自选曲名按原文显示。

---

## 在完整模拟器中播放《迷星叫》和《焚音打》

装好演出资源后，页面开屏默认直接进入轻量舞台（0 额外模型下载，秒开即玩）。点左上角「✨ 精细模型」可按需后台加载五位成员精细角色与舞台贴图（加载期间仍可在轻量舞台正常游玩，加载完成后也可再次点击该按钮随时切回轻量模型）；点选《迷星叫》或《焚音打》并按「加载并 5 秒倒数播放」（或房间内开始播放对应演出曲目）时，也会自动在后台按需拉取精细模型与该曲专属动作包。也可用 [《焚音打》直达链接](https://live.bangear.com/?song=tanebi) 预选第二首歌，或附带 `?hd=1` 直接自动加载精细舞台。点「普通」回到练习机位，点「演出」恢复当前进度的自动运镜。房主和已登录的游戏管理员都能控制播放进度，成员各自选择视角。浏览器阻止自动播放时，在曲目面板点「同步收听」。

演出中点「视角」或按 C，依次切换背后、观众主观、侧面、舞台侧、推的视角、全景、灯、爱音、爽世、乐奈、立希、自由视角，再回到自动运镜。点「视角」右侧箭头也能直接选择。普通模式可以使用同样的 12 个手动机位。按 H 可在完整界面、仅显示玩家名字和全部隐藏之间循环切换。

「推的视角」对准台下的自己。成员主观视角跟随台上成员的眼位，使用设置中的 FPP 防抖强度。《焚音打》在演出模式切换机位时保留台侧转身和尾奏走位。普通模式保持各自站位。歌曲进度、动作和灯光继续同步。带有 `?mode=live&view=taki` 的链接会直接用立希的视角打开演出。

两种模式都能应援和聊天。《迷星叫》约 1 分 16 秒时，灯握拳前一秒，动作区上方会短暂显示「✊ 举拳」。点一次就能跟她一起举拳、放下，房间里的其他玩家也能看到。《焚音打》约在 0:17 和 4:43 出现「🤜 对拳」。提前点一次，角色会先收拳，再和灯同步向前伸拳。左上角「配置」可调整椭圆按键、四个侧键和快捷键。

点左上角「普通 / 演出」旁的角色名，可在五位成员间轮换自己的观众造型。浏览器会记住选择，房间成员也能看到。换角色不会改变「推」或打断应援。

未开始播放、倒数、停止或曲目自然结束时，五人会在原位待机。中途暂停可以定格查看动作，拖动进度条可查看指定时刻。

两首内置曲目有各自的编舞、灯光和运镜。《焚音打》使用 7th 音频和五人编排，现场贝斯为录音。部分指法和走位根据演出推定。在单机模式导入本地 MP3 后，五人留在同一舞台，按进度和当前 BPM 做通用律动。背景视频沿用普通机位，是否显示乐队、灯光和台面由视频面板控制。自定义阵容保留原有替身。恢复默认五人、关闭视频并切回内置曲目后，恢复本页上次选择的视角。

可用 `MYGO_MAYOIUTA_DIR="$OUTPUT" node scripts/check-mayoiuta-contacts.cjs` 离线逐帧检查已导出的动作。检查覆盖琴手和指板的相对位置、鞋底高度、鼓棒握点和棒轴与鼓组的相交次数，无法排除衣物和手指等局部网格的所有重叠。

### 编辑模型和动作

[演出源文件与构建说明](performances/README.md)包含五人模型、乐器、贴图及《迷星叫》《焚音打》的动作、谱面和镜头。在仓库根目录运行 `python3 -B scripts/build-performances.py --output-dir .local-performances` 即可重建两份脚本。播放时另行提供与演出匹配的 MP3。

### 服务器安装

服务端一次安装演出包和音频，浏览器从同一站点加载，访客无需手动导入。资源会公开提供给所有访问者，请只发布获准分发的素材。导入工具会复制输入页面中的 JavaScript，只能使用可信来源。

在构建机上准备 Python 3.12、带 libmp3lame 的 FFmpeg、原生 489 预览 HTML、时间轴 JSON、WebP 字标以及含 `fflate.min.js` 与 `fflate-LICENSE` 的目录。为每次更新指定一个尚未创建的输出目录。

```sh
python3 -B scripts/import-mayoiuta.py "$SOURCE" "$LOGO" "$VENDOR" --timeline "$TIMELINE" --output-dir "$OUTPUT"
```

将生成的 `mayoiuta.local.js` 和 `迷星叫.mp3` 一起安装到代码发布目录以外的只读版本目录。给服务进程配置 `MYGO_MAYOIUTA_DIR` 指向该目录，在发布时重启。服务启动时校验两份文件，将曲目加入播放器和房间白名单。歌单随请求重新获取，资源按内容哈希缓存。升级代码保留该设置，更新素材时切换到新目录，回退时可指回上一版。

服务启动时会把支持的《迷星叫》演出包拆为脚本、WebP 贴图、共享待机动作包（`stage.idle`）和按角色分开的完整动作流。共享包保留五人待机、开场、通用 BPM 律动和《焚音打》用到的原始姿势，包括按弦、拨弦和主唱手势。调整《焚音打》适配器的原生采样时，同时核对 `server/concert_idle.py` 的帧表，分别测试直达第二曲和先播第一曲的路径。

服务端用 Pillow 生成最长边 1024 像素的移动贴图。新版服务在曲目上标记 `requireMobileStage`，手机若缺轻量清单，刷新歌单一次后保留轻量舞台和重试入口。手机缺少流式解压时使用演出包内置解码器读取移动版和全部动作流。桌面使用原尺寸贴图。支持流式解压时，开启精细模型只需共享待机包，选曲后再按需取得对应动作。静态站和旧客户端保留原有入口。

分片的单次网络请求限时 20 秒，临时故障最多尝试三次。遇到 404 会共用一次歌单刷新，已撤销的分片停止请求。持续失败后使用页面上的模型或动作按钮重试，保留房间、音频和视频。切歌时，延迟到达的扩展只登记工厂，等对应曲目被选中后在下一帧安装。

每个进程使用独立临时目录，正常退出后清理。原始分片和 gzip 各自记录 SHA-256。大小、文件标识或时间戳变化时复核，未变化的文件也会在五分钟后的下次请求时复核。缺失或损坏的文件从只读原包在后台重建，并发请求共享同一次重建。清单和所有摘要都匹配后再替换损坏文件。重建时需为第二份临时目录预留空间。原包不可用或版本不符时返回不可缓存的 503，未列入清单的文件返回不可缓存的 404。

舞台首帧就绪前、加载失败或 WebGL 上下文丢失时，背景视频会在可用区域居中、正向显示。首帧恢复后，同一播放器跟随舞台相机。

《焚音打》复用《迷星叫》的模型和舞台。在装有 Node.js 的构建机上，指定受信的演出工程目录和独立输出目录，运行 `python3 -B scripts/import-tanebi.py "$TANEBI_SOURCE" "$TANEBI_OUTPUT"`。导入器校验演奏页、谱面和 7th 音频时钟。将生成的 `tanebi.local.js` 和 `焚音打.mp3` 一起装到独立只读目录，保留原有配置，新增 `MYGO_TANEBI_DIR` 指向新目录。浏览器会取得演奏用的五轨事件和弦品数据。无需发布工程目录或核对视频。

### 本机验证

```sh
MYGO_MAYOIUTA_DIR="$OUTPUT" MYGO_TANEBI_DIR="$TANEBI_OUTPUT" python3 -B -m server.app --host 127.0.0.1 --port 18768
```

在能加载 Playwright 的环境，可设置 `SIM_URL=http://127.0.0.1:18768/` 后分别运行 `node scripts/check-stage-cache.cjs`、`node scripts/check-mobile-stage.cjs` 和 `node scripts/check-video-fallback.cjs`，检查桌面缓存、移动端贴图与视频回退。用 `python3 -m unittest tests.test_stage_recovery` 模拟临时目录被清理。测试只操作独立临时副本。

装好两首歌后，可在能加载 Playwright 的环境执行 `SIM_URL=http://127.0.0.1:18768/ node scripts/check-tanebi.cjs` 和 `node scripts/check-tanebi-rooms.cjs http://127.0.0.1:18768/`，检查单机和双客户端播放。

只装基础包时共享歌单包含《迷星叫》。未安装演出资源时，仓库默认歌单为空，单机模式仍可导入本地 MP3。若仅需静态页面，本机导入时省略 `--output-dir` 可将资源生成到项目内并写入本地 `music/playlist.js`。不要单独提交本地歌单项。

游戏直接使用原有 Three.js 场景、渲染器和音频进度。导入时为末尾镜头补足静音至 6229 帧，60 帧每秒。不透明材质输出完整不透明度，遮罩和混合材质继续使用原贴图透明度。视频接管期间保留音乐进度。

运行服务后，用本机 Playwright 和浏览器进行回归。设置 `CHECK_DIR` 指定截图目录。

```sh
node scripts/check-mayoiuta.cjs
node scripts/check-mayoiuta.cjs --chrome
SIM_URL=http://127.0.0.1:18768/ node scripts/check-audience.cjs
node scripts/check-mayoiuta-rooms.cjs http://127.0.0.1:18768/ --transfer
```

检查模型缓存可运行 `SIM_URL=http://127.0.0.1:18768/ node scripts/check-stage-cache.cjs`。脚本在独立的临时 Edge 配置中测试首次打开、两次刷新和浏览器重启，记录五人舞台首帧时间，并检查刷新和重开时所有拆分资源的网络传输量是否为零。

验证房间公告和管理员与房主共同控制播放时，请给装有两首歌的本机服务配置临时的 `MYGO_FIXED_ROOMS_FILE` 和 `MYGO_ADMIN_KEY`，并让测试进程使用相同的临时密钥。运行 `SIM_URL=http://127.0.0.1:18768/ node scripts/check-admin-media.cjs`，脚本会启动三个独立的 Edge 会话，在本机模拟视频平台响应。

## 主要功能

### 1. MyGO!!!!! 3D Live House 舞台
- **五人乐队配置**（下手→上手）：千早爱音（Gt. `#ff8899`）、长崎爽世（Ba. `#ffdd88`）、高松灯（Vo. `#77bbdd`，默认推）、椎名立希（Dr. `#7777aa` + 鼓台）、要乐奈（Gt. `#77dd77`），配以 3D 乐器、舞台音箱、雨夜蓝主题灯光、3D 下雨粒子与动态 `MyGO!!!!!` 巨幕背景。
- **视角（`C`）** 支持背后、主观、侧面、舞台侧、推的视角和全景。装好演出包后还可选择五位成员的主观视角。
- **沉浸式控制**：支持浏览器一键 **全屏（`⛶ 全屏`）** 与 **完全隐藏界面（`H`）**（隐藏底部操作栏与顶部工具栏，适合录屏或专心看演出，键盘快捷键全程可用）。

### 2. 丰富的打 Call 动作与持物系统
- **跳跃与律动**：跳跃（`Space`，支持长短按高度）、起跳蓄力 / 反弓 / 后空翻（`S`）、连续跳跃锁定（`Q`）、BPM 纵摇（`V`）。
- **双臂独立操作**：
  - **左右手挥棒**（`R` / `U`）：胸前按拍前后挥动，跟随敲击节奏变速；
  - **左右手举挥**（`F` / `J`）：长按举高前推、松手回位（保证完整回位，停止点击后停留预备位 `0.5s` 再平缓收回）；
  - **单独右手指推**（`E`）与 **指推 / 挥手切换**（`G`）；
  - **下压手臂**（`Z`）：右手完全伸直并伸出食指，从 `+30°` 下压至 `0°` 水平再抬起，单次点击下压两次，速度跟随敲击节奏。
- **全身与互动动作**：
  - **甩头**（`Y`）：长按前倾 `85°`、松手经 `-10°` 回弹后保证回正 `0°`（主观视角同步俯仰）；
  - **搭肩摇 / 勾肩**（`K`）：与左右邻座搭肩摇摆，单次点击保证完成「中间 → 最右 → 中间 → 最左 → 回中」完整周期；
  - **拍手**（`B`）：按次快速拍手；
  - **扇形挥棒**（`M`）：头顶约 `90°` 低延迟跟手扇形挥舞；
  - **架起 Lift**（`L`）、**扶 / 松栏杆**（`X`）、**切换推**（`O`）。
- **自定义应援棒颜色与右手「孔雀」（`🦚 孔雀` / `9`）**：
  - 左手与右手独立切换常规持物（`N` / `P`：仅循环切换 `空手 / 应援棒 / UO`，不会在持物切换中调出孔雀）；孔雀仅可通过专属动作按钮 **`🦚 孔雀`**（或快捷键 **`9`**）调出，右手以 **135° 手臂角高举** **12 管扇形高频爆闪孔雀棒**（再次点击或切换右手常规持物即可收起）；
  - 孔雀棒采用与 **UO 化棒同色系** 的过曝白热核心 + 金琥珀内冕 + 炽烈化棒橙双点光源全场漫射与横向炫光，开启时强光眩目会使**周围观众与玩家产生动态光学模糊效果**；可在 **「设置 → 🔥 UO」** 中自由调节 **孔雀亮度（`200 ~ 1600`，默认 `900`）**；
  - **5 秒光害退场机制**：**连续开启孔雀满 5 秒**会自动触发 `STAFF` 吹哨冲上前强制请出场，并开具可保存图片的专属 **《LIVE HOUSE RiNG 退场通知书》**（联机房间内同步退场表现）。
  - 顶部 **「棒色」** 悬浮调色盘支持 **双手同步 / 仅左手 / 仅右手** 独立定制普通应援棒颜色，内置 MyGO!!!!! 五人成员色 + 9 种常见 Live 应援色 + 任意 RGB 取色器，切换「推」不再覆盖应援棒颜色。

### 3. 拟真 UO 化棒与物理光效系统（设置 → `🔥 UO`）
- **对敲点亮前置动作**：开始转 UO（`T`）或将左右手切为化棒（`N` / `P`）时，角色会先掏出两根不发光的暗棒在胸前 X 形对敲碰撞（附带光学闪光与震动），点亮后再握持或起转；转 UO 采用按累计圈数缓漂机制，相近几圈轨迹规律一致，持续多转后自然产生有机偏移。
- **三种 UO 形态与精确亮度曲线**：
  - **电化棒**：`0` → `0.5s` 升至 `400` → 持续 `10s` 后衰减至 `300` 无限常亮；按 **`I`** 或顶部按钮可**主动熄灭**，下次重新走完整亮起曲线；
  - **化棒 · EX 橙**：`0` → 对敲 `0.2s` 爆发至白热 `600` → 持续 `20s`，之后光量匀速减弱（数值按人眼感受换算），90 秒熄灭，留一点余光；
  - **化棒 · 橙**：`0` → 对敲 `0.3s` 升至 `400` → 持续 `30s`，之后同样匀速减弱，90 秒熄灭，留一点余光。
- **敲化棒、重敲与地上废弃化棒上限 `K`**：左手按钮上方的「敲化棒」带一根灯管，长短和光晕就是剩余时间，点一下或按 **`I`** 敲亮，电化棒亮着时则熄灭。化棒亮着时再点（或烧尽后按 `T`）可将旧一对化棒以抛物线丢到地上（余光在地面继续衰减并投射地面橙色反光），同时掏出新一对暗棒对敲点亮；可在设置中调节单人/联机共享上限 **`K`（`0 ~ 120` 根，默认 `30` 根）** 或一键清理。
- **精致模型与多层光效**：区分一次性大閃光（六角握柄、尾钩环、半透明管壳与内部药液管芯）和电化棒（哑光黑电池手柄、银环与电源开关）两种 3D 外观，搭配五指环握拳模型、自定义 Fresnel 体积柔光 Shader、高斯径向辉光与 EX 镜头拉丝炫光。

### 4. 背景视频巨幕与内置 BGM
- **📺 背景视频**：
  - **B 站官方外链**：输入 BV 号或完整链接，通过 3D 透视联动直接嵌入舞台大屏；
  - **🖥️ 捕获标签页 / 窗口（`getDisplayMedia`）**：可将浏览器其他标签页的高清视频/直播（如 B 站 1080P/4K、直播间、YouTube Live）或播放器窗口实时投射到舞台大屏，内置防回声音频控制与画面铺满裁边；
  - 支持自由调节 **画面大小（`70% ~ 180%`）**、**上下位置（`-3.00m ~ +3.00m`）**，以及一键 **隐藏台上人物/乐器/音响**。
  - 「设置 → 相机」可以分别选择放视频时显示哪些舞台元素：**舞台灯和灯管**、**前排灯架和立柱**、**后排灯架**、**两侧音箱**、**舞台台面**。默认和原项目一致，不显示舞台灯和后排灯架，「恢复默认显示」只还原这五项。
- **🎵 BGM 播放器**：在「背景视频」面板底部打开，播放时工具栏会出现进度按钮。内置 MyGO!!!!! 曲目并支持本地选文件夹 / MP3 按需懒加载，加载后自动进行 5 秒倒数开播，支持进度拖拽、音量与单曲循环。

### 5. 多人联机房间、实时聊天与全房视频同步
- **低流量纯离散动作同步**：房间上限由服务端配置，玩家随人数自动分排站位。服务端批量发送密集动作并增量同步成员名单，客户端按顺序还原动作和 UO 光效。
- **实时聊天与 3D 头顶气泡**：内置右下角悬浮聊天窗（未读角标、一键应援快捷词、Enter 发送后自动失焦不抢动作按键），发言同时在 3D 人物头顶弹出 4.5 秒实时气泡。
- **全房视频同步**：支持向全房推送当前 B 站 BV 号并发起 **全房 3 秒齐播倒数**、按房间当前估算进度 **一键追上进度**，以及兼容标签页投屏模式的 **仅全房 3 秒倒数**。

### 6. 地下艺练习与联机开圈
- **动作条**：底部「搭肩摇」右侧的「地下艺」按钮展开菜单，雷蛇、龙茅、村正、罗曼斯直接点选，右侧「＋」展开其余扩展技。每次点选打一技，打完回待机；播放中选下一技会排队，双击同一技立即打断重打。「自动跟拍」开着时不排队，直接切换。
- **OAD 与抢包**：底栏「OAD」每按一次播放一段，按左、右、左、右循环，每段 2 拍。扩展菜单中的「草拟马我抢不到包」每次播放 2 拍。两者会打断正在播放的其他技，播放中再按同一按钮会排队。
- **停止**：点「停止」或拍手（键盘 `B` 或拍手按钮）会停止当前地下艺并清空队列。
- **BPM 联动**：点顶部 BPM 按钮打拍测速（至少三下，或按住左右滑动直接调速），与舞台「歌曲 BPM」双向同步，共用 55–220 范围。挥棒、举挥、指推、跳跃只做动作，不计入打拍。
- **开圈（单人 / 联机）**：点「开圈」建立圈，圈主可加 NPC，其他成员点「加入」走进圈内；加入的真人都在圈上等距站位、面向圆心，NPC 跟随圈主当前技一起打。加入别人的圈后，可在「更多 → 圈和其他」打开「跟随圈主」：圈主打什么技，自己就按圈主的时间和 BPM 同拍打；自己点技或停止时以自己为准，挥棒、拍手等普通动作仍由自己做。圈主长按退圈或离房时按加入顺序交接，非成员保持原站位与原视角不受干扰。晚进房、断线重连、圈主交接后的 NPC、播放技和时间轴都能恢复。
- **死墙（单人 / 联机）**：至少两人（含 NPC）在圈内时，圈主可点「死墙」发起或结束整轮。其他已就位的玩家可自行加入和退出死墙。圈越大，冲向核心和回圈的跑动越长。在紧凑的核心里，参与者向圈心跳撞再弹回错落的落点，邻近的人会换位。入场时逐步加速，小圈起跑和提速更猛。首撞时先聚成更紧的一团，压膝卸力后再用余速弹进跳撞范围。每跳的时机、腾空时间和高度会变化，和歌曲 BPM 无关。死墙动作驱动位移和腿部，上半身仍可打艺、转 UO 或开孔雀。NPC 跟随圈主的上半身动作，散开时举 X 优先。中途进场的 NPC 从近侧撞进去。点「停止」后每个人错开举 X，从开始抬手就面朝核心往各自的圈位后撤，大圈约 3 秒回圈，小圈按半径缩短。
- **开圈仲裁在服务端**：圈 ID、版本、成员、NPC 数量与入场计划由房间进程统一裁决，同一房间不会出现两个圈，先后到达的旧消息按版本丢弃。

---

## 键盘快捷键一览

| 类别 | 按键 | 功能 |
| :--- | :--- | :--- |
| **跳跃 / 律动** | `Space` / `W` / `↑` | 跳跃（长按跳得更高） |
| | `S` / `↓` | 起跳蓄力（长按后松手可触发反弓 / 后空翻） |
| | `Q` / `V` | 锁定连续跳跃 / 纵摇 |
| **手臂挥棒** | `R` / `U` | 左手 / 右手 胸前挥棒 |
| | `F` / `J`（或 `A` / `D` / `←` / `→`） | 左手 / 右手 举挥（长按前推、松手回位） |
| | `E` / `G` | 右手指推 / 切换指推与挥手 |
| | `M` / `Z` | 扇形挥棒 / 右手下压手臂 |
| **持物、UO 与孔雀** | `N` / `P` | 左手 / 右手 切换常规持物（空手 / 应援棒 / UO） |
| | `9` | 专属动作按钮：右手 135° 高举 / 收起 12 管化棒橙高频爆闪孔雀棒 |
| | `T` / `I` | UO 转圈（未亮先对敲） / 敲亮 UO / 敲一对新的，电化棒为熄灭 |
| **互动与姿态** | `B` / `Y` / `K` | 拍手 / 甩头 / 搭肩摇（完整周期） |
| | `L` / `X` / `O` | 架起（Lift） / 扶或松栏杆 / 切换推 |
| **视角与界面** | `C` / `H` | 切换视角 / 完全隐藏或显示界面 |

---

## 运行自托管版本（含完整多人联机）

联机房间、聊天、房间媒体与语音只有自托管后端提供；GitHub Pages 上是单人版本。

需要 **Python 3.12** 或更新版本。在仓库根目录运行：

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m unittest discover -s tests -v
.venv/bin/python -m server.app --host 127.0.0.1 --port 8080
```

打开 `http://127.0.0.1:8080/`。同一服务提供静态资源、`/healthz`、`/r/{code}` 房间短链重定向、`/rooms` 在线房间列表和 `/realtime` 同源 WebSocket。在线成员、聊天、开圈状态和动作都在该进程内按房间处理，进程重启会结束当前房间会话。

Lightsail 私有预览可以沿用回环监听。在本机另开终端，把 `USER` 和 `LIGHTSAIL_HOST` 换成 SSH 连接信息：

```sh
ssh -N -o ExitOnForwardFailure=yes \
  -L 127.0.0.1:8080:127.0.0.1:8080 USER@LIGHTSAIL_HOST
```

正式部署时，可用进程管理器运行同一命令，在已有 HTTPS 入口代理页面和 `/realtime`。代理应保留原始 `Host` 和 WebSocket Upgrade。启用多个应用进程前，需要先为它们提供共享的房间状态。

直接用 git 工作副本对外提供服务时，设置 `MYGO_IMMUTABLE_ASSETS=1`，浏览器才会长期缓存带版本号的脚本。B 站视频由每位观众的浏览器在几个文件节点之间实测后自选，卡住时自动更换，一般不需要设置。`MYGO_BILIBILI_CDN_HOST` 可以再加入一个 `bilivideo.com` 镜像。

可通过环境变量 `MYGO_MAX_ROOM_PLAYERS` 或启动参数
`--max-room-players` 设置单房间人数，默认 20 人。进程最多同时承载 256 条房间连接和
256 条语音连接。新版网页接收动作批次和成员名单变更。首次进房会收到完整名单。

### 地下艺回归脚本

```sh
node scripts/check-wotagei-pose.mjs             # 骨架与 root=feet 回归
node scripts/check-double-tap.mjs <页面地址>     # 双击切技回归
node scripts/check-circle-relay.mjs <页面地址>   # 双页联机开圈和死墙回归
node scripts/check-circle-relay.mjs <页面地址> --solo  # 单机死墙回归
```

### 房间语音与管理

进房后，麦克风和语音接收默认关闭。打开聊天可独立开启两项，也可以在「成员」中关掉某个人的声音。
麦克风需要浏览器授权，页面需通过 HTTPS 或本机地址打开。语音复用房间选中的入口地址，
通过另一条 WebSocket 传输。单房间最多同时转发 8 人的发言。语音连接均支持 Opus 时使用 Opus，
有旧语音客户端参加时使用 ADPCM。

临时房间内，第一位完成进房的玩家是房主。房主可以在「管理」中踢出成员、限制其文字聊天，或强制关麦。
解除关麦限制后，成员可自行重新开麦。房主退出后，权限移交给最早加入的在线成员。

在「联机」面板的「房间公告」里，房主和已登录的游戏管理员可以设置、编辑或移除公告。公告最多 200 字，支持换行。普通成员可以查看，进房时和公告更新时会收到提醒。多人同时编辑时会保留草稿，确认后才会替换他人刚发布的内容。公告不会打断歌曲或视频。

普通房间的公告在房主移交后保留，房间解散时清除。固定房间的公告保存在聊天数据库中，服务重启后恢复。关闭固定房间后，即使用同一房号重建也会从空公告开始。

### 固定房间

同时配置 `MYGO_ADMIN_KEY` 和 `MYGO_FIXED_ROOMS_FILE` 后，联机面板会显示「管理员」。管理员登录后可以创建或关闭固定房间。固定房间在无人在线时仍列在房间大厅。管理员入房后使用现有房主管理工具，离房后访客仍可聊天、使用语音和加入房间。固定房间只由在线管理员担任房主。

在「联机」里登录游戏管理员后进入任意房间，可以直接使用「背景视频」设置 B 站点播，或 B 站、斗鱼、企鹅体育、虎牙直播，也可以在曲目面板选歌、播放、暂停和拖动进度。房主保留全部控制权，其他在线管理员也能操作。管理员以成员身份加入时先跟随当前播放，主动操作后才会改变全房间的内容。普通成员只能跟随播放，仍可自行选择视角和收听音量。

使用仓库提供的 `systemd` 单元时，固定房间的编号与名称保存在 `/var/lib/imas-live/fixed-rooms.json`，随服务重启恢复。固定房间当前的直播源保存在与聊天记录共用的 SQLite 数据库，服务重启后会用平台房间链接重新接入。停止直播或切换为点播后，重启时会保留空的直播状态。其他媒体播放状态、在线成员和管理限制随联机进程重建。安装或更新该服务单元后，在 `/etc/imas-live/admin.env` 设置 `MYGO_ADMIN_KEY`，将文件权限设为 `0600` 并由 root 持有。用 `openssl rand -hex 32` 生成随机密钥，在联机面板输入同一密钥。服务重启后管理员需要重新登录。

其他自托管方式需要把 `MYGO_FIXED_ROOMS_FILE` 指向一个服务可写且跨版本保留的目录下的文件。管理员通过网页同源的 `/realtime` 接入，网页应使用 HTTPS。用于房间直连和回退的代理须继续指向同一个房间进程。

### 服务器面板

服务器面板通过独立端口读取当前进程中的在线房间和成员。它使用单独的管理员密码，显示负载、CPU、内存、磁盘、进程内存和连接数。Linux 提供全部指标。房间和联机连接数在登录时读取，定时轮询只更新服务器指标。仅配置游戏网站的固定房间密钥时，面板保持关闭。「直播记录」可查看固定房间设置、停止和替换直播的时间、操作人和来源。关闭过的固定房间也保留历史记录。

在 `/etc/imas-live/dashboard.env` 中配置以下项目，文件由 root 持有，权限设为 `0600`。用 `openssl rand -hex 24` 生成面板密码，然后填入配置。密码长度为 32–128 个不含空格的可打印 ASCII 字符。

```dotenv
MYGO_DASHBOARD_IP=203.0.113.10
MYGO_DASHBOARD_PORT=8444
MYGO_DASHBOARD_PASSWORD=<生成的密码>
MYGO_DASHBOARD_TLS_CERT=/path/to/ip-fullchain.pem
MYGO_DASHBOARD_TLS_KEY=/path/to/ip-privkey.pem
```

把示例地址换为访客输入的服务器 IP，并使用包含该 IP 的 HTTPS 证书。证书与私钥必须能由运行服务的用户读取。续期后可原子替换证书文件，面板会在后续 TLS 连接中加载新证书。服务按地址族监听本机网卡，可用 `MYGO_DASHBOARD_BIND` 指定内网监听地址。现有 Lightsail 安装可在 `imas-live.service` 的 systemd drop-in 中加入 `EnvironmentFile=/etc/imas-live/dashboard.env`。开放所配置的端口并重启服务后，使用 `https://服务器IP:8444/` 登录。IPv6 地址使用方括号。

本机开发或经 SSH 转发访问时，可设置 `MYGO_DASHBOARD_IP=127.0.0.1` 和面板密码，省略证书。HTTP 监听只在环回地址启用。

游戏内管理员与服务器面板可以额外共用一把密钥。在 root 持有、权限为 `0600` 的 `/etc/imas-live/shared-admin.env` 设置 `MYGO_SHARED_ADMIN_KEY`，在服务的 systemd drop-in 中加入 `EnvironmentFile=/etc/imas-live/shared-admin.env` 后重启。用 `openssl rand -hex 32` 生成共用密钥。两个入口仍各自需要原有的启用配置，并继续接受各自的原密钥或密码。

后台按页读取房间文字聊天。配置持久化房间文件时，聊天数据库默认是同目录下的 `room-chat.sqlite3`。也可以用 `MYGO_CHAT_DB` 指定其他服务可写的持久路径。固定房间重启后继续使用原历史，已关闭的房间记录会保留在数据库中。

### 房间连接与聊天

新客户端与中继协商 `chat_ack`。服务器完成保存并将消息排入广播队列后，发送方才将消息显示在自己的聊天记录中。收件方是否已读无法从回执判断。未入房、断线、禁言、限流或存储失败时保留输入。回执不明时核对记录再手动重发，旧回包不会覆盖新草稿。旧中继只返回失败消息，继续兼容其发送方式。

客户端为握手、入房应答、首份名单与媒体快照设置超时。直连传输失败时切换同源，本页五分钟内跳过故障直连。踢出、关房和明确拒绝按原原因处理。浏览器可监听 `roomconnectiontiming` 获取本次连接的各阶段耗时，单位为毫秒。使用 `node scripts/check-room-connection.cjs` 运行虚拟时钟测试，在隔离双端运行 `node scripts/check-room-chat.cjs` 验证回执与断线。

### 可选的 WebSocket 直连入口

如果同一个房间服务同时提供同源和直连 WebSocket，可以把 `index.html` 中
`<meta name="mygo-direct-wss" content="">` 的 `content` 设为直连入口的完整
`wss://` 地址。HTTPS 网页会优先尝试直连，在握手报错、超时或连接关闭时使用同源
`/realtime`。留空时使用同源入口。直连反代应校验网页的 `Origin`，按房间服务的
同源要求转发 `Host`，并与同源入口指向同一个房间进程。

更新器默认继承上一版的直连地址。需要停用直连时，给更新服务设置 `MYGO_LIVE_WSS_ROUTE=same-origin`。详见[演出预检与更新器安装说明](deploy/README.md)。

### 公开上线

需要一台 Linux 服务器（Python 3.12+、`venv`、`curl`、`systemd`，例如 Ubuntu 24.04）和一个指向它的域名。

1. 在自己的电脑上打包，文件写入 `dist/`。只包含运行需要的文件，角色模型默认不放进去，需要时加 `--with-models`。

   ```sh
   .venv/bin/python scripts/build-release.py --site-url https://live.example.com
   ```

2. 把 `imas-live-<版本>.tar.gz`、同名的 `.sha256` 和 `deploy/install-release.sh` 传到服务器，然后安装。更新时重复这两步，同一天再次发布用 `--version` 换一个版本号。

   ```sh
   sudo bash install-release.sh imas-live-<版本>.tar.gz
   ```

   新版先在备用端口试启动，失败时不影响正在运行的版本。切换后检查失败会自动恢复上一版。更新会断开正在联机的房间。

3. 安装 [Caddy](https://caddyserver.com/docs/install)，把 [deploy/Caddyfile](deploy/Caddyfile) 里的域名换成自己的后启用。麦克风和标签页捕获只在 HTTPS 下可用，证书由 Caddy 自动申请和续期。

需要管理员和固定房间时，在 `/etc/imas-live/admin.env`（root 持有，权限 `0600`）里设置 `MYGO_ADMIN_KEY`，再重启 `imas-live.service`。文字聊天保存在 `/var/lib/imas-live/room-chat.sqlite3`，备份时一并复制同目录的 `fixed-rooms.json`。

服务器只查询视频地址，视频由访客直接从 B 站加载。为避免服务器被 B 站限制，每位访客每分钟最多查询 60 次。纯静态托管也能打开页面，但没有联机、B 站 720P 直连和 B 站视频的 BPM 自动识别。

### 放在 Mac 上（未实机验证）

Apple 芯片的 Mac 可以用自带 Python 的安装包，由 `launchd` 开机启动，以系统的 `_www` 账号运行。这套脚本还没有在真正的服务器 Mac 上装过。

```sh
.venv/bin/python scripts/build-release.py --macos
sudo bash deploy/macos/install.sh dist/imas-live-<版本>-macos-arm64.tar.gz
```

服务只在本机 `127.0.0.1:18743` 监听。没有域名时可用 [Tailscale Funnel](https://tailscale.com/docs/features/tailscale-funnel) 提供 HTTPS 网址：`tailscale funnel --bg 18743`。设置写在 `/usr/local/imas-live/settings.env`，房间和聊天在 `/usr/local/imas-live/data`。卸载用 `sudo bash deploy/macos/install.sh --uninstall`。

### 从 GitHub 自动发布（可选）

下面的更新器会自动部署指定仓库的 `main`。先在 `/etc/default/imas-live` 设置 `MYGO_LIVE_REPOSITORY=owner/name`，没有设置时更新器会拒绝运行。它和上面的手动安装共用同一个目录，选其中一种即可。

在使用 `systemd` 的 Linux 服务器上安装以下服务。运行环境需要 Python 3.12+、`venv`、`curl`、`tar` 和 `flock`。在仓库根目录执行一次：

```sh
sudo useradd --system --user-group --home-dir /opt/imas-live --shell /usr/sbin/nologin imas-live
sudo install -d -m 0755 /opt/imas-live
sudo install -m 0755 deploy/update.sh /opt/imas-live/update.sh
sudo install -m 0644 deploy/systemd/imas-live.service \
  deploy/systemd/imas-live-update.service deploy/systemd/imas-live-update.timer \
  deploy/systemd/imas-live-update.path /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl start imas-live-update.service
sudo systemctl enable imas-live.service
sudo systemctl enable --now imas-live-update.timer
```

每次推送到 `main`（包括合并 PR）都会运行 GitHub Actions 中的 `Validate production release`。服务器的定时器约每 75 秒查询工作流。只有最近一次推送的工作流通过，且它的提交仍是该仓库 `main` 的最新提交时，服务器才按提交 SHA 下载源码。连续合并时会部署最新通过验证的提交。

服务器以独立账号安装依赖、运行测试，并在 `127.0.0.1:18744` 进行健康检查。切换前再次确认 `main`，然后原子切换 `current` 并重启服务。正式端口或已配置的面板检查失败时，更新器恢复上一个版本。

可在更新服务的 systemd drop-in 中设置 `MYGO_LIVE_DEFER_ACTIVE_ROOMS=1`，在准备候选前及切换前检查在线人数，有玩家时暂缓自动发布。用 `MYGO_LIVE_DASHBOARD_CHECK_URL` 配置生产 IP 后台的 HTTPS 地址，可在切换时同时检查面板和匿名访问拦截。使用 `MYGO_LIVE_DASHBOARD_CONNECT_TO` 可将该检查连接到本机监听端口，并继续校验面板证书。候选页面未填直连地址时，更新器会沿用上一版的直连地址。

启用后台面板的手动部署时，在 `imas-live.service` 和 `imas-live-update.service` 的 systemd drop-in 中设置 `MYGO_LIVE_DEPLOY_REQUEST_FILE=/var/lib/imas-live/deployment.request`，然后执行 `sudo systemctl daemon-reload` 和 `sudo systemctl enable --now imas-live-update.path`。游戏服务重启后会读取新配置。手动请求只允许部署已通过 GitHub Actions 验证的当前 `main`，并允许为这次部署重启联机。定时器仍会重试常规自动部署。

Cloudflare Tunnel 可以直接指向 `http://127.0.0.1:18743`。在服务器上可用 `curl -fsS http://127.0.0.1:18743/healthz` 检查服务，或用 `journalctl -u imas-live-update.service -n 30` 查看最近发布结果。

---

## GitHub Pages 单人演示

纯静态单人版本（含地下艺与单人开圈，不含联机 `/realtime` 后端）：

- 默认视角：`https://ames575.github.io/MygoLivePractice/`
- 全景视角：`https://ames575.github.io/MygoLivePractice/?view=wide`

---

## 本地检查

激活安装了 `requirements.txt` 的 Python 3.12 环境并使用 Node.js 22，在仓库根目录运行 `bash scripts/check-project.sh`。可用 `PYTHON` 指定解释器。该脚本和 PR 工作流无需原始演出工程或音频即可重建双曲脚本，验证语法、脚本引用、动作、连接回退和后端测试。生产验证工作流仍单独运行。

对配置了双曲的本地服务设置 `SIM_URL=http://127.0.0.1:18768/`，在可加载 Playwright 与 Edge 的环境中运行以下回归。

- `node scripts/check-language.cjs --concert` 核对右上角切换、触控布局、设置、语言记忆以及播放中的成员机位。省略 `--concert` 可只测界面。
- `node scripts/check-language-rooms.cjs` 在本机测试服务创建临时房间，核对两位玩家各自的语言、聊天与公告草稿、权限和长连接。
- `node scripts/check-stage-start.cjs` 对比十组精细舞台首帧，模拟第二曲脚本延迟和持续失败。
- `node scripts/check-mobile-stage.cjs` 核对贴图选择、分片故障、动作替换、切歌和同一房间内连续重试。
- `node scripts/check-video-fallback.cjs` 验证脚本缺失、WebGL 上下文丢失和同一播放器恢复。
- `python3 -B scripts/check-room-load.py` 在独立回环服务测 32、80、108 人混合收发。临时 SQLite 和模拟音频帧均在本机生成。输出只覆盖短时中继负载，公网延迟和设备渲染需要另测。

## 项目结构

页面保留经典脚本入口和一个渲染循环。房间中继统一持有成员和权限状态，音乐和视频分别消费同一个 `RoomMedia` 时钟。`simulator.js` 读取 `practiceMusic` 并调用舞台的 `sample` 和 `draw`。新增曲目时沿用共享时钟和舞台。

修改 `index.html` 中的中文文案时，同步更新 `assets/language-static.js` 的日语对照表。动态文案由所属模块用 `window.__I18N.register` 注册，使用 `window.__T` 读取，收到 `langchange` 时仅更新显示。用户输入不参与翻译。

```text
.
├── index.html                    # 页面结构、元数据和脚本加载顺序
├── assets/                       # 本地 Three.js r128、语音客户端、地下艺骨架与模块
│   ├── simulator.js              # 练习场景、玩家动作、镜头和主循环
│   ├── simulator.css / room-layout.css  # 舞台、操作区、房间与聊天布局
│   ├── language.js               # 语言偏好、翻译表和 langchange 事件
│   ├── language-static.js        # 首次渲染前绑定页面文案与右上角切换按钮
│   ├── fullscreen.js             # 全屏操作
│   ├── room-connection.js        # WebSocket 建连、回退、重连与首份状态校验
│   ├── room-chat.js              # 草稿、回执、聊天记录与气泡
│   ├── room-media.js             # 房间时钟、播放权限、公告与控制回包
│   ├── room-directory.js         # 房间列表、管理员会话和固定房操作
│   ├── music-player.js           # 选曲、音频播放头与联机同步
│   ├── venue.js                 # 原创场馆：消音墙、灯架、柔光束、屏幕光、地面和栏杆材质
│   ├── venue-stage.js           # 新场景的舞台：台体、桁架、音箱、摇头灯、灯管和屏幕边框
│   ├── background-video.js       # 视频源、投影与平面回退
│   ├── concert-catalog.js        # 曲目映射、资源 URL 和应援时间窗
│   ├── concert-assets.js         # 资源选择、下载、解压和重试
│   ├── gyro.js                   # 陀螺仪：按手机朝向 1:1 转动视角
│   ├── stage-show.js             # 舞台演出：跟随音乐、台本灯光、大屏和借用舞台
│   ├── stage-dancers.js          # 演出角色：骨骼、舞蹈、裙摆与头发、表情、倒影
│   ├── mayoiuta.js               # 共享舞台、按曲安装动作与切换机位
│   ├── wotagei.js                # 地下艺动作、BPM 联动与开圈客户端；加载时由平面骨架还原前后深度（liftMotion）
│   ├── wotagei.css               # 地下艺操作栏与 BPM 样式
│   ├── wotagei-public-poses.js   # 公开四技骨架（支持离线双击直接加载）
│   └── wotagei-extra-poses.js    # 扩展技骨架（支持离线双击直接加载）
├── performances/                 # 共享模型、曲目动作及构建说明
│   ├── models/                   # 五人模型、乐器与贴图
│   ├── mayoiuta/                 # 原生动作轨道、灯光与机位
│   └── tanebi/                   # 五轨谱面、演奏动作和 7th 运镜
├── music/                        # 内置 BGM 曲目与 playlist.js 清单
├── server/
│   ├── app.py                    # aiohttp HTTP 静态托管、健康检查与路由入口
│   ├── realtime.py               # WebSocket 多人房间中继（Phoenix 协议）与开圈仲裁
│   ├── room_protocol.py          # 协议收发、消息编码与动作批次
│   ├── circle_rules.py           # 开圈、动作、名单校验和时序计算
│   ├── shows.py                  # 登记本机导出的舞台演出
│   ├── mayoiuta.py               # 演出登记、歌单、音频与资源路由
│   ├── concert_assets.py         # 按内容拆分舞台、提供分片与重建
│   ├── concert_idle.py           # 保留待机和跨曲共用姿势
│   ├── stage_integrity.py        # 分片与 gzip 摘要、元数据复核
│   ├── media.py                  # 房间 BGM / B 站视频共享状态
│   ├── bilibili.py               # B 站直播短链解析
│   └── voice.py                  # 房间语音转发与房主管理
├── tests/                        # 房间动作、开圈、语音与服务端测试
├── scripts/                      # 地下艺骨架与浏览器回归脚本
├── deploy/
│   ├── update.sh                 # Lightsail 拉取、单测、预检与原子回滚脚本
│   ├── check_concerts.py         # 双曲版本、分片摘要和音频范围请求
│   └── systemd/                  # systemd 服务、更新定时器与部署请求监听
└── requirements.txt              # Python 服务端依赖
```

---

## 贡献者与致谢

感谢以下贡献者与开源项目的支持：

### 原项目贡献者名单
- **[@Ames575](https://github.com/Ames575)**：项目发起与核心开发（MyGO!!!!! 3D 舞台定制、全套打 Call 动作物理与手感设计、UO 对敲/亮度衰减/精致模型与物理光效系统、FPP 光学防抖、自定义棒色、B 站巨幕与标签页投屏、内置 BGM 播放器、多人聊天与视频同步）。
- **[@JoeyZhuoer](https://github.com/JoeyZhuoer)**（Joe）：贡献自托管 `aiohttp` 多人实时房间后端（`server/`）、异步单元测试（`tests/`）、Lightsail `systemd` 自动化灰度发布与回滚脚本（`deploy/`）及界面文案精简优化（[#1](https://github.com/Ames575/MygoLivePractice/pull/1)）。
- **[@zhanima](https://github.com/zhanima)**（大RUI）：贡献地下艺21 套动作骨架回放、BPM 打拍联动与服务端仲裁开圈系统（[#7](https://github.com/Ames575/MygoLivePractice/pull/7)）。

### 特别致谢
- 感谢 **[Let's Masai](https://letsmasai.omanchos.com/)**（[@otkrickey](https://x.com/otkrickey)）提供的 3D Live 前排打 Call 模拟器原始创意与基础场景框架。
- 应援色数据来自 **[im@sparql](https://github.com/imas/imasparql)**（MIT 许可，全文见 [imas-colors.LICENSE.txt](assets/imas-colors.LICENSE.txt)）。
- 感谢 **[Three.js](https://threejs.org/)** 与 **[aiohttp](https://docs.aiohttp.org/)** 等优秀开源项目。
