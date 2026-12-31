(function(){
  const $ = id => document.getElementById(id);
  const T = s => (window.__T ? window.__T(s) : s);
  window.__I18N?.register?.({
    "正在打开视频": "動画を開いています",
    "当前视频：": "再生中の動画：",
    "线路": "サーバー",
    "网络较慢，正在换线路；也可以在设置里改用 360P": "通信が遅いため別のサーバーを試しています。設定で 360P も選べます",
    "暂时无法直接播放，正在重试": "直接再生できません。再試行しています",
    "可在左上角「状况」里改用 B 站播放器": "左上の「状態」から bilibili のプレーヤーに切り替えられます",
    "用 B 站播放器": "bilibili のプレーヤーで再生",
    "开启声音": "音声をオン",
    "请点直播画面上的「点击取消静音」": "ライブ映像の「点击取消静音」（ミュート解除）を押してください",
    "浏览器拦住了声音，点一下屏幕即可恢复": "ブラウザが音声を止めました。画面を一度タップすると戻ります",
    "刷新并回到当前进度": "再読み込み（進行位置を維持）",
    "暂停（全房间）": "一時停止（ルーム全体）",
    "时间格式不正确，示例：1:23:45": "時間の形式が正しくありません（例：1:23:45）",
    "继续播放（全房间）": "再生（ルーム全体）",
    "正在缓冲，完成后自动开始": "読み込み中です。準備ができると自動で始まります",
    "正在解析直播…": "配信を確認中…",
    "重播": "もう一度再生",
    "房间播放": "ルームで再生",
    "启用本机声音": "この端末で音声をオンにする",
    "重新连接直播": "配信に再接続",
    "重新连接": "再接続",
    "重新加载": "再読み込み",
    "在斗鱼打开": "DouYu で開く",
    "在斗鱼打开直播": "DouYu で配信を開く",
    "在企鹅体育打开": "企鵝体育で開く",
    "在企鹅体育打开直播": "企鵝体育で配信を開く",
    "企鹅体育 ↗": "企鵝体育 ↗",
    "在虎牙打开": "Huya で開く",
    "在虎牙打开直播": "Huya で配信を開く",
    "虎牙 ↗": "Huya ↗",
    "在 YouTube 打开": "YouTube で開く",
    "YouTube ↗": "YouTube ↗",
    "直播间暂未开播": "配信はまだ始まっていません",
    "该 YouTube 视频限制站外嵌入，请在 YouTube 打开": "この YouTube 動画は外部サイトでの埋め込み再生が制限されています。YouTube で開いてください",
    "该 YouTube 视频限制站外嵌入，请点击「在 YouTube 打开」": "この YouTube 動画は埋め込み再生が制限されています。「YouTube で開く」を押してください",
    "已将 YouTube 视频加载到舞台背景板，点击画面播放即可！": "YouTube の動画を背景スクリーンに読み込みました！再生ボタンを押してください",
    "时长不可用": "長さ不明",
    "斗鱼直播": "DouYu の配信",
    "企鹅体育直播": "企鵝体育の配信",
    "虎牙直播": "Huya の配信",
    "YouTube 直播": "YouTube の配信",
    "YouTube 视频": "YouTube の動画",
    "B 站直播": "bilibili の配信",
    "B 站视频": "bilibili の動画",
    "请输入 B 站视频、直播或斗鱼直播链接": "bilibili の動画・配信または DouYu の配信 URL を入力してください",
    "请输入 B 站、YouTube 视频/直播或斗鱼直播链接": "bilibili・YouTube の動画・配信または DouYu の配信 URL を入力してください",
    "B 站、YouTube、企鹅体育、虎牙或斗鱼链接": "bilibili・YouTube・企鵝体育・Huya・DouYu の URL",
    "请输入 B 站、YouTube、企鹅体育、虎牙或斗鱼链接": "bilibili・YouTube・企鵝体育・Huya・DouYu の URL を入力してください",
    "当前联机服务器还不支持斗鱼直播": "接続中のサーバーは DouYu の配信に対応していません",
    "当前联机服务器还不支持企鹅体育直播": "接続中のサーバーは企鵝体育の配信に対応していません",
    "当前联机服务器还不支持虎牙直播": "接続中のサーバーは Huya の配信に対応していません",
    "当前联机服务器还不支持 YouTube": "接続中のサーバーは YouTube に対応していません",
    "未找到斗鱼房间，请试试带房间号的链接": "DouYu の配信が見つかりません。ルーム番号を含む URL をお試しください",
    "未找到企鹅体育房间，请试试带房间号的链接": "企鵝体育の配信が見つかりません。ルーム番号を含む URL をお試しください"
  });
  const vidBtn = $("vidBtn"), panel = $("vidPanel"),
        inp = $("biliIn"), hideChk = $("hideBand"),
        sizeEl = $("biliSize"), sizeV = $("biliSizeV"), yEl = $("biliY"), yV = $("biliYV"),
        loadBtn = $("biliLoad"), capBtn = $("capBtn"), capAudioChk = $("capAudio"), capCoverChk = $("capCover"),
        capVolRow = $("capVolRow"), capVolEl = $("capVol"), capVolV = $("capVolV"),
        syncTimeIn = $("syncTimeIn"), timeRow = $("biliTimeRow"), loadRow = $("biliLoadRow"),
        seekRow = $("roomVideoSeekRow"), seekBar = $("roomVideoSeek"), pauseBtn = $("roomVideoPause"), reloadBtn = $("videoReload"),
        seekTime = $("roomVideoSeekTime"), seekEnd = $("roomVideoSeekEnd"),
        syncCatchRow = $("syncCatchRow"),
        syncCatchBtn = $("syncCatchBtn"), captureControls = $("biliCaptureControls"),
        external = $("biliExternal"), douyuWatch = $("douyuWatch"), vidTip = $("vidTip"), liveStatus = $("biliLiveStatus"),
        actRow = $("biliActRow"), closeBtn = $("biliClose"),
        stageEl = $("biliStage"), camEl = $("biliCam"), scrEl = $("biliScreen");

  const STORE_KEY = "masai.bili.v1";
  let active = false;
  let mode = ""; // "bili" | "capture"
  const room = window.RoomMedia;
  const liveOrigin = "https://www.bilibili.com";
  const douyuOrigin = "https://www.douyu.com";
  const douyuHosts = new Set(["www.douyu.com", "m.douyu.com", "douyu.com"]);
  const qieOrigin = "https://www.qie.tv";
  const qieHosts = new Set(["www.qie.tv", "m.qie.tv", "qie.tv", "live.qq.com", "m.live.qq.com", "www.live.qq.com"]);
  const huyaOrigin = "https://www.huya.com";
  const huyaHosts = new Set(["www.huya.com", "m.huya.com", "huya.com", "liveshare.huya.com"]);
  const youtubeEmbedOrigin = "https://www.youtube.com";
  const youtubeMessageOrigins = new Set(["https://www.youtube.com", "https://www.youtube-nocookie.com"]);
  const youtubeHosts = new Set([
    "www.youtube.com", "youtube.com", "m.youtube.com", "music.youtube.com",
    "youtu.be", "www.youtube-nocookie.com", "youtube-nocookie.com"
  ]);
  const youtubeVideoId = value => /^[A-Za-z0-9_-]{11}$/.test(value || "") ? value : null;
  // Without sound, though somebody pressing something could change that.
  const lacksSound = () => liveNotice === "muted" || liveNotice === "blocked" || !!nativeStage?.silenced;
  const youtubeIdOf = media => media?.provider === "youtube" ? (media.type === "live" ? media.room_id : media.id) : "";
  const liveRoomId = value => /^[1-9]\d{0,11}$/.test(value || "");
  // Bilibili redirects these Singapore Major rooms to two aliases of the same page.
  const eventLiveRooms = {"34":"21622808", "35":"21622811"};
  let liveLookup = null;
  let currentMedia = null;
  let currentFrame = null;
  let openingPlayer = false;
  let liveNotice = "";
  let roomVideoKey; // undefined before the first snapshot, null when the screen is off
  let roomVideoTimer = 0;
  let seekSource = "";
  let seekDuration = 0;
  let seekLookup = null;
  let seekFrom = null;
  let seekGoal = 0, seekGoalAt = 0, seekShown = 0, seekUnedited = "";
  let seekSubmitTimer = 0;
  let wasInRoom = false;
  let soloDraft = "";
  let soloVideo = null;
  let capStream = null;
  let capVid = null;
  let nativeStage = null;
  let nativePending = null;
  let nativePendingTimer = 0;
  let nativeLastAutoSyncAt = -Infinity;
  let blocked = null;    // {key, tries, again, timer} while a video cannot be played directly
  let sitePlayerFor = ""; // the video someone chose to watch in Bilibili's own player
  let preparingNativeRooms = 0;
  const preparedRooms = new Map();
  const nativeSources = new Map();
  const routes = window.VideoRoutes;
  let soloRequest = 0;
  const QUALITY_KEY = "imas.video.v1";
  const qualityEl = $("biliQuality"), qualityInfo = $("biliQualityInfo");
  try { if (localStorage.getItem(QUALITY_KEY) === "360") qualityEl.value = "360"; } catch {}
  let ejectVideoMuted = false;
  let ejectedFallbackFrame = null;
  let liveVolume = 100;
  // When the page last asked a room's Bilibili live for sound, and how often it was refused.
  let liveSoundAt = -Infinity, liveSoundRefused = 0;
  let youtubeReady = false;
  let youtubeIsLive = false;
  let youtubeTitle = "";
  let youtubeDuration = 0;
  let youtubeTime = 0;
  let youtubeListenTimer = 0;
  let youtubeAutoSeekAt = -Infinity;
  let youtubePlayRetryAt = -Infinity;
  const youtubePromotedLiveIds = new Set();

  function resetYoutubeState() {
    clearInterval(youtubeListenTimer);
    youtubeListenTimer = 0;
    youtubeReady = false;
    youtubeIsLive = false;
    youtubeTitle = "";
    youtubeDuration = 0;
    youtubeTime = 0;
    youtubeAutoSeekAt = -Infinity;
    youtubePlayRetryAt = -Infinity;
  }

  function sendYoutubeCommand(frame, func, args = []) {
    frame?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), youtubeEmbedOrigin);
  }

  function startYoutubeListening(frame) {
    clearInterval(youtubeListenTimer);
    const ping = () => {
      if (currentFrame !== frame || youtubeReady) {
        clearInterval(youtubeListenTimer);
        youtubeListenTimer = 0;
        return;
      }
      frame.contentWindow?.postMessage(
        JSON.stringify({ event: "listening", id: 1, channel: "widget" }),
        youtubeEmbedOrigin
      );
    };
    ping();
    let tries = 0;
    youtubeListenTimer = setInterval(() => {
      if (++tries > 16) {
        clearInterval(youtubeListenTimer);
        youtubeListenTimer = 0;
        return;
      }
      ping();
    }, 500);
  }

  async function fetchMediaTitle(media) {
    if (media.provider === "youtube") return youtubeTitle;
    if (!/^https?:$/.test(location.protocol)) return "";
    const provider = ["douyu", "qie", "huya"].includes(media.provider) ? media.provider : "bilibili";
    const path = media.type === "live"
      ? "/" + provider + "/title/live/" + encodeURIComponent(media.room_id)
      : "/bilibili/title/vod/" + encodeURIComponent(media.bv) + "?p=" + media.p;
    const data = await fetchNativeJSON(path, 3200);
    if (typeof data?.title !== "string" || !data.title.trim()) return "";
    return typeof data.part === "string" && data.part.trim()
      ? data.title.trim() + "（" + data.part.trim() + "）"
      : data.title.trim();
  }

  function readableCaptureLabel() {
    if (mode !== "capture" || !capStream) return "";
    const raw = (capStream.getVideoTracks()[0]?.label || "").trim();
    if (!raw) return "";
    if (/^(screen|window|tab|monitor|display|current-web-contents|web-contents-media-stream)([:\s/#\d-].*)?$/i.test(raw)) return "";
    return raw.slice(0, 100);
  }

  // Parts of the stage that can be left out while a video plays, see Settings. Which of
  // them are there at first is as in the original project. Stored as what is hidden.
  const setParts = [["hideL", $("showLights")], ["hideS", $("showDeck")], ["hideFront", $("showFront")], ["hideRear", $("showRear")], ["hideSpeakers", $("showSpeakers")]];
  const hiddenParts = () => Object.fromEntries(setParts.map(([key, box]) => [key, !box.checked]));

  // Restore last BV & capture prefs
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved && typeof saved === "object") {
      if (saved.raw) inp.value = saved.raw;
      if (typeof saved.hideIdols === "boolean") hideChk.checked = saved.hideIdols;
      for (const [key, box] of setParts) if (typeof saved[key] === "boolean") box.checked = !saved[key];
      if (typeof saved.capAudio === "boolean") capAudioChk.checked = saved.capAudio;
      if (typeof saved.capCover === "boolean") capCoverChk.checked = saved.capCover;
      if (Number.isFinite(+saved.capVol)) capVolEl.value = Math.max(0, Math.min(100, +saved.capVol));
      if (Number.isFinite(+saved.fit)) sizeEl.value = Math.max(50, Math.min(150, +saved.fit));
      if (Number.isFinite(+saved.yOff)) yEl.value = Math.max(-300, Math.min(300, +saved.yOff));
    }
  } catch {}
  capVolV.textContent = capVolEl.value + "%";

  function savePrefs() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        raw: (room.state.joined && !room.state.host ? soloDraft : inp.value).trim(),
        hideIdols: hideChk.checked,
        ...hiddenParts(),
        capAudio: capAudioChk.checked,
        capCover: capCoverChk.checked,
        capVol: +capVolEl.value,
        fit: +sizeEl.value,
        yOff: +yEl.value
      }));
    } catch {}
  }

  function parseYoutubeSec(url) {
    const raw = (url.searchParams.get("t") || url.searchParams.get("start") || "").trim();
    if (!raw) return 0;
    const hms = raw.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i);
    if (hms && (hms[1] || hms[2] || hms[3])) {
      const sec = (parseInt(hms[1] || "0", 10) * 3600) +
        (parseInt(hms[2] || "0", 10) * 60) +
        parseInt(hms[3] || "0", 10);
      return Math.max(0, Math.min(36000, sec));
    }
    return parseSec(raw);
  }

  function parseVideoSource(raw) {
    const trimmed = (raw || "").trim();
    const s = (trimmed.match(/https?:\/\/[^\s"'<>]+/i)?.[0] || trimmed).trim();
    const bv = value => /^BV[0-9A-Za-z]{10}$/i.test(value||"") ? "BV"+value.slice(2) : null;
    const standalone = s.match(/^(BV[0-9A-Za-z]{10})(?:\?.*)?$/i);
    let url;
    try { url = new URL(standalone ? "https://www.bilibili.com/video/"+s : /^https?:\/\//i.test(s) ? s : "https://"+s); }
    catch { return null; }
    if (!/^https?:$/.test(url.protocol)||url.username||url.password||url.port) return null;
    if (youtubeHosts.has(url.hostname)) {
      if (url.hostname === "youtu.be") {
        const yt = youtubeVideoId(url.pathname.match(/^\/([^/]+)\/?$/)?.[1]);
        return yt ? { type: "vod", provider: "youtube", id: yt, sec: parseYoutubeSec(url) } : null;
      }
      const liveId = youtubeVideoId(url.pathname.match(/^\/live\/([^/]+)\/?$/)?.[1]);
      if (liveId) return { type: "live", provider: "youtube", room_id: liveId };
      let yt = null;
      if (url.pathname === "/watch" || url.pathname === "/watch/") {
        yt = youtubeVideoId(url.searchParams.get("v"));
      } else {
        yt = youtubeVideoId(url.pathname.match(/^\/(?:embed|shorts|v)\/([^/]+)\/?$/)?.[1]);
      }
      return yt ? { type: "vod", provider: "youtube", id: yt, sec: parseYoutubeSec(url) } : null;
    }
    if(douyuHosts.has(url.hostname)){
      const direct=url.pathname.match(/^\/(?:room\/share\/)?([1-9]\d{0,11})\/?$/)?.[1];
      if(direct)return {type:"live",provider:"douyu",room_id:direct};
      const ids=url.searchParams.getAll("rid");
      if(url.pathname.startsWith("/topic/")&&ids.length===1&&liveRoomId(ids[0])){
        return {type:"live",provider:"douyu",room_id:ids[0]};
      }
      const alias=url.pathname.match(/^\/([A-Za-z][A-Za-z0-9_-]{0,39})\/?$/)?.[1];
      return alias?{type:"live",provider:"douyu",publicId:alias}:null;
    }
    if(qieHosts.has(url.hostname)){
      const direct=url.pathname.match(/^\/(?:room\/)?([1-9]\d{0,11})\/?$/)?.[1];
      if(direct)return {type:"live",provider:"qie",room_id:direct};
      const alias=url.pathname.match(/^\/([A-Za-z][A-Za-z0-9_-]{0,39})\/?$/)?.[1];
      return alias?{type:"live",provider:"qie",publicId:alias}:null;
    }
    if(huyaHosts.has(url.hostname)){
      const id=url.pathname.match(/^\/(?:iframe\/)?([A-Za-z0-9_-]{1,40})\/?$/)?.[1];
      if(!id||["g","l","v","cache.php","index.html"].includes(id.toLowerCase()))return null;
      return {type:"live",provider:"huya",room_id:id};
    }
    if (url.hostname === "live.bilibili.com") {
      const id = url.pathname.match(/^\/(?:blanc\/)?([1-9]\d{0,11})\/?$/)?.[1];
      return id ? {type:"live",publicId:id} : null;
    }
    if (url.hostname === "www.bilibili.com" && url.pathname === "/blackboard/live/live-activity-player.html") {
      const id=url.searchParams.get("cid");
      return liveRoomId(id) ? {type:"live",publicId:id} : null;
    }
    let id=null;
    if (["www.bilibili.com","bilibili.com","m.bilibili.com"].includes(url.hostname)) {
      id=bv(url.pathname.match(/^\/video\/([^/]+)\/?$/)?.[1]);
    } else if (url.hostname==="player.bilibili.com" && url.pathname==="/player.html") {
      id=bv(url.searchParams.get("bvid"));
    }
    if (!id) return null;
    const p=Math.max(1,Math.min(9999,parseInt(url.searchParams.get("p")||url.searchParams.get("page"),10)||1));
    return {type:"vod",bv:id,p,sec:parseSec(url.searchParams.get("t")),dm:false};
  }

  async function resolveLiveRoom({provider,publicId}, controller) {
    if (location.protocol !== "file:") {
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const path=provider==="douyu"?"/douyu/live/":provider==="qie"?"/qie/live/":"/bilibili/live/";
        const response = await fetch(path + encodeURIComponent(publicId), {signal:controller.signal});
        if (response.ok) {
          const {room_id} = await response.json();
          if (typeof room_id === "string" && liveRoomId(room_id)) return room_id;
        }
      } catch {} finally { clearTimeout(timeout); }
    }
    if(provider==="douyu"||provider==="qie")return null;
    return eventLiveRooms[publicId] ?? publicId;
  }

  function cancelLiveLookup() {
    liveLookup?.controller.abort();
    liveLookup = null;
  }

  function sourceUrl(media) {
    if (media.provider === "youtube") {
      return media.type === "live"
        ? "https://www.youtube.com/live/" + media.room_id
        : "https://www.youtube.com/watch?v=" + media.id;
    }
    if (media.type==="live") {
      const origin=media.provider==="douyu"?douyuOrigin:media.provider==="qie"?qieOrigin:media.provider==="huya"?huyaOrigin:"https://live.bilibili.com";
      return origin+"/"+media.room_id;
    }
    return "https://www.bilibili.com/video/"+media.bv+(media.p>1?"?p="+media.p:"");
  }

  function updUI() {
    const state=room.state;
    const canSet=!state.joined||state.canControl;
    const selected=parseVideoSource(inp.value);
    const live=selected?.type==="live";
    const canReplay=state.joined&&state.canControl&&nativeStage?.key===nativeKey(selected)&&nativeStage.video.ended;
    if(!canSet)hideVideoPanel();
    vidBtn.hidden=!canSet;
    panel.inert=!canSet;
    // A browser may want the press on the player itself before it lets it sound.
    const tapForSound=!!currentFrame?.dataset.roomVideo&&(liveNotice==="muted"||liveNotice==="blocked");
    scrEl.inert=!canSet&&!tapForSound;
    vidBtn.textContent = openingPlayer ? T("正在打开视频") :
      active ? (mode === "capture" ? T("共有中") : T("動画再生中")) : T("背景動画");
    vidBtn.classList.toggle("playing", active);
    inp.placeholder=T("B 站、YouTube、企鹅体育、虎牙或斗鱼链接");
    inp.setAttribute("aria-label", inp.placeholder);
    inp.disabled=!canSet;
    timeRow.hidden=!state.joined||!canSet||live;
    $("syncTimeLbl").textContent=T("播放起点");
    loadRow.hidden=!canSet;
    loadBtn.disabled=!canSet||liveLookup!==null;
    loadBtn.textContent=liveLookup ? T("正在解析直播…") :
      canReplay ? T("重播") :
      state.joined ? T("房间播放") : T("在大屏播放");
    actRow.hidden=!canSet||(!active&&!state.video);
    closeBtn.disabled=!canSet;
    captureControls.hidden=state.joined;
    syncSeekSource(state);
    const douyu=currentMedia?.provider==="douyu";
    const qie=currentMedia?.provider==="qie";
    const huya=currentMedia?.provider==="huya";
    const cnEmbed=douyu||qie||huya;
    const youtube=currentMedia?.provider==="youtube";
    const effectiveLive=currentMedia?.type==="live"||(youtube&&youtubeIsLive);
    const needsSound=lacksSound();
    syncCatchRow.hidden=!canSet||!currentMedia;
    // While sound is missing, its button takes the place of the one for how playback goes,
    // where the video can also be loaded again.
    reloadBtn.hidden=!state.video||!needsSound;
    reloadBtn.textContent=T("开启声音");
    reloadBtn.classList.add("on");
    syncCatchBtn.textContent=T(needsSound?"开启声音":effectiveLive?"重新连接":"重新加载");
    syncCatchBtn.title=T(needsSound?"启用本机声音":effectiveLive?"重新连接直播":"刷新并回到当前进度");
    syncCatchBtn.classList.toggle("sound",needsSound);
    external.hidden=!currentMedia;
    if(currentMedia)external.href=sourceUrl(currentMedia);
    external.textContent=T(douyu?"在斗鱼打开":qie?"在企鹅体育打开":huya?"在虎牙打开":youtube?"在 YouTube 打开":"在 B 站打开");
    const showGuestWatch=!canSet&&(cnEmbed||(youtube&&liveNotice==="embed_blocked"));
    douyuWatch.hidden=!showGuestWatch;
    if(douyuWatch.hidden)douyuWatch.removeAttribute("href");
    else douyuWatch.href=sourceUrl(currentMedia);
    douyuWatch.textContent=T(douyu?"斗鱼 ↗":qie?"企鹅体育 ↗":huya?"虎牙 ↗":"YouTube ↗");
    douyuWatch.setAttribute("aria-label",T(douyu?"在斗鱼打开直播":qie?"在企鹅体育打开直播":huya?"在虎牙打开直播":"在 YouTube 打开"));
    if(currentFrame){
      currentFrame.title=T(
        douyu ? "斗鱼直播" :
        qie ? "企鹅体育直播" :
        huya ? "虎牙直播" :
        youtube ? (effectiveLive ? "YouTube 直播" : "YouTube 视频") :
        currentMedia?.type==="live" ? "B 站直播" : "B 站视频"
      );
    }
    if(currentFrame?.dataset.roomVideo){
      const canActivateFrame=(canSet&&cnEmbed)||tapForSound&&(currentMedia?.type==="live"||youtube);
      currentFrame.style.pointerEvents=canActivateFrame?"auto":"none";
    }
    liveStatus.hidden=liveNotice!=="offline"&&liveNotice!=="embed_blocked";
    liveStatus.textContent=T(liveNotice==="embed_blocked"?"该 YouTube 视频限制站外嵌入，请在 YouTube 打开":"直播间暂未开播");
    vidTip.hidden=state.joined;
    if(blocked)blockedNote.replaceChildren(T("暂时无法直接播放，正在重试"),document.createElement("br"),T("可在左上角「状况」里改用 B 站播放器"));
    const playing=nativeStage?.video;
    qualityInfo.hidden=!playing?.videoWidth;
    if(playing?.videoWidth)qualityInfo.textContent=T("当前视频：")+playing.videoWidth+" × "+playing.videoHeight+" · "+T("线路")+" "+routes.label(nativeStage.source.src);
    capBtn.textContent = (active && mode === "capture")
      ? T("キャプチャ画面を切り替え")
      : T("捕获标签页 / 窗口");
  }

  // Keep the same 960×540 player (and playback clock) in both layouts.
  // The stage rectangle already excludes the chat column or mobile dock.
  let projected=false, contextLost=false, screenTransform="";
  let lastFov="", lastCam="", layout=null;
  function fitFlatVideo() {
    if (!active || projected) return;
    const scale=Math.min(stageEl.clientWidth/960,stageEl.clientHeight/540);
    scrEl.style.transform="translate(-50%,-50%) scale("+scale+")";
  }
  if (window.ResizeObserver) new ResizeObserver(fitFlatVideo).observe(stageEl);
  else window.addEventListener("resize",fitFlatVideo);

  const canvas=$("view").querySelector("canvas");
  canvas?.addEventListener("webglcontextlost",()=>{
    contextLost=true;
    projected=false;
    stageEl.classList.remove("projected");
    stageEl.style.visibility="visible";
    stageEl.style.perspective=lastFov="";
    camEl.style.transform=lastCam="";
    fitFlatVideo();
  });
  canvas?.addEventListener("webglcontextrestored",()=>{contextLost=false});

  // Exact Three.js CSS3DRenderer matrix math matching WebGL PerspectiveCamera G & the 9.6m x 5.4m screen plane
  const eps = v => Math.abs(v) < 1e-10 ? 0 : v;
  // Object matrix: scale 0.01 (960px -> 9.6m, 540px -> 5.4m) with negated Y axis for CSS +Y-down -> Three +Y-up, translated to the screen centre
  function applySize() {
    const size = (+sizeEl.value || 100) / 100;
    const yOff = (+yEl.value || 0) / 100;
    // The stage works out where its screen stands for this window.
    layout = window.__screenLayout(size, yOff);
    const {scale:sc, y:cy, z} = layout;
    sizeV.textContent = Math.round(size * 100) + "%";
    yV.textContent = (yOff > 0 ? "+" : "") + yOff.toFixed(2) + "m";
    screenTransform = "translate(-50%,-50%) matrix3d(" + sc + ",0,0,0,0," + (-sc) + ",0,0,0,0,1,0,0," + (cy * 100).toFixed(2) + "," + (z * 100).toFixed(2) + ",1)";
    if (projected) scrEl.style.transform=screenTransform;
    else fitFlatVideo();
    if (active && window.__setBili3D) {
      const hidden = hiddenParts();
      window.__setBili3D(true, hideChk.checked, size, yOff, hidden.hideL, hidden.hideS, {front:hidden.hideFront, rear:hidden.hideRear, speakers:hidden.hideSpeakers});
    }
  }
  applySize();
  window.addEventListener("stageviewport", applySize);

  // The render loop only reaches here after drawing a complete stage.
  // Apply the screen's Y flip together with the camera's matching flip.
  window.__syncBili = function(G, W, H) {
    if (!active || contextLost) return;
    if (!projected) {
      projected=true;
      scrEl.style.transform=screenTransform;
      stageEl.classList.add("projected");
    }
    // Check if camera is in front of the screen and facing roughly toward it (hide if behind or facing audience)
    const e = G.matrixWorldInverse.elements;
    // Screen centre in camera space
    const camZ = e[6] * layout.y + e[10] * layout.z + e[14];
    const camInFront = G.position.z > layout.z + .1 && camZ < -0.5;
    if (!camInFront) {
      if (stageEl.style.visibility !== "hidden") stageEl.style.visibility = "hidden";
      return;
    }
    if (stageEl.style.visibility !== "visible") stageEl.style.visibility = "visible";

    const fovPx = 0.5 * G.projectionMatrix.elements[5] * H;
    const fovStr = fovPx.toFixed(2) + "px";
    if (fovStr !== lastFov) {
      lastFov = fovStr;
      stageEl.style.perspective = fovStr;
    }
    const camCss = "translateZ(" + fovPx.toFixed(2) + "px) matrix3d(" +
      eps(e[0]) + "," + eps(-e[1]) + "," + eps(e[2]) + "," + eps(e[3]) + "," +
      eps(e[4]) + "," + eps(-e[5]) + "," + eps(e[6]) + "," + eps(e[7]) + "," +
      eps(e[8]) + "," + eps(-e[9]) + "," + eps(e[10]) + "," + eps(e[11]) + "," +
      eps(e[12]*100) + "," + eps(-e[13]*100) + "," + eps(e[14]*100) + "," + eps(e[15]) + ")";
    if (camCss !== lastCam) {
      lastCam = camCss;
      camEl.style.transform = camCss;
    }
  };

  let videoToast = null;
  function showToast(key) {
    const t = $("toast");
    if (!t) return;
    const msg = T(key);
    videoToast = {key, msg};
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(window.__biliToastT);
    window.__biliToastT = setTimeout(() => {
      if (t.textContent === videoToast?.msg) t.classList.remove("show");
      videoToast = null;
    }, 3200);
  }

  function stopCaptureOnly() {
    if (capStream) {
      try { capStream.getTracks().forEach(tr => tr.stop()); } catch {}
      capStream = null;
    }
    if (capVid) {
      try { capVid.pause(); capVid.srcObject = null; } catch {}
      capVid = null;
    }
    capVolRow.hidden = true;
  }

  function parseSec(str) {
    const s = String(str || "").trim();
    if (!s) return 0;
    if (/^\d+$/.test(s)) return Math.max(0, Math.min(36000, parseInt(s, 10)));
    const parts = s.split(":").map(x => parseInt(x, 10));
    if (parts.some(isNaN) || parts.length > 3) return 0;
    let sec = 0;
    for (const p of parts) sec = sec * 60 + Math.max(0, p);
    return Math.min(36000, sec);
  }
  function fmtSec(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), ss = sec % 60;
    const mm = String(m).padStart(2, "0"), s2 = String(ss).padStart(2, "0");
    return h > 0 ? (h + ":" + mm + ":" + s2) : (mm + ":" + s2);
  }
  function roomPosition(media) {
    // A paused video stays where it was stopped.
    return Math.min(36000,media.paused?media.sec:media.sec+Math.max(0,(room.now()-media.at)/1000));
  }

  function nativeKey(media) {
    return media?.type==="vod"&&media.provider!=="youtube"&&media.bv?media.bv+"/"+media.p:"";
  }

  function nativeSourceExpired(source) {
    const deadline=Number(new URL(source.src).searchParams.get("deadline"));
    return deadline>0&&deadline*1000<=room.now();
  }

  function storeNativeRecord(cache,key,value) {
    cache.delete(key);
    if(cache.size>=32)cache.delete(cache.keys().next().value);
    cache.set(key,value);
  }

  async function fetchNativeJSON(path, waitMs) {
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),waitMs);
    try {
      const response=await fetch(path,{signal:controller.signal});
      return response.ok?await response.json():null;
    }catch{
      return null;
    }finally{
      clearTimeout(timeout);
    }
  }

  // An empty code asks for the video outside a room. `route` says how to choose the file server.
  function resolveNativeSource(media, fresh=false, code=room.code, quality=qualityEl.value, route={}) {
    const part=nativeKey(media);
    if(!part||(code!==""&&!/^[a-z0-9]{4,12}$/.test(code||"")))return Promise.resolve(null);
    const key=part+"@"+quality;
    const cached=nativeSources.get(key);
    if(!fresh&&cached&&performance.now()-cached.at<120000)return cached.result;
    const path="/bilibili/vod/"+part+(code?"/source?room="+encodeURIComponent(code)+"&":"/solo?")+"q="+quality;
    const result=fetchNativeJSON(path,6500)
      // Asked once more before giving up the player that belongs to the stage.
      .then(source=>source||new Promise(resolve=>setTimeout(resolve,600)).then(()=>fetchNativeJSON(path,6500)))
      .then(source=>{
        if(!source?.src||nativeSourceExpired(source))return null;
        const ready={...source,quality,...routes.start(source,{at:media.sec||0,...route})};
        ready.racing?.then(src=>{if(src)ready.src=src;ready.racing=null});
        return ready;
      })
      .catch(()=>null);
    result.then(source=>{
      if(!source&&nativeSources.get(key)?.result===result)nativeSources.delete(key);
    });
    storeNativeRecord(nativeSources,key,{at:performance.now(),result});
    return result;
  }

  function prepareNativeRoom(code) {
    if(!/^[a-z0-9]{4,12}$/.test(code||""))return null;
    const existing=preparedRooms.get(code);
    if(existing&&performance.now()-existing.started<20000)return existing.ready;
    if(preparingNativeRooms>=4)return null;
    const entry={started:performance.now(),source:null};
    storeNativeRecord(preparedRooms,code,entry);
    preparingNativeRooms++;
    entry.ready=(async()=>{
      try {
        const state=await fetchNativeJSON("/rooms/"+code+"/video",2500);
        if(!state)return;
        const {video,now}=state;
        if(!nativeKey(video))return;
        entry.media=video;
        entry.sec=Math.max(0,video.sec+(video.paused?0:Math.max(0,now-video.at)/1000));
        entry.received=performance.now();
        entry.source=await resolveNativeSource(video,false,code);
      } finally {
        preparingNativeRooms--;
      }
    })();
    return entry.ready;
  }

  function nativeElement(key, src) {
    const video=document.createElement("video");
    video.playsInline=true;
    video.preload="auto";
    video.dataset.roomNativeVideo=key;
    // Lets the hall take its light from the picture. Bilibili's file servers allow this.
    video.crossOrigin="anonymous";
    video.src=src;
    return video;
  }

  function newNativeVideo(media, source) {
    const key=nativeKey(media), video=nativeElement(key,source.src);
    // `tried` holds the servers that failed for this file.
    const holder={video,key,source:{...source},playback:null,tried:new Set(),flow:routes.flowMeter(),steady:0,renewed:0,
      past:[],stalls:0,still:0,moves:0};
    video.addEventListener("loadedmetadata",()=>{if(holder.video===video)holder.loaded=true});
    joinNativeRace(holder);
    return holder;
  }

  // The video starts loading while the servers are still being compared. The quickest takes
  // over only if the picture is not there by then.
  async function joinNativeRace(holder) {
    const {source}=holder, src=await source.racing;
    if(!src||src===source.src)return;
    await new Promise(resolve=>setTimeout(resolve,250));
    if(holder.source!==source||holder.video.readyState>2||holder.switching)return;
    if(nativeStage===holder)takeNativeRoute(holder,src);
    else if(nativePending===holder){
      const at=holder.video.currentTime;
      holder.source={...source,src};
      holder.video.src=src;
      holder.video.currentTime=at;
      holder.playback=holder.video.play().catch(error=>error);
    }
  }

  function updateNativePhotoAudio(holder) {
    const video = holder.video;
    const mobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    if (ejectVideoMuted && !holder.photoAudio) {
      holder.photoAudio = {volume: video.volume, muted: video.muted};
      video.volume *= 0.14;
      if (mobile) video.muted = true;
    } else if (!ejectVideoMuted && holder.photoAudio) {
      const {volume, muted} = holder.photoAudio;
      holder.photoAudio = null;
      video.volume = volume;
      if (mobile) video.muted = muted;
    }
  }

  function releaseNative(holder) {
    if(!holder)return;
    holder.video.pause();
    holder.video.removeAttribute("src");
    holder.video.load();
  }

  function cancelNativePending() {
    const holder=nativePending;
    nativePending=null;
    clearTimeout(nativePendingTimer);
    releaseNative(holder);
  }

  function primeNativeRoom(code) {
    cancelNativePending();
    const entry=preparedRooms.get(code);
    if(!entry?.source?.src||entry.media.paused||performance.now()-entry.started>25000||nativeSourceExpired(entry.source))return;
    const position=entry.sec+(performance.now()-entry.received)/1000;
    if(position>=entry.source.duration)return;
    const holder=newNativeVideo(entry.media,entry.source);
    nativePending=holder;
    holder.video.currentTime=position;
    holder.playback=holder.video.play().catch(error=>error);
    nativePendingTimer=setTimeout(cancelNativePending,12000);
  }

  // Whether the video that plays in the room is still on its way. A player of the site cannot be asked.
  function roomVideoArriving() {
    const {joined,ready,video:media}=room.state;
    if(!joined)return false;
    if(!ready)return true;
    const key=media?.type==="vod"&&!media.paused&&nativeKey(media);
    if(!key)return false;
    if(blocked)return false;
    if(!nativeStage)return !currentFrame;
    const {video}=nativeStage;
    return nativeStage.key!==key||!video.ended&&!video.error&&(video.seeking||video.readyState<3);
  }

  window.RoomNativeVideo={arriving:roomVideoArriving,prepare:prepareNativeRoom,prime:primeNativeRoom,cancel:cancelNativePending,look:lookAtPlayback,site:useSitePlayer,test:testNativeRoutes,align:alignNativeVideo,reload:()=>reloadVideo()};
  const invitedCode=new URLSearchParams(location.search).get("room")?.toLowerCase();
  const invitedPreparation=prepareNativeRoom(invitedCode);
  if(invitedPreparation){
    const enter=$("roomEnter");
    enter.disabled=true;
    invitedPreparation.finally(()=>{enter.disabled=false});
  }

  function nativeMedia(holder) {
    const media=holder.solo?currentMedia:room.state.video;
    return nativeStage===holder&&nativeKey(media)===holder.key?media:null;
  }

  function nativePosition(holder,media) {
    return holder.solo?holder.sec:roomPosition(media);
  }

  // Plays on from another of Bilibili's file servers after an error. False once all have failed.
  function leaveNativeRoute(holder) {
    if(holder.switching)return true;
    const {source}=holder, media=nativeMedia(holder);
    holder.tried.add(source.src);
    if(!media||!source.srcs?.some(src=>!holder.tried.has(src)))return false;
    routes.failed(source.src);
    nativeSources.delete(holder.key+"@"+source.quality);
    holder.switching=true;
    routes.pick(source,{at:nativePosition(holder,media),avoid:holder.tried,fresh:true}).then(src=>{
      holder.switching=false;
      if(src&&holder.source===source)takeNativeRoute(holder,src);
    });
    return true;
  }

  function takeNativeRoute(holder,src) {
    const media=nativeMedia(holder);
    holder.next=null;
    if(!media)return;
    nativeSources.delete(holder.key+"@"+holder.source.quality);
    holder.reconnected=src===holder.source.src;
    holder.source={...holder.source,src};
    playNativeSource(holder,media);
    // A new connection to the same server shows soon whether it helped.
    if(!holder.reconnected){holder.flow.changed();holder.moves++}
  }

  const LOW_BUFFER=8;
  // Mb/s that playing takes, on average.
  const nativeBitrate=source=>source.size>0&&source.duration>0?source.size*8/source.duration/1e6:0;

  // What the panel for playback shows (playback-stats.js), or null without a video.
  function lookAtPlayback() {
    const holder=nativeStage, on=active&&mode==="bili";
    if(!holder){
      const media=room.state.joined?room.state.video:on&&currentMedia;
      return media?{state:blocked?"blocked":on?"other":"loading",bare:true,live:media.type==="live",retry:!!nativeKey(media),site:!!blocked}:null;
    }
    const {video,source}=holder, media=nativeMedia(holder), waiting=video.readyState<3;
    const state=navigator.onLine===false?"offline":blocked?"blocked":video.ended?"ended":video.paused&&!video.error?"paused":
      holder.renewing||holder.next||holder.moving?"moving":waiting||video.error?holder.flow.waited>6?"slow":"loading":"good";
    return {
      state, site:!!blocked||state==="slow", label:routes.label(source.src), width:video.videoWidth, height:video.videoHeight,
      need:nativeBitrate(source), past:holder.past, full:!!holder.full, ahead:holder.ahead||0,
      stalls:holder.stalls, still:holder.still, moves:holder.moves, testing:!!holder.testing, aligning:!!holder.aligning,
      drift:!holder.solo&&media&&!media.paused&&!video.ended?Math.abs(roomPosition(media)-video.currentTime):null,
      nodes:(source.srcs||[source.src]).map(src=>({label:routes.label(src),here:src===source.src,testing:holder.testing===src,...routes.about(src)})),
    };
  }

  // Asks every server when someone wants to know, and moves if the present one is
  // only just enough and another clearly quicker.
  async function testNativeRoutes() {
    const holder=nativeStage, media=holder&&nativeMedia(holder), source=holder?.source;
    if(!media||holder.testing||!source.srcs)return;
    holder.testing=source.src;
    await routes.measure(source,{at:nativePosition(holder,media),tell:src=>{holder.testing=src||source.src}});
    holder.testing=null;
    const speed=src=>routes.about(src).mbps, best=source.srcs.reduce((a,b)=>speed(b)>speed(a)?b:a);
    if(holder.source!==source||nativeStage!==holder||holder.switching||best===source.src||
      speed(source.src)>nativeBitrate(source)*2||speed(best)<speed(source.src)*1.5)return;
    await swapNativeRoute(holder,best);
  }

  // Looks for a quicker server while the present one goes on. The picture keeps its size:
  // a slow network is no reason to choose 360P for someone.
  async function seekNativeRoute(holder) {
    const {source}=holder, media=nativeMedia(holder);
    if(!media||!source.srcs?.length)return;
    holder.switching=true;
    const mbps=holder.flow.rate*nativeBitrate(source);
    const src=await routes.better(source,{at:nativePosition(holder,media),mbps,leave:holder.reconnected});
    holder.switching=false;
    if(holder.source!==source)return;
    if(holder.video.error){
      if(src&&src!==source.src)takeNativeRoute(holder,src);
      else fallbackNativeVideo(holder);
    }else if(!src)holder.flow.stayed();
    else if(!await swapNativeRoute(holder,src)&&holder.source===source){
      if(holder.video.error)takeNativeRoute(holder,src);
      else holder.next={src,until:performance.now()+20000};
    }
  }

  const until=(ready,ms)=>new Promise(resolve=>{
    const end=performance.now()+ms;
    const look=()=>{const yes=ready();if(yes||performance.now()>end)resolve(yes);else setTimeout(look,50)};
    look();
  });

  // Loads the new address out of sight while the present picture goes on, and puts it in its
  // place once it runs. False if the element has to stay: in full screen, or where the browser
  // lets no new element make a sound.
  async function swapNativeRoute(holder,src) {
    const old=holder.video, {source}=holder;
    const held=()=>old===document.fullscreenElement||old===document.pictureInPictureElement||old.webkitDisplayingFullscreen;
    if(held()||old.paused)return false;
    const video=nativeElement(holder.key,src);
    const drop=()=>{releaseNative({video});return false};
    const valid=()=>nativeStage===holder&&holder.video===old&&holder.source===source&&!old.error&&!old.paused&&!held();
    const loaded=at=>{
      for(let i=0;i<video.buffered.length;i++)if(video.buffered.start(i)<=at&&video.buffered.end(i)>at+1.5)return true;
      return false;
    };
    holder.switching=holder.moving=true;
    try{
      video.muted=true;
      video.currentTime=old.currentTime;
      video.play().catch(()=>{});
      await until(()=>!valid()||video.error||video.readyState>2&&loaded(video.currentTime),8000);
      if(!valid()||video.error||video.readyState<3)return drop();
      if(!old.muted){
        // Some browsers stop a video that turns its sound on without a press.
        video.volume=0;
        video.muted=false;
        await until(()=>video.paused,80);
        if(video.paused||!valid())return drop();
      }
      if(old.readyState>2){
        if(!loaded(old.currentTime))return drop();
        video.currentTime=old.currentTime+.06;
        await until(()=>!video.seeking&&video.readyState>2,600);
        if(!valid()||video.seeking)return drop();
      }
    }finally{holder.switching=holder.moving=false}
    video.volume=old.volume;
    video.controls=old.controls;
    video.className=old.className;
    holder.video=video;
    holder.source={...source,src};
    holder.loaded=true;
    holder.playback=holder.observing=holder.unmuting=null;
    holder.reconnected=src===source.src;
    nativeSources.delete(holder.key+"@"+source.quality);
    bindNativeVideo(holder);
    old.replaceWith(video);
    releaseNative({video:old});
    holder.flow.restart();
    if(!holder.reconnected){holder.flow.changed();holder.moves++}
    if(!holder.solo)syncNativePlayback(holder,nativeMedia(holder));
    updUI();
    return true;
  }

  // Puts the video exactly in its place, once and only when asked. How long a player needs
  // to go on after a jump is only known afterwards, so the next jump makes up for it.
  // Gives how far off it is in the end, in seconds, or null if it could not be done.
  async function alignNativeVideo() {
    const holder=nativeStage, video=holder?.video, source=holder?.source, media=holder&&nativeMedia(holder), key=roomVideoKey;
    if(!media||holder.solo||holder.aligning)return null;
    const valid=()=>nativeStage===holder&&holder.video===video&&holder.source===source&&roomVideoKey===key&&
      !media.paused&&!video.paused&&!video.ended&&!video.error&&!holder.refreshing&&!holder.renewing;
    const late=()=>roomPosition(media)-video.currentTime;
    if(!valid())return null;
    holder.aligning=true;
    try{
      let lead=0;
      for(let jump=0;jump<4&&Math.abs(late())>.03;jump++){
        const to=roomPosition(media)+lead;
        if(to>(video.duration||0)-1)return null;
        nativeLastAutoSyncAt=performance.now();
        video.currentTime=to;
        if(!await until(()=>!valid()||!video.seeking&&video.readyState>2&&video.currentTime>to+.3,8000)||!valid())return null;
        // Longer than that was loading, which says nothing about the next jump.
        const off=late();
        lead=Math.abs(off)>.6?0:Math.max(0,Math.min(.6,lead+off));
      }
      return late();
    }finally{holder.aligning=false}
  }

  // A stream that dries up reports no error, so how it fills is watched.
  let watchedAt=performance.now();
  setInterval(()=>{
    const now=performance.now(), seconds=Math.min(1.5,(now-watchedAt)/1000), holder=nativeStage;
    watchedAt=now;
    if(!holder||holder.refreshing||holder.renewing||document.hidden||navigator.onLine===false)return;
    const {video,flow}=holder, at=video.currentTime;
    if(video.paused||video.ended||video.error)return;
    let ahead=0;
    for(let i=0;i<video.buffered.length;i++)
      if(video.buffered.start(i)<=at+.3&&video.buffered.end(i)>at)ahead=video.buffered.end(i)-at;
    const waiting=video.readyState<3, whole=at+ahead>=(video.duration||Infinity)-.5;
    holder.steady=waiting?0:holder.steady+seconds;
    if(holder.steady>60){holder.tried.clear();holder.renewed=0;holder.reconnected=false;flow.forget()}
    const loading=!whole&&video.networkState===2;
    const state=flow.step({seconds,at,ahead,waiting,loading});
    // For the panel that shows how it goes. The first picture is not a stop.
    if(waiting&&holder.shown){
      if(!holder.waiting&&!video.seeking)holder.stalls++;
      if(holder.stalls)holder.still+=seconds;
    }
    if(!waiting)holder.shown=true;
    holder.waiting=waiting;
    holder.ahead=ahead;
    holder.full=whole||!loading&&ahead>LOW_BUFFER;
    holder.past.push({mbps:Math.max(0,flow.rate)*nativeBitrate(holder.source)});
    if(holder.past.length>120)holder.past.shift();
    if(holder.next){
      // Changing costs what is loaded, so it waits until that is used up.
      if(waiting||ahead<1.2)takeNativeRoute(holder,holder.next.src);
      else if(now>holder.next.until)holder.next=null;
    }else if(state&&!holder.switching)seekNativeRoute(holder);
    if(flow.waited>12&&!holder.told&&holder.source.quality!=="360"){
      holder.told=true;
      showToast("网络较慢，正在换线路；也可以在设置里改用 360P");
    }
  },500);

  // The network may only have been away for a moment, so a new address at the same size
  // comes before anything smaller.
  function renewNativeVideo(holder) {
    if(holder.renewing)return true;
    if(holder.renewed>=2||holder.video.error?.code===3)return false;
    holder.renewing=true;
    const again=()=>{
      if(!holder.renewing)return;
      holder.renewing=false;
      holder.tried.clear();
      if(nativeMedia(holder))refreshNativeVideo(holder,holder.source.quality,true);
    };
    if(navigator.onLine===false)window.addEventListener("online",again,{once:true});
    else setTimeout(again,1500*++holder.renewed);
    return true;
  }

  // A file that will not play is tried on other servers, then once more, then a size smaller. One that
  // has played before is good, so the network is to blame and a smaller one would not help.
  function fallbackNativeVideo(holder) {
    const media=nativeMedia(holder);
    if(!media||navigator.onLine!==false&&leaveNativeRoute(holder)||renewNativeVideo(holder))return;
    if(holder.video.crossOrigin&&!holder.loaded){
      // A server that refuses may still play it for a page that cannot look at it.
      holder.video.removeAttribute("crossorigin");
      playNativeSource(holder,media);
      return;
    }
    const {quality}=holder.source;
    nativeSources.delete(holder.key+"@"+quality);
    if(quality!=="360"&&(holder.played!==quality||holder.video.error?.code===3)){refreshNativeVideo(holder,quality==="1080"&&holder.source.given>64?"720":"360");return}
    block(holder.key,()=>{
      if(!nativeMedia(holder))return;
      holder.tried.clear();
      holder.video.crossOrigin="anonymous";
      refreshNativeVideo(holder,holder.played||qualityEl.value,true);
    });
  }

  // A video that nothing plays directly at the moment is tried again and again, less and less
  // often. Bilibili's own player takes its place only when somebody asks for it: the page
  // can neither hear nor see what plays there.
  const blockedNote=document.createElement("p");
  blockedNote.className="videoNote";
  function block(key,again) {
    const tries=blocked?.key===key?blocked.tries+1:0;
    clearTimeout(blocked?.timer);
    blocked={key,tries,again,timer:setTimeout(again,Math.min(30000,4000*2**tries))};
    scrEl.append(blockedNote);
    if(!tries)window.__toast?.(T("暂时无法直接播放，正在重试"),T("用 B 站播放器"),()=>{if(blocked)useSitePlayer()});
    updUI();
  }
  function unblock() {
    if(!blocked)return;
    clearTimeout(blocked.timer);
    blocked=null;
    blockedNote.remove();
    updUI();
  }
  window.addEventListener("online",()=>{
    if(!blocked)return;
    clearTimeout(blocked.timer);
    blocked.again();
  });

  function useSitePlayer() {
    const {joined}=room.state, media=joined?room.state.video:currentMedia, key=nativeKey(media);
    if(!key)return;
    sitePlayerFor=key;
    if(joined){loadRoomVideo(media);return}
    loadVideo(nativeStage?{...media,sec:Math.floor(nativeStage.sec)}:media,false);
    showToast("背景スクリーンに動画を読み込みました！再生ボタンを押してください");
  }

  function resumeNativeVideo(holder) {
    if(holder.observing)return;
    const video=holder.video;
    const attempt=holder.playback??=video.play().catch(error=>error);
    holder.observing=attempt;
    attempt.then(error=>{
      if(holder.observing!==attempt)return;
      holder.playback=null;
      holder.observing=null;
      if(nativeStage!==holder)return;
      if(nativeMedia(holder)?.paused){video.pause();return}
      if(!error||error.name==="AbortError")return;
      if(error.name==="NotAllowedError"&&!video.muted){
        // Browsers want a press before they play sound. Keep the picture in step
        // meanwhile; restoreNativeSound brings the sound back on the next press.
        video.muted=true;
        if(!holder.silenced)showToast("浏览器拦住了声音，点一下屏幕即可恢复");
        holder.silenced=true;
        resumeNativeVideo(holder);
        updUI();
      }else if(nativeSourceExpired(holder.source)){
        refreshNativeVideo(holder);
      }else{
        fallbackNativeVideo(holder);
      }
    });
  }

  function restoreNativeSound() {
    const holder=nativeStage;
    if(!holder?.silenced||ejectVideoMuted)return;
    const video=holder.video;
    // One touch sends several events and not all of them may start sound, so
    // each one tries and only the last answer counts.
    const attempt=holder.unmuting={};
    const settled=refused=>{
      if(holder.unmuting!==attempt||nativeStage!==holder)return;
      holder.unmuting=null;
      if(refused){
        video.muted=true;
        resumeNativeVideo(holder);
      }else{
        holder.silenced=false;
        const media=nativeMedia(holder);
        if(media)syncNativePlayback(holder,media);
      }
      updUI();
    };
    video.muted=false;
    // Playing it from a press also allows it to resume by itself later, so this
    // is done even while the room is paused.
    video.play().then(()=>settled(false),error=>settled(error.name==="NotAllowedError"));
  }
  for(const press of ["touchend","click","keydown"])window.addEventListener(press,restoreNativeSound,{capture:true,passive:true});

  function syncNativePlayback(holder,media) {
    const video=holder.video;
    const duration=video.duration>0&&Number.isFinite(video.duration)?video.duration:holder.source.duration;
    const position=Math.min(duration,roomPosition(media));
    if(media.paused){
      video.pause();
      if(Math.abs(video.currentTime-position)>.05)video.currentTime=Math.min(position,Math.max(0,duration-.1));
      return;
    }
    if(position>=duration){
      if(!video.paused)video.pause();
      if(!video.ended)video.currentTime=duration;
      return;
    }
    const needsPlayback=video.paused||video.ended||holder.playback;
    if(video.ended||Math.abs(video.currentTime-position)>room.tolerance)video.currentTime=position;
    if(needsPlayback)resumeNativeVideo(holder);
  }

  // `again` reloads even if the server still gives the same address.
  async function refreshNativeVideo(holder,quality=holder.source.quality,again=false) {
    if(holder.refreshing){holder.wanted=quality;return}
    holder.refreshing=true;
    holder.renewing=false;
    holder.next=null;
    const before=nativeMedia(holder);
    const source=await resolveNativeSource(before,true,holder.solo?"":room.code,quality,
      {at:before?nativePosition(holder,before):0,fresh:again});
    const media=nativeMedia(holder);
    if(!media)return;
    holder.refreshing=false;
    const wanted=holder.wanted;
    holder.wanted=null;
    if(wanted&&wanted!==quality){refreshNativeVideo(holder,wanted);return}
    if(again&&(!source?.src||source.src===holder.source.src)&&!nativeSourceExpired(holder.source)){
      playNativeSource(holder,media);
      return;
    }
    // Changing quality must not take away a picture that is playing well.
    if(!source&&!holder.video.error&&!nativeSourceExpired(holder.source))return;
    if(!source?.src||source.src===holder.source.src){
      holder.source={...holder.source,quality};
      fallbackNativeVideo(holder);
      return;
    }
    holder.source={...source};
    holder.tried.clear();
    playNativeSource(holder,media);
    joinNativeRace(holder);
  }

  function playNativeSource(holder,media) {
    const {source}=holder;
    holder.flow.restart();
    holder.loaded=false;
    holder.playback=null;
    holder.observing=null;
    if(holder.solo){
      const {sec,playing}=holder;
      holder.video.src=source.src;
      holder.video.currentTime=sec;
      if(playing)holder.video.play().catch(()=>{});
      return;
    }
    holder.video.src=source.src;
    syncNativePlayback(holder,media);
  }

  function nativeError(holder) {
    if(!nativeMedia(holder)||holder.refreshing||holder.renewing)return;
    if(nativeSourceExpired(holder.source))refreshNativeVideo(holder);
    else fallbackNativeVideo(holder);
  }

  // Everything the element of a video tells. It may be replaced by another on a new server.
  function bindNativeVideo(holder) {
    const {video}=holder;
    const on=(event,action)=>video.addEventListener(event,()=>{if(holder.video===video)action()});
    on("error",()=>nativeError(holder));
    on("canplay",()=>{holder.played=holder.source.quality;unblock()});
    if(video.readyState>2)holder.played=holder.source.quality;
    if(holder.solo){
      on("timeupdate",()=>{if(!holder.refreshing&&video.readyState>1)holder.sec=video.currentTime});
      on("play",()=>{holder.playing=true});
      on("pause",()=>{if(!holder.refreshing&&!video.error)holder.playing=false});
      // The keyboard belongs to the cheering actions, not to the player.
      on("focus",()=>video.blur());
    }else on("playing",()=>{
      const media=nativeMedia(holder);
      if(!media||media.paused||!room.state.joined||video.seeking)return;
      const duration=video.duration>0&&Number.isFinite(video.duration)?video.duration:holder.source.duration;
      if(roomPosition(media)>=duration){
        if(!video.paused)video.pause();
        if(!video.ended)video.currentTime=duration;
      }
    });
    for(const event of ["ended","playing","resize"])on(event,updUI);
  }

  // Without a holder the screen stays empty.
  function showNative(holder,media) {
    soloRequest++;
    releaseNative(nativeStage);
    stopCaptureOnly();
    resetYoutubeState();
    nativeStage=holder;
    if(holder)updateNativePhotoAudio(holder);
    currentMedia=media;
    currentFrame=null;
    ejectedFallbackFrame=null;
    openingPlayer=false;
    liveNotice="";
    if(holder)bindNativeVideo(holder);
    scrEl.replaceChildren(...holder?[holder.video]:[],...blocked?[blockedNote]:[]);
    active=true;
    mode="bili";
    stageEl.classList.add("on");
    stageEl.style.visibility="visible";
    applySize();
    updUI();
    if(holder?.video.error){nativeError(holder);return false}
    return true;
  }

  async function loadSoloVideo(media) {
    const key=nativeKey(media);
    if(blocked?.key!==key)unblock();
    if(!key){loadVideo(media,false);return}
    const request=++soloRequest;
    openingPlayer=true;
    updUI();
    const source=await resolveNativeSource(media,false,"");
    if(request!==soloRequest)return;
    if(room.state.joined){openingPlayer=false;updUI();return}
    if(!source){block(key,()=>loadSoloVideo(media));showNative(null,media);return}
    const holder=newNativeVideo(media,source);
    const video=holder.video;
    holder.solo=true;
    // Kept apart from the element, which forgets both when its file changes.
    holder.sec=media.sec||0;
    holder.playing=true;
    video.controls=true;
    if(holder.sec)video.currentTime=holder.sec;
    if(showNative(holder,media))video.play().catch(()=>{});
  }

  qualityEl.addEventListener("change",()=>{
    try{localStorage.setItem(QUALITY_KEY,qualityEl.value)}catch{}
    cancelNativePending();
    if(nativeStage){nativeStage.played=null;refreshNativeVideo(nativeStage,qualityEl.value)}
  });

  async function loadRoomVideo(media) {
    const key=nativeKey(media);
    if(blocked?.key!==key)unblock();
    if(sitePlayerFor!==key)sitePlayerFor="";
    if(!key||sitePlayerFor){cancelNativePending();loadVideo(media,true);return}
    if(nativeStage?.key===key){
      currentMedia=media;
      if(nativeSourceExpired(nativeStage.source))refreshNativeVideo(nativeStage);
      else syncNativePlayback(nativeStage,media);
      updUI();
      return;
    }
    const revision=roomVideoKey;
    const source=nativePending?.key===key?nativePending.source:await resolveNativeSource(media);
    if(roomVideoKey!==revision||!room.state.joined)return;
    if(!source?.src){
      cancelNativePending();
      block(key,()=>{if(room.state.video)loadRoomVideo(room.state.video)});
      showNative(null,media);
      return;
    }
    let holder;
    if(nativePending?.key===key){
      holder=nativePending;
      nativePending=null;
      clearTimeout(nativePendingTimer);
    }else{
      cancelNativePending();
      holder=newNativeVideo(media,source);
    }
    if(showNative(holder,media))syncNativePlayback(holder,media);
  }

  function showSeekTime(sec) {
    const time=fmtSec(seekShown=sec);
    if(document.activeElement!==seekTime)seekTime.value=time;
    seekBar.setAttribute("aria-valuetext",time);
  }

  function updateSeekProgress() {
    if(seekRow.hidden||seekFrom!==null||seekBar.matches(":active"))return;
    const sec=Math.floor(roomPosition(room.state.video));
    const position=seekDuration?Math.min(sec,Number(seekBar.max)):sec;
    if(seekDuration)seekBar.value=String(position);
    showSeekTime(position);
  }

  function renderSeek() {
    seekRow.hidden=!seekSource;
    seekBar.disabled=seekDuration<=1;
    seekBar.max=String(Math.max(0,seekDuration-1));
    seekBar.setAttribute("aria-label",T("房间播放进度"));
    const paused=!!room.state.video?.paused;
    pauseBtn.classList.toggle("paused",paused);
    pauseBtn.title=T(paused?"继续播放（全房间）":"暂停（全房间）");
    pauseBtn.setAttribute("aria-label",pauseBtn.title);
    seekEnd.textContent=seekDuration?fmtSec(seekDuration):seekLookup?"…":T("时长不可用");
    updateSeekProgress();
  }

  async function loadSeekDuration() {
    if(!seekSource||seekDuration||seekLookup)return;
    if(seekSource.startsWith("youtube:")){
      if(youtubeDuration>1){
        seekDuration=youtubeDuration;
        renderSeek();
      }
      return;
    }
    const controller=new AbortController();
    seekLookup=controller;
    renderSeek();
    try {
      const response=await fetch("/bilibili/vod/"+seekSource,{signal:controller.signal});
      if(!response.ok)return;
      const {duration}=await response.json();
      if(seekLookup===controller&&Number.isInteger(duration)&&duration>0){
        seekDuration=Math.min(duration,36000);
      }
    } catch {} finally {
      if(seekLookup===controller){
        seekLookup=null;
        renderSeek();
      }
    }
  }

  function seekKey(media) {
    if(!media||media.type!=="vod")return "";
    if(media.provider==="youtube")return youtubeIsLive?"":"youtube:"+media.id;
    return media.bv+"/"+media.p;
  }

  function syncSeekSource(state) {
    const media=state.ready&&state.canControl&&state.video?.type==="vod"?state.video:null;
    const source=seekKey(media);
    if(source!==seekSource){
      seekLookup?.abort();
      seekLookup=null;
      seekSource=source;
      seekDuration=source.startsWith("youtube:")&&youtubeDuration>1?youtubeDuration:0;
      clearTimeout(seekSubmitTimer);
      seekSubmitTimer=0;
      seekFrom=null;
      if(source)loadSeekDuration();
    }else if(source.startsWith("youtube:")&&youtubeDuration>1&&seekDuration!==youtubeDuration){
      seekDuration=youtubeDuration;
    }
    renderSeek();
  }

  seekBar.addEventListener("input",()=>{
    if(seekBar.disabled)return;
    clearTimeout(seekSubmitTimer);
    seekSubmitTimer=0;
    seekFrom??=roomVideoKey;
    showSeekTime(Number(seekBar.value));
  });
  seekBar.addEventListener("change",()=>{
    if(seekBar.disabled||seekFrom===null)return;
    submitSeek(Number(seekBar.value),150);
  });
  function submitSeek(sec,wait){
    seekFrom??=roomVideoKey;
    sec=Math.max(0,Math.min(seekDuration>1?seekDuration-1:36000,sec));
    seekBar.value=String(seekGoal=sec);
    seekGoalAt=Date.now()+wait;
    showSeekTime(sec);
    clearTimeout(seekSubmitTimer);
    const key=seekFrom;
    seekSubmitTimer=setTimeout(()=>{
      seekSubmitTimer=0;
      seekFrom=null;
      const {ready,canControl,video}=room.state;
      if(ready&&canControl&&video?.type==="vod"&&key===roomVideoKey){
        const next=video.provider==="youtube"
          ? {type:"vod",provider:"youtube",id:video.id,sec,paused:!!video.paused}
          : {...video,sec,dm:false};
        room.set("video",next);
      }
    },wait);
  }
  // Several presses make one jump, sent once the last of them was a moment ago. The room
  // needs a moment to answer, so the next press goes on from where the last one led.
  seekRow.addEventListener("click",event=>{
    const step=Number(event.target.closest("[data-step]")?.dataset.step);
    if(step&&room.state.video)submitSeek((Date.now()-seekGoalAt<1200?seekGoal:Math.floor(roomPosition(room.state.video)))+step,400);
  });
  seekTime.addEventListener("focus",()=>{seekUnedited=seekTime.value;seekTime.select()});
  seekTime.addEventListener("keydown",event=>{
    if(event.key==="Escape"){event.stopPropagation();seekTime.value="";seekTime.blur()}
    else if(event.key==="Enter"&&!event.isComposing)seekTime.blur();
  });
  seekTime.addEventListener("blur",()=>{
    const text=seekTime.value.trim().replace(/：/g,":");
    if(text&&text!==seekUnedited){
      if(/^\d+(:\d{1,2}){0,2}$/.test(text)){submitSeek(parseSec(text),0);return}
      showToast("时间格式不正确，示例：1:23:45");
    }
    seekTime.value=fmtSec(seekShown);
  });
  // The position goes along, so everyone stops at and resumes from the same moment.
  pauseBtn.addEventListener("click",()=>{
    const {ready,canControl,video}=room.state;
    if(!ready||!canControl||video?.type!=="vod"||youtubeIsLive)return;
    const sec=roomPosition(video);
    room.set("video",video.provider==="youtube"
      ? {type:"vod",provider:"youtube",id:video.id,sec,paused:!video.paused}
      : {...video,sec,dm:false,paused:!video.paused});
  });
  for(const event of ["pointercancel","blur"]){
    seekBar.addEventListener(event,()=>{
      if(!seekSubmitTimer)seekFrom=null;
    });
  }
  setInterval(()=>{
    if(panel.classList.contains("open"))updateSeekProgress();
  },500);
  setInterval(()=>{
    const holder=nativeStage;
    if(!holder||holder.solo||!room.state.joined||!room.state.video)return;
    const activeMedia=nativeMedia(holder);
    const video=holder.video;
    if(!activeMedia||activeMedia.paused||video.paused||video.seeking||video.readyState<2)return;
    // A server or an address that is being changed places the video itself.
    if(holder.refreshing||holder.renewing||holder.moving||holder.next||holder.aligning)return;
    const duration=video.duration>0&&Number.isFinite(video.duration)?video.duration:holder.source.duration;
    const target=Math.min(duration,roomPosition(activeMedia));
    if(target>=duration){
      video.pause();
      if(!video.ended)video.currentTime=duration;
      return;
    }
    const now=performance.now(), late=target-video.currentTime;
    // Jumping forward uses up what is loaded, and a slow connection would only stop again.
    // So a small lag is made up for once some seconds more have arrived. Whoever wants it
    // sooner or closer can sync by hand.
    const need=Math.min(duration-.1,target+(late>0?5:.1));
    let loaded=false;
    for(let i=0;i<video.buffered.length;i++)if(video.buffered.start(i)<=target&&video.buffered.end(i)>=need)loaded=true;
    if(Math.abs(late)>(loaded?room.tolerance:2)&&now-nativeLastAutoSyncAt>5000){
      nativeLastAutoSyncAt=now;
      video.currentTime=target;
    }
  },1000);

  function loadVideo(media, shared) {
    soloRequest++;
    unblock();
    const previousNative=nativeStage;
    nativeStage=null;
    releaseNative(previousNative);
    stopCaptureOnly();
    const live=media.type==="live";
    const youtube=media.provider==="youtube";
    const ytId=youtubeIdOf(media);
    if(
      shared && youtube && active && mode==="bili" &&
      currentFrame?.dataset.youtubeId===ytId &&
      currentFrame.dataset.roomVideo==="vod" && !ejectedFallbackFrame &&
      ((!live && !youtubeIsLive && youtubeReady) || (live && youtubeIsLive))
    ){
      currentMedia=media;
      if(shared)currentFrame.dataset.roomVideo=media.type;
      if(live)youtubeIsLive=true;
      if(shared && !live && !youtubeIsLive && youtubeReady){
        youtubeAutoSeekAt=performance.now();
        sendYoutubeCommand(currentFrame,"seekTo",[Math.max(0,roomPosition(media)),true]);
        sendYoutubeCommand(currentFrame,media.paused?"pauseVideo":"playVideo");
      }
      openingPlayer=false;
      updUI();
      return;
    }
    resetYoutubeState();
    if(youtube&&live)youtubeIsLive=true;
    const douyu=live&&media.provider==="douyu";
    const qie=live&&media.provider==="qie";
    const huya=live&&media.provider==="huya";
    const cnEmbed=douyu||qie||huya;
    const sharedVod=shared&&!live;
    const appleMobile=/iPhone|iPad|iPod/.test(navigator.userAgent)||
      (/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1);
    const legacyMobileVod=sharedVod&&!youtube&&appleMobile;
    const android=/Android/.test(navigator.userAgent);
    const mobileVod=legacyMobileVod||(sharedVod&&!youtube&&android);
    const mobileDouyu=douyu&&(appleMobile||android);
    const mobileQie=qie&&(appleMobile||android);
    let player="https://player.bilibili.com/player.html";
    if(youtube){
      player=youtubeEmbedOrigin+"/embed/"+ytId;
    }else if(douyu){
      player=mobileDouyu?"https://m.douyu.com/"+media.room_id:sourceUrl(media)+"#js-player-video-first";
    }else if(qie){
      player=mobileQie?"https://m.qie.tv/"+media.room_id:"https://www.qie.tv/"+media.room_id;
    }else if(huya){
      player="https://liveshare.huya.com/iframe/"+encodeURIComponent(media.room_id);
    }else if(live)player=liveOrigin+"/blackboard/live/live-activity-player.html";
    // Bilibili's redirected player can leave the screen blank in iOS WebKit.
    else if(legacyMobileVod)player=liveOrigin+"/blackboard/html5mobileplayer.html";
    const src=new URL(player);
    if(youtube){
      const startSec=!live?Math.floor(shared?roomPosition(media):(media.sec||0)):0;
      const params={
        autoplay:live||shared&&!media.paused?1:0,
        controls:shared?0:1,
        rel:0,
        playsinline:1,
        iv_load_policy:3,
        enablejsapi:1
      };
      if(shared){
        params.disablekb=1;
        params.fs=0;
      }
      if(!live&&startSec>0)params.start=startSec;
      if(/^https?:$/.test(location.protocol))params.origin=location.origin;
      src.search=new URLSearchParams(params);
    }else if(!cnEmbed){
      const params=live ? {cid:media.room_id,enableCtrlUI:shared?0:1,enableAutoPlayTips:1,danmaku:0,entrance:0,recommend:0} :
        {isOutside:"true",bvid:media.bv,p:media.p,t:Math.floor(shared?roomPosition(media):media.sec),high_quality:1,
         danmaku:0,autoplay:media.paused?0:mobileVod?"true":shared?1:0,muted:0};
      // This player treats the presence of muted, including muted=0, as a mute request.
      if(legacyMobileVod)delete params.muted;
      src.search=new URLSearchParams(params);
    }
    const ifr = document.createElement("iframe");
    ifr.referrerPolicy = youtube ? "strict-origin-when-cross-origin" : "no-referrer";
    if(youtube){
      ifr.dataset.provider="youtube";
      ifr.dataset.youtubeId=ytId;
    }else if(douyu){
      ifr.dataset.provider="douyu";
      ifr.classList.toggle("douyu-compact",!mobileDouyu);
      ifr.setAttribute("sandbox","allow-scripts allow-same-origin");
    }else if(qie){
      ifr.dataset.provider="qie";
      ifr.setAttribute("sandbox","allow-scripts allow-same-origin");
    }else if(huya){
      ifr.dataset.provider="huya";
      ifr.setAttribute("sandbox","allow-scripts allow-same-origin");
    }
    ifr.setAttribute("scrolling", "no");
    ifr.setAttribute("frameborder", "no");
    // The Bilibili mobile player redirects from player.bilibili.com to www.bilibili.com.
    ifr.setAttribute("allow",youtube?
      "autoplay; encrypted-media; fullscreen; picture-in-picture":
      sharedVod?
      "autoplay https://player.bilibili.com https://www.bilibili.com; encrypted-media; fullscreen":
      "autoplay; encrypted-media; fullscreen");
    ifr.src = src.href;
    if(shared){ifr.dataset.roomVideo=media.type;ifr.tabIndex=-1;ifr.style.pointerEvents="none"}
    currentMedia=media;
    currentFrame=ifr;
    ejectedFallbackFrame=null;
    liveVolume=100;
    liveSoundAt=-Infinity;
    liveSoundRefused=0;
    if(youtube){
      ifr.addEventListener("load",()=>{
        if(currentFrame===ifr)startYoutubeListening(ifr);
      });
    }
    if(ejectVideoMuted&&!youtube){
      if(live&&!cnEmbed)ifr.addEventListener("load",()=>setBilibiliLiveVolume(ifr,12),{once:true});
      else if(shared&&!live){
        ejectedFallbackFrame=ifr;
        ifr.src="about:blank";
      }
    }
    openingPlayer=shared&&!live;
    liveNotice="";
    if(openingPlayer)ifr.addEventListener("load",()=>{
      if(currentFrame!==ifr)return;
      openingPlayer=false;
      updUI();
    },{once:true});
    scrEl.replaceChildren(ifr);

    active = true;
    mode = "bili";
    stageEl.classList.add("on");
    stageEl.style.visibility = "visible";
    applySize();
    updUI();
  }

  async function startCapture() {
    if(room.state.joined)return;
    cancelLiveLookup();
    updUI();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      showToast(location.protocol === "file:"
        ? "ローカル file:// では画面共有を使えません。HTTPS ページまたは localhost で開いてください"
        : "このブラウザは画面キャプチャに対応していません（PC版 Chrome / Edge 推奨）");
      return;
    }
    const wantAudio = !!capAudioChk.checked;
    let stream = null;
    try {
      const constraints = {
        video: { cursor: "never", frameRate: { ideal: 60, max: 60 } },
        audio: wantAudio ? { suppressLocalAudioPlayback: true, echoCancellation: false, noiseSuppression: false, autoGainControl: false } : false,
        selfBrowserSurface: "exclude",
        surfaceSwitching: "include",
        preferCurrentTab: false
      };
      try {
        stream = await navigator.mediaDevices.getDisplayMedia(constraints);
      } catch (err) {
        if (err && (err.name === "TypeError" || err.name === "OverconstrainedError")) {
          stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: wantAudio });
        } else {
          throw err;
        }
      }
    } catch (err) {
      if (err && (err.name === "NotAllowedError" || err.name === "AbortError")) return;
      showToast("このブラウザは画面キャプチャに対応していません（PC版 Chrome / Edge 推奨）");
      return;
    }
    if (!stream) return;
    if(room.state.joined){stream.getTracks().forEach(track=>track.stop());return}

    soloRequest++;
    unblock();
    releaseNative(nativeStage);
    nativeStage=null;
    stopCaptureOnly();
    savePrefs();
    capStream = stream;

    const v = document.createElement("video");
    v.autoplay = true;
    v.playsInline = true;
    v.classList.toggle("cover", capCoverChk.checked);
    const hasAudio = wantAudio && stream.getAudioTracks().length > 0;
    v.muted = !hasAudio;
    v.volume = (+capVolEl.value || 100) / 100;
    capVolRow.hidden = !hasAudio;
    v.srcObject = stream;
    capVid = v;

    scrEl.textContent = "";
    scrEl.appendChild(v);
    resetYoutubeState();
    currentFrame=null;
    currentMedia=null;
    ejectedFallbackFrame=null;
    openingPlayer=false;
    liveNotice="";
    v.play().catch(() => {});

    const vTrack = stream.getVideoTracks()[0];
    if (vTrack) {
      vTrack.addEventListener("ended", () => {
        if (capStream === stream) closeVideo(true);
      });
    }

    active = true;
    mode = "capture";
    stageEl.classList.add("on");
    stageEl.style.visibility = "visible";
    applySize();
    updUI();
    panel.classList.remove("open");
    vidBtn.setAttribute("aria-expanded", "false");
    showToast("ステージの大型スクリーンに投影しました！元タブで「ウェブ全画面」にすると最適です");
  }

  function closeVideo(fromCaptureEnd, silent=false) {
    soloRequest++;
    unblock();
    const previousNative=nativeStage;
    nativeStage=null;
    releaseNative(previousNative);
    const wasCap = mode === "capture";
    stopCaptureOnly();
    resetYoutubeState();
    active = false;
    mode = "";
    currentFrame=null;
    currentMedia=null;
    ejectedFallbackFrame=null;
    openingPlayer=false;
    liveNotice="";
    scrEl.textContent = "";
    stageEl.classList.remove("on");
    if (window.__setBili3D) window.__setBili3D(false, false, void 0, void 0, false, false);
    updUI();
    if(!silent)showToast((fromCaptureEnd || wasCap) ? "画面キャプチャを終了しました" : "背景動画を閉じました");
  }

  function hideVideoPanel() {
    panel.classList.remove("open");
    vidBtn.setAttribute("aria-expanded", "false");
  }

  // The time of a video would run while everybody is still loading it, and all began late.
  // So it is first shown standing still, for everybody to load. Once whoever chose it has
  // enough, or after a few seconds at the latest, all begin at the same moment.
  let opening=null;
  function openRoomVideo(media) {
    const key=media?.type==="vod"&&nativeKey(media);
    opening=null;
    // Another place in the same video is like seeking.
    if(!key||nativeStage?.key===key)return room.set("video",media);
    const before=roomVideoKey;
    if(!room.set("video",{...media,paused:true}))return false;
    const mine=opening={};
    (async()=>{
      const here=()=>{const now=room.state.video;return roomVideoKey!==before&&now?.paused&&nativeKey(now)===key&&now.sec===(media.sec||0)};
      await until(()=>opening!==mine||here(),4000);
      const shown=roomVideoKey, stays=()=>opening===mine&&room.state.ready&&here()&&roomVideoKey===shown;
      if(!stays())return;
      showToast("正在缓冲，完成后自动开始");
      await until(()=>{
        if(!stays())return true;
        // The player of the site loads by itself and cannot be asked.
        if(!nativeStage)return !!currentFrame&&nativeKey(currentMedia)===key;
        const {video}=nativeStage, at=video.currentTime;
        if(nativeStage.key!==key||video.seeking||video.readyState<3)return false;
        for(let i=0;i<video.buffered.length;i++)if(video.buffered.start(i)<=at+.1&&video.buffered.end(i)>=Math.min(at+2,video.duration-.2))return true;
        return video.readyState>3;
      },6000);
      if(!stays())return;
      opening=null;
      room.set("video",{...media,delay:600});
    })();
    return true;
  }

  async function requestVideo() {
    const state=room.state;
    if((state.joined&&!state.canControl)||liveLookup)return;
    let media=parseVideoSource(inp.value);
    if(!media){
      showToast("请输入 B 站、YouTube、企鹅体育、虎牙或斗鱼链接");
      inp.focus();
      return;
    }
    if(media.provider==="douyu"&&state.joined&&!state.douyu){
      showToast("当前联机服务器还不支持斗鱼直播");
      return;
    }
    if(media.provider==="qie"&&state.joined&&!state.qie){
      showToast("当前联机服务器还不支持企鹅体育直播");
      return;
    }
    if(media.provider==="huya"&&state.joined&&!state.huya){
      showToast("当前联机服务器还不支持虎牙直播");
      return;
    }
    if(media.provider==="youtube"&&state.joined&&!state.youtube){
      showToast("当前联机服务器还不支持 YouTube");
      return;
    }
    if(media.publicId){
      const controller=new AbortController();
      const lookup={controller,joined:state.joined};
      liveLookup=lookup;
      updUI();
      const roomId=await resolveLiveRoom(media,controller);
      if(liveLookup!==lookup)return;
      liveLookup=null;
      updUI();
      if(!roomId){
        showToast(media.provider==="qie"?"未找到企鹅体育房间，请试试带房间号的链接":"未找到斗鱼房间，请试试带房间号的链接");
        return;
      }
      const {publicId,...resolved}=media;
      media={...resolved,room_id:roomId};
    }
    if(media.type==="vod"&&state.joined){
      const start=syncTimeIn.value.trim();
      if(start)media.sec=parseSec(start);
      else if(nativeStage?.key===nativeKey(media)&&nativeStage.video.ended)media.sec=0;
    }
    savePrefs();
    if(state.joined){
      if(openRoomVideo(media)){
        if(media.type==="vod")syncTimeIn.value="";
        hideVideoPanel();
      }
      return;
    }
    hideVideoPanel();
    await loadSoloVideo(media);
    if(media.type==="vod"&&!nativeStage&&currentFrame){
      showToast(media.provider==="youtube"
        ? "已将 YouTube 视频加载到舞台背景板，点击画面播放即可！"
        : "背景スクリーンに動画を読み込みました！再生ボタンを押してください");
    }
  }

  function syncVideo(state) {
    if(liveLookup && (state.joined!==liveLookup.joined || (state.joined&&!state.canControl))){
      cancelLiveLookup();
    }
    if(state.joined&&!wasInRoom){
      soloDraft=inp.value;
      soloVideo=currentMedia;
      wasInRoom=true;
      if(active)closeVideo(false,true);
    }
    if(!state.joined&&wasInRoom){
      wasInRoom=false;
      soloVideo=null;
      roomVideoKey=undefined;
      inp.value=soloDraft;
      syncTimeIn.value="";
      clearTimeout(roomVideoTimer);
      if(active)closeVideo(false,true);
    }
    if(state.ready){
      const media=state.video;
      // Only the host may bring in solo playback on entry. Other controllers
      // join the current stream and change it only through an explicit action.
      if(state.host&&!media&&soloVideo)openRoomVideo(soloVideo);
      soloVideo=null;
      const key=media ? JSON.stringify(media) : null;
      if(key!==roomVideoKey){
        // A later video selection supersedes unfinished lookups on both
        // controllers. Song-only updates must leave a draft URL untouched.
        cancelLiveLookup();
        if(media)inp.value=sourceUrl(media);
        else if(!state.host||roomVideoKey!==undefined)inp.value="";
        syncTimeIn.value="";
        roomVideoKey=key;
        clearTimeout(roomVideoTimer);
        if(!media){
          if(active)closeVideo(false,true);
        }else{
          // Recheck scheduled starts as the room clock converges.
          const play=()=>{
            if(roomVideoKey!==key)return;
            const delay=media.at-room.now();
            if(delay>0)roomVideoTimer=setTimeout(play,Math.min(250,Math.ceil(delay)));
            else loadRoomVideo(media);
          };
          play();
        }
      }
    }
    updUI();
  }

  function activateYoutubeSound(media) {
    if (!currentFrame || !youtubeReady) return false;
    sendYoutubeCommand(currentFrame, "unMute");
    sendYoutubeCommand(
      currentFrame,
      "setVolume",
      [ejectVideoMuted ? Math.round((liveVolume || 100) * .15) : (liveVolume || 100)]
    );
    if (room.state.joined && media.type === "vod" && !youtubeIsLive) {
      youtubeAutoSeekAt = performance.now();
      sendYoutubeCommand(currentFrame, "seekTo", [Math.max(0, roomPosition(media)), true]);
    }
    sendYoutubeCommand(currentFrame, room.state.joined && media.paused ? "pauseVideo" : "playVideo");
    liveNotice = "";
    updUI();
    return true;
  }

  for (const gesture of ["pointerdown", "keydown"]) {
    window.addEventListener(gesture, () => {
      if (
        active && mode === "bili" && currentFrame?.dataset.roomVideo &&
        currentMedia?.provider === "youtube" && (liveNotice === "muted" || liveNotice === "blocked")
      ) {
        activateYoutubeSound(room.state.video || currentMedia);
      }
    }, { passive: true });
  }

  // The room number of a Bilibili live on the screen, for the tempo detector.
  const isBiliLive = media => media?.type === "live" && !["douyu", "qie", "huya", "youtube"].includes(media.provider);
  // The files automatic BPM can read the sound from: the one that plays, and a small version. Both from
  // the server that plays, as that one works. Not every server has both, so later tries go on to others.
  window.__stageVideoFile = async (tries=0) => {
    const holder=nativeStage,media=holder&&nativeMedia(holder);
    if(!media)return null;
    const {source}=holder, code=holder.solo?"":room.code, here=new URL(source.src).host;
    const ask=quality=>resolveNativeSource(media,tries>0,code,quality);
    const place=found=>{
      const all=found?.srcs||[found?.src], same=all.find(src=>src&&new URL(src).host===here);
      return tries<2&&same||all[tries%all.length];
    };
    const playing=place(nativeSourceExpired(source)?await ask(source.quality):source);
    return {small:source.quality==="360"?playing:place(await ask("360")),playing};
  };
  window.__biliLiveRoom = () => active && mode === "bili" && isBiliLive(currentMedia) ? String(currentMedia.room_id) : "";
  const roomBiliLive = () => active && mode === "bili" && !!currentFrame?.dataset.roomVideo && isBiliLive(currentMedia);

  // Has to run inside a press: the browser decides by that whether sound may start.
  function activateBiliLiveSound() {
    liveSoundAt = performance.now();
    commandBiliLive("play", true);
    setBilibiliLiveVolume(currentFrame, ejectVideoMuted ? Math.round(liveVolume * .15) : liveVolume);
    liveNotice = "";
    updUI();
  }
  // Any press will do, unless this browser has shown it wants one on the player.
  for (const press of ["touchend", "click", "keydown"]) {
    window.addEventListener(press, () => {
      if (liveSoundRefused < 2 && !ejectVideoMuted && roomBiliLive() && lacksSound()) activateBiliLiveSound();
    }, { capture: true, passive: true });
  }

  // A press on the player itself is only visible here as lost focus. Its own prompt takes
  // the mute off without always saying so.
  window.addEventListener("blur", () => setTimeout(() => {
    if (document.activeElement !== currentFrame || !roomBiliLive() || !lacksSound() || ejectVideoMuted) return;
    currentFrame.blur();
    window.focus();
    setTimeout(() => { if (roomBiliLive() && lacksSound() && !ejectVideoMuted) activateBiliLiveSound(); }, 600);
  }, 150));

  // Loads the player again on this device only, at the room's position or, alone,
  // at the present one. It also goes back from Bilibili's own player to playing directly.
  function reloadVideo() {
    const joined=room.state.joined, media=joined?room.state.video:currentMedia;
    if(!media||(joined&&media.at>room.now()))return;
    const part=nativeKey(media);
    sitePlayerFor="";
    if(part)for(const quality of ["1080","720","360"])nativeSources.delete(part+"@"+quality);
    if(nativeStage&&nativeMedia(nativeStage)){
      // A press may start sound that the browser refused before.
      if(!ejectVideoMuted){nativeStage.video.muted=false;nativeStage.silenced=false}
      refreshNativeVideo(nativeStage,qualityEl.value,true);
      return;
    }
    if(media.provider==="youtube"&&currentFrame)currentFrame.dataset.youtubeId="";
    if(joined)loadRoomVideo(media);
    else loadSoloVideo(media.type==="vod"&&youtubeTime>0?{...media,sec:Math.floor(youtubeTime)}:media);
  }
  // The press that brought sound back should not also reload the video.
  let soundPress=0;
  reloadBtn.addEventListener("pointerdown",()=>{if(lacksSound())soundPress=performance.now()});
  reloadBtn.addEventListener("click",()=>{
    const forSound=performance.now()-soundPress<1000||lacksSound();
    soundPress=0;
    if(!forSound)reloadVideo();
    else if(roomBiliLive()&&lacksSound())activateBiliLiveSound();
    else if(lacksSound()&&currentMedia?.provider!=="youtube")reloadVideo();
  });

  syncCatchBtn.addEventListener("pointerdown",()=>{if(nativeStage?.silenced||roomBiliLive()&&lacksSound())soundPress=performance.now()});
  syncCatchBtn.addEventListener("click", () => {
    if(room.state.joined&&!room.state.canControl)return;
    if(performance.now()-soundPress<1000){soundPress=0;return}
    const media=room.state.joined?room.state.video:currentMedia;
    if(!media)return;
    if(liveNotice==="muted"||liveNotice==="blocked"){
      if(media.provider==="youtube"){
        if(!activateYoutubeSound(media))loadVideo(media,room.state.joined);
        return;
      }
      if(media.type==="live"){
        activateBiliLiveSound();
        return;
      }
    }
    reloadVideo();
  });

  window.addEventListener("roommediachange",event=>syncVideo(event.detail));
  window.addEventListener("message",event=>{
    if(
      youtubeMessageOrigins.has(event.origin) &&
      event.source===currentFrame?.contentWindow &&
      currentMedia?.provider==="youtube"
    ){
      let data=event.data;
      if(typeof data==="string"){
        try{data=JSON.parse(data)}catch{return}
      }
      if(!data||typeof data!=="object")return;
      const firstReady=!youtubeReady;
      youtubeReady=true;
      clearInterval(youtubeListenTimer);
      youtubeListenTimer=0;
      if(firstReady&&ejectVideoMuted){
        sendYoutubeCommand(currentFrame,"setVolume",[Math.round(liveVolume*.15)]);
      }
      if(data.event==="onError"){
        if([101,150,153].includes(Number(data.info))){
          openingPlayer=false;
          liveNotice="embed_blocked";
          showToast("该 YouTube 视频限制站外嵌入，请点击「在 YouTube 打开」");
          updUI();
        }
        return;
      }
      const info=data.info;
      if(info&&typeof info==="object"){
        if(typeof info.videoData?.title==="string"&&info.videoData.title.trim()){
          youtubeTitle=info.videoData.title.trim();
        }
        if(info.videoData?.isLive===true&&info.videoData?.isUpcoming!==true){
          youtubeIsLive=true;
          const ytId=currentFrame.dataset.youtubeId;
          if(
            ytId && room.state.ready && room.state.canControl &&
            room.state.video?.provider==="youtube" && room.state.video?.type==="vod" &&
            room.state.video?.id===ytId && !youtubePromotedLiveIds.has(ytId)
          ){
            youtubePromotedLiveIds.add(ytId);
            room.set("video",{type:"live",provider:"youtube",room_id:ytId});
          }
        }
        if(!youtubeIsLive&&Number.isFinite(info.duration)&&info.duration>1){
          youtubeDuration=Math.min(Math.floor(info.duration),36000);
        }
        if(Number.isFinite(info.currentTime))youtubeTime=info.currentTime;
        if(Number.isFinite(info.volume)&&!ejectVideoMuted&&info.volume>0){
          liveVolume=Math.max(0,Math.min(100,Math.round(info.volume)));
        }
        if(info.muted===true&&liveNotice!=="embed_blocked")liveNotice="muted";
        else if(info.muted===false&&liveNotice==="muted")liveNotice="";
        if(currentFrame.dataset.roomVideo&&currentMedia.paused){
          openingPlayer=false;
          if(info.playerState===1)sendYoutubeCommand(currentFrame,"pauseVideo");
        }else if(currentFrame.dataset.roomVideo){
          if(info.playerState===1){
            openingPlayer=false;
            if(liveNotice==="blocked")liveNotice=info.muted?"muted":"";
            if(currentMedia.type==="vod"&&!youtubeIsLive&&Number.isFinite(info.currentTime)){
              const target=roomPosition(currentMedia);
              if(
                (!youtubeDuration||target<youtubeDuration-1) &&
                Math.abs(info.currentTime-target)>2.5 &&
                performance.now()-youtubeAutoSeekAt>4000
              ){
                youtubeAutoSeekAt=performance.now();
                sendYoutubeCommand(currentFrame,"seekTo",[target,true]);
              }
            }
          }else if(info.playerState===-1||info.playerState===5){
            if(performance.now()-youtubePlayRetryAt>2000){
              youtubePlayRetryAt=performance.now();
              sendYoutubeCommand(currentFrame,"playVideo");
            }else if(!liveNotice){
              openingPlayer=false;
              liveNotice="blocked";
            }
          }else if(
            info.playerState===2 && currentMedia.type==="vod" && !youtubeIsLive &&
            (!youtubeDuration||roomPosition(currentMedia)<youtubeDuration-1) &&
            performance.now()-youtubeAutoSeekAt>2500 && !liveNotice
          ){
            openingPlayer=false;
            liveNotice="blocked";
          }
        }
        updUI();
      }
      return;
    }
    if(event.origin!==liveOrigin||event.source!==currentFrame?.contentWindow||currentMedia?.type!=="live"||
       ["douyu","qie","huya"].includes(currentMedia.provider)||
       typeof event.data!=="string"||!event.data.startsWith("playerOperation-"))return;
    let message;
    try{message=JSON.parse(event.data.slice("playerOperation-".length))}catch{return}
    if(message?.type==="MutePlay"){
      liveNotice="muted";
      if(roomBiliLive()&&!liveSoundRefused)showToast("浏览器拦住了声音，点一下屏幕即可恢复");
    }
    else if(message?.type==="NotAutoPlay")liveNotice="blocked";
    else if(message?.type==="liveStateChange"&&message.value?.status===0)liveNotice="offline";
    else if(message?.type==="paused"&&roomBiliLive()&&performance.now()-liveSoundAt<2500){
      // The browser stopped the player instead of letting it sound. Picture first:
      // started again, it falls back to playing silently and says so.
      liveSoundAt=-Infinity;
      liveSoundRefused++;
      liveNotice="blocked";
      commandBiliLive("play",false);
      commandBiliLive("play",true);
      showToast("请点直播画面上的「点击取消静音」");
    }
    else if(message?.type==="playing"&&liveNotice!=="muted"){
      liveNotice="";
      // The player remembers its volume from other visits, and being thrown out turns it
      // down. A room hides its controls, so it always starts at full volume there. Alone,
      // only the player's own 90 is raised, never what somebody chose.
      const kept=message.value?.volume, frame=currentFrame;
      if(kept&&!ejectVideoMuted&&(roomBiliLive()?kept.disabled||kept.value!==100:kept.value===90&&!kept.disabled)){
        // Silenced by the browser looks the same at first; its notice follows shortly.
        setTimeout(()=>{
          if(currentFrame!==frame||lacksSound()||ejectVideoMuted)return;
          liveSoundAt=performance.now();
          setBilibiliLiveVolume(frame,liveVolume);
        },600);
      }
    }
    else if(message?.type==="volumeChange"&&Number.isFinite(message.value?.value)&&!message.value.disabled){
      if(!ejectVideoMuted)liveVolume=Math.max(0,Math.min(100,message.value.value));
      if(message.value.value>0)liveNotice="";
    }
    else return;
    updUI();
  });
  loadBtn.addEventListener("click",requestVideo);
  capBtn.addEventListener("click", startCapture);
  inp.addEventListener("input",()=>{
    cancelLiveLookup();
    updUI();
  });
  for(const input of [inp,syncTimeIn])input.addEventListener("keydown",e=>{
    if(e.key==="Enter"){e.preventDefault();requestVideo()}
  });
  closeBtn.addEventListener("click",()=>{
    cancelLiveLookup();
    updUI();
    if(!room.state.joined)closeVideo(false);
    else if(room.state.canControl)room.set("video",null);
  });

  hideChk.addEventListener("change", () => {
    savePrefs();
    if (active) applySize();
  });
  for (const [, box] of setParts) box.addEventListener("change", () => {
    savePrefs();
    if (active) applySize();
  });
  // The page itself says what is shown at first.
  $("showReset").addEventListener("click", () => {
    for (const [, box] of setParts) box.checked = box.defaultChecked;
    savePrefs();
    if (active) applySize();
  });
  capAudioChk.addEventListener("change", savePrefs);
  capCoverChk.addEventListener("change", () => {
    savePrefs();
    if (capVid) capVid.classList.toggle("cover", capCoverChk.checked);
  });
  capVolEl.addEventListener("input", () => {
    capVolV.textContent = capVolEl.value + "%";
    if (capVid && !capVid.muted) capVid.volume = ((+capVolEl.value || 0) / 100) * (ejectVideoMuted ? 0.14 : 1);
  });
  capVolEl.addEventListener("change", savePrefs);
  sizeEl.addEventListener("input", applySize);
  sizeEl.addEventListener("change", savePrefs);
  yEl.addEventListener("input", applySize);
  yEl.addEventListener("change", savePrefs);

  // Mutual exclusion with BGM / Settings / Room panels
  vidBtn.addEventListener("click", () => {
    if(room.state.joined&&!room.state.canControl)return;
    const open = panel.classList.toggle("open");
    vidBtn.setAttribute("aria-expanded", open);
    if (open) {
      loadSeekDuration();
      $("panel").classList.remove("open");
      $("setBtn").setAttribute("aria-expanded", "false");
      $("bgmPanel").classList.remove("open");
      $("bgmBtn").setAttribute("aria-expanded", "false");
      $("roomPanel").classList.remove("open");
    }
  });
  ["setBtn", "bgmBtn", "roomBtn", "hudBtn"].forEach(id => {
    const el = $(id);
    if (el) el.addEventListener("click", () => {
      panel.classList.remove("open");
      vidBtn.setAttribute("aria-expanded", "false");
    });
  });

  window.__getEventTitle = () => {
    if (active && mode === "bili" && currentMedia) {
      if (currentMedia.provider === "youtube") {
        if (youtubeTitle) return youtubeTitle;
        return currentMedia.type === "live" || youtubeIsLive
          ? ("YouTube Live #" + youtubeIdOf(currentMedia))
          : ("YouTube Video（" + currentMedia.id + "）");
      }
      const source=currentMedia.provider==="douyu"?"Douyu":currentMedia.provider==="qie"?"Qie Sports":currentMedia.provider==="huya"?"Huya":"Bilibili";
      return currentMedia.type === "live"
        ? (source + " Live #" + currentMedia.room_id)
        : ("THE IDOLM@STER Special LIVE（" + currentMedia.bv + (currentMedia.p > 1 ? " P" + currentMedia.p : "") + "）");
    }
    const capTitle = active && mode === "capture" ? readableCaptureLabel() : "";
    if (capTitle) return capTitle;
    const bgmTitle = window.__getBgmTitle ? window.__getBgmTitle() : "";
    if (bgmTitle) return "THE IDOLM@STER Special LIVE「" + bgmTitle + "」";
    return "THE IDOLM@STER Special LIVE";
  };
  window.__resolveEventTitle = async () => {
    if (active && mode === "bili" && currentMedia) return fetchMediaTitle(currentMedia);
    return "";
  };

  function commandBiliLive(type, value, frame = currentFrame) {
    frame?.contentWindow?.postMessage("setPlayer-" + JSON.stringify({ type, value }), liveOrigin);
  }
  function setBilibiliLiveVolume(frame, volume) {
    commandBiliLive("changeVolume", { volume }, frame);
  }

  window.__setEjectMuteVideo = muted => {
    const next = Boolean(muted);
    if (ejectVideoMuted === next) return;
    ejectVideoMuted = next;
    if (capVid && !capVid.muted) {
      capVid.volume = ((+capVolEl.value || 0) / 100) * (next ? 0.14 : 1);
    }
    if (nativeStage) {
      updateNativePhotoAudio(nativeStage);
      if (!next && room.state.video) syncNativePlayback(nativeStage, room.state.video);
      return;
    }
    if (!active || mode !== "bili" || !currentMedia || !currentFrame) return;
    if (currentMedia.provider === "youtube") {
      if (youtubeReady) {
        sendYoutubeCommand(currentFrame, "setVolume", [next ? Math.round(liveVolume * .15) : liveVolume]);
      }
      return;
    }
    if (currentMedia.type === "live") {
      if (!["douyu","qie","huya"].includes(currentMedia.provider)) {
        setBilibiliLiveVolume(currentFrame, next ? Math.round(liveVolume * .15) : liveVolume);
      }
    } else if (room.state.joined) {
      if (next) {
        ejectedFallbackFrame = currentFrame;
        currentFrame.src = "about:blank";
      } else if (currentFrame === ejectedFallbackFrame && room.state.video) {
        ejectedFallbackFrame = null;
        loadRoomVideo(room.state.video);
      }
    }
  };
  window.addEventListener("langchange", () => {
    // Update the existing player in place. Reloading the source would reset playback.
    updUI();
    const toast = $("toast");
    if (videoToast && toast?.textContent === videoToast.msg) {
      videoToast.msg = toast.textContent = T(videoToast.key);
    }
  });
  syncVideo(room.state);
})();
