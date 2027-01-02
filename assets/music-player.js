(function(){
  const $ = id => document.getElementById(id);
  const T = s => (window.__T ? window.__T(s) : s);
  window.__I18N?.register?.({
    "该服务器暂不支持房间音乐同步": "このサーバーではルームの音楽を同期できません",
    "正在连接房间…": "ルームに接続中…",
    "等待房主或管理员选歌": "ホストまたは管理者の選曲を待っています",
    "歌曲加载失败": "曲を読み込めませんでした",
    "重试": "再試行",
    "加载中": "読み込み中",
    "正在演出": "上演中",
    "播放自己的 MP3，文件不会上传": "お手持ちのMP3を再生できます。ファイルはアップロードされません",
    "暂停": "一時停止",
    "播放方式": "再生方法",
    "单首": "1曲のみ",
    "单首循环": "1曲リピート",
    "顺序": "連続再生",
    "随机": "シャッフル"
  });
  const btn = $("bgmBtn"), panel = $("bgmPanel"), picker = $("bgmPicker"),
        selectBtn = $("bgmSel"), selectedLabel = $("bgmSelectedLabel"), options = $("bgmOptions"),
        localFiles = $("bgmLocalFiles"), transport = $("bgmTransport"),
        dirBtn = $("bgmDirBtn"), fileBtn = $("bgmFileBtn"),
        dirIn = $("bgmDirIn"), fileIn = $("bgmFileIn"),
        goBtn = $("bgmGo"), listenBtn = $("bgmListen"), statEl = $("bgmStat"), ctrlEl = $("bgmCtrl"),
        nowEl = $("bgmNow"), stateEl = $("bgmState"), coverEl = $("bgmCover"), seekEl = $("bgmSeek"), timeEl = $("bgmTime"),
        playBtn = $("bgmPlay"), re5Btn = $("bgmRe5"), stopBtn = $("bgmStop"),
        prevBtn = $("bgmPrev"), nextBtn = $("bgmNext"),
        volEl = $("bgmVol"), volV = $("bgmVolV"), modeBtn = $("bgmMode"),
        cdWrap = $("bgmCd"), cdSong = $("bgmCdSong"), cdNum = $("bgmCdNum"),
        cdCancel = $("bgmCdCancel"), audio = $("bgmAudio");

  const SILENT_WAV = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
  const tracks = window.concertCatalog.installedTracks(window.BGM_LIST);
  // The original concert edition has a music button of its own, and its controls stay in place.
  const edition = !!window.SITE_CONFIG?.concertPack;
  // Stage songs are chosen on the wall of covers, so the music page leaves them out.
  const onWall = track => !edition && window.concertCatalog.stageGroups([track]).length > 0;
  const showPanel = $("showPanel");
  const library = () => tracks.some(track => track.library); // See song-library.js.
  // A song with a show has more to fetch than its sound, and keeps to its page of covers.
  const isStaged = track => !!track?.show;
  let curTrack = null;
  let loadedKey = "";
  let blobUrl = "";
  let abortCtrl = null;
  let cdTimer = 0;
  let loadSeq = 0;
  let unlocked = false;
  let state = "idle"; // idle | loading | countdown (the last moment before a room starts together) | playing | paused | ended
  let loadPct = -1;
  let seeking = false;
  let seekDirty = false;
  let shownTracks = [];
  let selectedKey = "";
  let activeOption = -1;
  let roomJoined = false;
  let soloSelection = "";
  let mode = "once", soloMode = mode; // What follows a song: nothing, itself, the next of its page, or any other.
  let from = ""; // The series that was listed when a song of the library was chosen. Without one, all of them.
  let heard = new Set(); // At random nothing comes twice before everything was on.
  let trail = [], place = -1; // What was on one after the other, and where in it the present song is.
  let askedAt = -1; // The revision of the room at which the next song was asked for.
  let entrySong = null;
  let roomSong = null;
  let roomSongKey = "";
  let pendingRoomSong = null;
  let playAttempt = null;
  let needsGesture = false;
  let roomLoadError = false;
  let localLoadError = false;
  let ejectMuted = false;
  let loading = null; // The show that is being fetched, or the song this page has chosen for its room.
  const syncBgmVol = () => { audio.volume = (Number(volEl.value) / 100) * (ejectMuted ? 0.14 : 1); };

  const roomState = () => window.RoomMedia?.state;
  const roomClock = () => window.RoomMedia?.now() ?? Date.now();
  const canControl = () => !roomJoined || (roomState()?.ready && roomState()?.canControl);

  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  function unlockAudio(primeEl) {
    if (unlocked || !primeEl) return;
    unlocked = true;
    try {
      audio.muted = true;
      audio.src = SILENT_WAV;
      const p = audio.play();
      if (p && p.then) p.then(() => {
        if (audio.src === SILENT_WAV) audio.pause();
        audio.muted = false;
      }).catch(() => { audio.muted = false; });
      else audio.muted = false;
    } catch { audio.muted = false; }
  }

  function showTime(now, length) {
    const text = fmtTime(now) + " / " + fmtTime(length);
    if (timeEl.textContent !== text) timeEl.textContent = text;
    // Some digits are narrower than others. It keeps the room of the widest, or the bar beside it would stir.
    timeEl.dataset.room = (fmtTime(length) + " / " + fmtTime(length)).replace(/\d/g, "0");
  }

  // The large button's icon goes with its word.
  function play(word, go = false) {
    const text = T(word);
    if (playBtn.textContent !== text) playBtn.textContent = playBtn.title = text; // Safari drops a click when the text under it is replaced.
    playBtn.classList.toggle("go", go);
  }

  // A song is on from the moment it is chosen until it is over or stopped.
  const isOn = () => !!loading || roomLoadError || state === "loading" || state === "countdown" || state === "playing" ||
    state === "paused" && (needsGesture || audio.currentTime > 0) || state === "ended" && roomJoined && goesOn(curTrack);
  const songOn = () => isOn() ? loading || curTrack : null;

  const MODES = {once: "单首", one: "单首循环", list: "顺序", random: "随机"};
  const modesOf = track => Object.keys(MODES).slice(0, onWall(track) ? 2 : 4); // A show is not followed by another.
  const modeOf = track => modesOf(track).includes(mode) ? mode : "once";
  const queueOf = track => track.library ? tracks.filter(item => item.library && (!from || item.library.series === from)) : shownTracks;
  // Whether another song follows by itself, and whether there is one to go on to by hand.
  const goesOn = track => modeOf(track) === "random" || modeOf(track) === "list" && hasNext(track);
  const hasNext = track => mode === "random" ? queueOf(track).length > 1 : queueOf(track).at(-1) !== track;
  function nextOf(track) {
    const queue = queueOf(track);
    if (mode !== "random") return queue[queue.indexOf(track) + 1];
    const ahead = trail[place] === track && trail[place + 1]; // After a way back.
    if (queue.includes(ahead)) return ahead;
    heard.add(track.key);
    let left = queue.filter(item => !heard.has(item.key));
    if (!left.length) {
      heard = new Set([track.key]);
      left = queue.filter(item => item !== track);
    }
    return left[Math.floor(Math.random() * left.length)] || track;
  }
  // At random the way back leads through what really was on.
  function previousOf(track) {
    const queue = queueOf(track), last = mode === "random" ? trail[trail[place] === track ? place - 1 : place] : queue[queue.indexOf(track) - 1];
    return queue.includes(last) ? last : null;
  }
  function setMode(next) {
    if (next !== mode) trail.splice(place + 1); // What lay ahead belonged to the other order.
    mode = next;
  }
  function remember(track) {
    if (onWall(track) || trail[place] === track) return;
    heard.add(track.key);
    if (trail[place - 1] === track) place--;
    else if (trail[place + 1] === track) place++;
    else trail.splice(++place, Infinity, track);
  }

  function stateText(staged) {
    if (roomLoadError) return T("歌曲加载失败");
    if (loading || state === "countdown" || roomJoined && state === "loading") return T("加载中");
    if (state === "loading") return T("読み込み中…") + (loadPct >= 0 ? " " + loadPct + "%" : "");
    // The large button says whether it plays, so a song of the library can name its singers here.
    const singers = curTrack?.library?.artists;
    if (singers?.length) return singers.join("、");
    if (state === "playing" || needsGesture) return T(staged ? "正在演出" : "再生中");
    return T("一時停止中");
  }

  function updStatusText() {
    if (state === "playing") play("暂停");
    else if (state === "paused") play("再開", true);
    else if (state === "ended") play("もう一度再生", true);
    if (curTrack && !cdWrap.hidden && cdWrap.classList.contains("show")) {
      cdSong.textContent = (loading || curTrack).title + " · " + T("加载中");
    }
    // What to do on the music page while nothing has been chosen there.
    const wait = roomJoined && !roomState()?.ready ? roomState()?.supported === false ? "该服务器暂不支持房间音乐同步" : "正在连接房间…"
      : !canControl() ? "等待房主或管理员选歌"
      : localLoadError ? "歌曲加载失败"
      : !shownTracks.length && !roomJoined ? "播放自己的 MP3，文件不会上传" : "";
    statEl.hidden = !wait || isOn() && !canControl();
    statEl.textContent = wait && T(wait);
    updateControls();
    window.dispatchEvent(new Event("nowplaying"));
  }

  // A selection can change while the previous song is still playing.
  // Do not animate the next performance until the active transport changes.
  const selectedTrack = () => tracks.find(track => track.key === selectedKey);
  function currentTrack() {
    const inUse = loadedKey && (state === "playing" || state === "countdown" || state === "paused" && audio.currentTime > 0 || !audio.paused);
    return (inUse || state === "loading") ? curTrack : selectedTrack();
  }
  window.practiceMusic = {
    get performance() { return currentTrack()?.performance; },
    // Start an installed song. False where somebody else chooses the music.
    start(file) {
      const track = tracks.find(item => item.file === file && (!roomJoined || item.shared));
      if (!track || !canControl()) return false;
      from = "";
      choose(track);
      document.querySelectorAll(".sheet.open").forEach(sheet => sheet.classList.remove("open"));
      loadSelected();
      return true;
    },
    // The songs kept on the server, once their list is there. A room may have been waiting for it.
    add(songs) {
      tracks.push(...songs);
      if (roomSong && songs.some(track => track.file === roomSong.file)) followRoomSong(roomSong);
      else updStatusText();
    },
    // One of them was tapped. Its page stays, and shows how far the loading is.
    play(track, series) {
      if (!canControl()) return;
      from = series;
      choose(track);
      loadSelected();
    },
    get from() { return from; },
    get control() { return canControl(); },
    get fetched() { return state === "loading" && !roomJoined ? Math.max(0, loadPct) : null; },
    stop() { if (canControl() && loadedKey) stopBtn.click(); },
    // The song that is on, and whether it was chosen on the wall of covers.
    get on() {
      const track = songOn();
      return track ? {track, staged: onWall(track)} : null;
    },
    // The stage show that belongs to the song in use: from its loading until it is stopped or over.
    get show() {
      const track = currentTrack();
      if (!track?.show) return null;
      const staged = state === "countdown" || state === "playing" || state === "loading" || state === "paused" && this.time > 0;
      return staged ? track : null;
    },
    // In a room everybody can fetch the show while the song still waits at its start.
    get upcoming() { return roomJoined && roomSong?.position === 0 && curTrack?.show ? curTrack : null; },
    // Stop leaves the audio element paused at zero. A pause elsewhere
    // holds the requested frame, including when the host is scrubbing.
    get idle() {
      if (!loadedKey || currentTrack()?.key !== loadedKey) return true;
      if (roomJoined && roomSong) {
        if (!roomSong.playing) return roomSong.position === 0;
        const elapsed = (roomClock() - roomSong.at) / 1000;
        return elapsed < 0 || (!roomSong.loop && roomSong.position + elapsed >= audio.duration);
      }
      return state === "loading" || state === "countdown" ||
        (audio.paused && (audio.currentTime === 0 || audio.ended));
    },
    get length() { return loadedKey && loadedKey === curTrack?.key && audio.duration || 0; },
    get held() { return state === "paused" && !needsGesture; },
    get time() {
      if (!loadedKey || currentTrack()?.key !== loadedKey || state === "countdown") return 0;
      // A guest can see the performance before granting sound playback.
      if (roomJoined && roomSong?.playing && (needsGesture || roomLoadError)) {
        const t = roomSong.position + Math.max(0, roomClock() - roomSong.at) / 1000;
        return roomSong.loop && audio.duration ? t % audio.duration : t;
      }
      return audio.currentTime;
    }
  };

  function updateControls() {
    if (edition) {
      const displayed = currentTrack();
      btn.textContent = displayed?.performance ? "♫ " + displayed.title : "BGM";
      btn.classList.toggle("playing", state === "playing");
    }
    btn.hidden = !edition;
    const editable = canControl(), song = songOn() || edition && loadedKey && curTrack || null;
    selectBtn.disabled = !editable || !shownTracks.length;
    picker.hidden = selectBtn.disabled;
    goBtn.hidden = selectBtn.disabled;
    goBtn.disabled = !shownTracks.some(track => track.key === selectedKey) || (!roomJoined && state === "loading");
    localFiles.hidden = roomJoined;
    // Members of a room have no use for an empty page.
    $("bgmOpen").hidden = roomJoined && !shownTracks.length && !library();
    if (selectBtn.disabled && !options.hidden) closePicker();
    cdCancel.hidden = !editable;

    const staged = !!song && onWall(song), home = song ? (staged ? showPanel : panel).querySelector(".tabp") : ctrlEl.parentElement;
    if (ctrlEl.hidden !== !song || ctrlEl.parentElement !== home) {
      // The card comes and goes above the list. Who has scrolled down keeps what is in view.
      const {scrollTop, scrollHeight} = home;
      ctrlEl.hidden = !song;
      if (ctrlEl.parentElement !== home) home.prepend(ctrlEl);
      if (scrollTop) home.scrollTop = scrollTop + home.scrollHeight - scrollHeight;
    }
    if (!song) return;
    const fetching = !!loading || state === "loading" || loadedKey !== song.key;
    ctrlEl.classList.toggle("fetching", fetching);
    nowEl.textContent = song.title;
    stateEl.textContent = stateText(staged);
    const picture = window.concertCatalog.coverUrl(song);
    if (coverEl.dataset.picture !== picture) {
      coverEl.dataset.picture = picture;
      coverEl.replaceChildren();
      if (picture) coverEl.append(Object.assign(new Image(), {alt: "", src: picture}));
    }
    transport.hidden = !editable;
    seekEl.disabled = !editable || fetching;
    playBtn.disabled = fetching;
    // A show is not left for another by a button: each has its stage and its people to load.
    re5Btn.hidden = !staged;
    re5Btn.disabled = fetching;
    prevBtn.hidden = staged;
    nextBtn.disabled = staged || !hasNext(song);
    if (fetching) {
      seekEl.value = 0;
      showTime(0, 0);
    }
    const how = modeOf(song), name = T(MODES[how]);
    modeBtn.dataset.mode = how;
    if (modeBtn.textContent !== name) modeBtn.textContent = name; // Safari drops a click when the text under it is replaced.
    modeBtn.setAttribute("aria-label", T("播放方式") + " " + name);
    listenBtn.hidden = !(roomJoined && roomSong?.playing && (needsGesture || roomLoadError));
    listenBtn.textContent = roomLoadError ? T("重试") : T("同步收听");
  }

  // Frees the view for a song that starts.
  function clearView() {
    for (const page of [panel, showPanel]) page.classList.remove("open");
    closePicker();
    btn.setAttribute("aria-expanded", "false");
  }
  const openPage = () => window.panels?.show(onWall(curTrack) ? "showPanel" : "bgmPanel");

  function closePicker(restoreFocus = false) {
    options.hidden = true;
    selectBtn.setAttribute("aria-expanded", "false");
    if (restoreFocus) selectBtn.focus();
  }

  function highlightOption(index) {
    if (!shownTracks.length) return;
    options.children[activeOption]?.classList.remove("active");
    activeOption = Math.max(0, Math.min(index, shownTracks.length - 1));
    const option = options.children[activeOption];
    option.classList.add("active");
    options.setAttribute("aria-activedescendant", option.id);
    option.scrollIntoView({ block: "nearest" });
  }

  function openPicker() {
    if (selectBtn.disabled) return;
    options.hidden = false;
    selectBtn.setAttribute("aria-expanded", "true");
    options.focus({ preventScroll: true });
    highlightOption(Math.max(0, shownTracks.findIndex(tr => tr.key === selectedKey)));
  }

  function labelPicker() {
    selectedLabel.textContent = shownTracks.find(track => track.key === selectedKey)?.title || T("曲を選択");
  }

  function choose(track) {
    if (!canControl() || !track) return;
    selectedKey = track.key;
    localLoadError = false;
    shownTracks.forEach((item, i) => options.children[i].setAttribute("aria-selected", String(item === track)));
    labelPicker();
    updStatusText();
  }

  function chooseOption(index) {
    choose(shownTracks[index]);
    closePicker(true);
  }

  function rebuildSelect(keepKey = selectedKey) {
    localLoadError = false;
    const available = roomJoined ? tracks.filter(track => track.shared) : tracks;
    shownTracks = available.filter(track => !onWall(track) && !track.library);
    selectedKey = available.some(tr => tr.key === keepKey) ? keepKey : "";
    if (!selectedKey) selectedKey = shownTracks.find(track => track.performance)?.key || "";
    if (!selectedKey && shownTracks.length === 1 && canControl()) selectedKey = shownTracks[0].key;
    labelPicker();
    options.replaceChildren();
    activeOption = -1;
    const fragment = document.createDocumentFragment();
    shownTracks.forEach((tr, idx) => {
      const option = document.createElement("div");
      option.id = "bgmOption-" + idx;
      option.className = "bgmOption";
      option.dataset.index = idx;
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(tr.key === selectedKey));
      const tempo = window.concertCatalog.tempoText(tr);
      option.textContent = tr.title + (tempo ? ` (${tempo})` : "");
      fragment.appendChild(option);
    });
    options.appendChild(fragment);
    if (!options.hidden) highlightOption(Math.max(0, shownTracks.findIndex(tr => tr.key === selectedKey)));
    updStatusText();
  }

  // Safari gives a pressed button no focus: the list would close as it loses its own, and the click open it again.
  selectBtn.addEventListener("mousedown", event => event.preventDefault());
  selectBtn.addEventListener("click", () => options.hidden ? openPicker() : closePicker());
  selectBtn.addEventListener("keydown", event => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    event.stopPropagation();
    openPicker();
  });
  let typeAhead = "", typeTime = 0;
  options.addEventListener("keydown", event => {
    event.stopPropagation();
    if (event.key === "Tab") return;
    const keys = { ArrowUp: activeOption - 1, ArrowDown: activeOption + 1, Home: 0, End: shownTracks.length - 1 };
    if (Object.hasOwn(keys, event.key)) highlightOption(keys[event.key]);
    else if (event.key === "Enter" || event.key === " ") chooseOption(activeOption);
    else if (event.key === "Escape") closePicker(true);
    else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = performance.now();
      typeAhead = (now - typeTime < 700 ? typeAhead : "") + event.key.toLocaleLowerCase();
      typeTime = now;
      const match = shownTracks.findIndex(tr => tr.title.toLocaleLowerCase().startsWith(typeAhead));
      if (match >= 0) highlightOption(match);
    } else return;
    event.preventDefault();
  });
  options.addEventListener("keyup", event => event.stopPropagation());
  options.addEventListener("mousedown", event => event.preventDefault());
  options.addEventListener("click", event => {
    const option = event.target.closest(".bgmOption");
    if (option) chooseOption(Number(option.dataset.index));
  });
  picker.addEventListener("focusout", event => {
    if (!picker.contains(event.relatedTarget)) closePicker();
  });
  document.addEventListener("pointerdown", event => {
    if (!options.hidden && !picker.contains(event.target)) closePicker();
  });

  const {trackUrl} = window.concertCatalog;
  const initialSong = new URLSearchParams(location.search).get("song");
  rebuildSelect(tracks.find(t => t.performance === initialSong)?.key);

  // 2. If served over local HTTP server (e.g. python3 -m http.server), auto-discover ./music/*.mp3 filenames from directory index (HTML listing only, zero audio bytes!)
  if (/^https?:$/.test(location.protocol) && /^(localhost|127\.0\.0\.1|192\.168\.|10\.)/.test(location.hostname)) {
    window.__mygoBackendProbe.then(() => window.__mygoBackend ? "" :
      fetch("./music/", { cache: "no-store" }).then(r => r.ok ? r.text() : "")
    ).then(html => {
      if (!html || !/<a\s/i.test(html)) return;
      const re = /href=["']([^"'?#]+\.mp3)["']/ig;
      let m, added = false;
      while ((m = re.exec(html))) {
        let fn = decodeURIComponent(m[1]).replace(/^.*\/+/, "");
        if (fn && !tracks.some(t => t.key === "dir:" + fn)) {
          const bm = fn.match(/(\d{2,3})\s*bpm/i);
          tracks.push({ key: "dir:" + fn, file: fn, title: fn.replace(/\.mp3$/i, ""), bpm: bm ? +bm[1] : null, fileObj: null });
          added = true;
        }
      }
      if (added) rebuildSelect();
    }).catch(() => {});
  }

  // 3. Local folder / MP3 file picker (stores File references only; zero bytes read until user clicks Load!)
  function onLocalFiles(fileList) {
    if (roomJoined || !fileList || !fileList.length) return;
    const mp3s = [...fileList].filter(f => /\.mp3$/i.test(f.name) || f.type === "audio/mpeg")
      .sort((a, b) => a.name.localeCompare(b.name));
    if (!mp3s.length) return;
    let firstNew = "";
    mp3s.forEach(f => {
      const key = "local:" + f.name + ":" + f.size;
      if (!firstNew) firstNew = key;
      if (!tracks.some(t => t.key === key)) {
        const bm = f.name.match(/(\d{2,3})\s*bpm/i);
        tracks.push({ key, file: f.name, title: f.name.replace(/\.mp3$/i, ""), bpm: bm ? +bm[1] : null, fileObj: f });
      }
    });
    rebuildSelect(firstNew);
  }
  dirBtn.addEventListener("click", () => dirIn.click());
  fileBtn.addEventListener("click", () => fileIn.click());
  dirIn.addEventListener("change", e => { onLocalFiles(e.target.files); dirIn.value = ""; });
  fileIn.addEventListener("change", e => { onLocalFiles(e.target.files); fileIn.value = ""; });

  function endLoading() {
    clearInterval(cdTimer);
    clearTimeout(cdTimer);
    cdWrap.classList.remove("show");
    loading = null;
  }

  function stopAll(resetLoaded) {
    loadSeq++;
    if (abortCtrl) { try { abortCtrl.abort(); } catch {} abortCtrl = null; }
    endLoading();
    try { audio.pause(); } catch {}
    try { if (audio.readyState > 0) audio.currentTime = 0; } catch {}
    if (resetLoaded) {
      // Never call removeAttribute("src") + audio.load() here: per HTML5 spec that queues an async error event that races with the next load!
      loadedKey = "";
      state = "idle";
    } else state = loadedKey ? "paused" : "idle";
    updStatusText();
  }

  function setTempo(tempo) {
    const bpmEl = $("bpm");
    if (!tempo || !bpmEl) return;
    // Calls go at half or double the pace where a song is faster or slower than they can be.
    while (tempo > 220) tempo /= 2;
    while (tempo < 80) tempo *= 2;
    bpmEl.value = Math.round(tempo);
    bpmEl.dispatchEvent(new Event("input"));
  }

  function applyBeat() {
    setTempo(curTrack?.tempi?.[0][1] || curTrack?.bpm);
    window.__resetBeat?.();
  }

  // A song may change its tempo on the way. Beats are counted from where the present one begins.
  let nextTempo = 0;
  function keepBeat() {
    clearTimeout(nextTempo);
    if (!loadedKey || !(curTrack?.performance || curTrack?.show) || audio.paused) return;
    const now = audio.currentTime, tempi = curTrack.tempi || [[0]];
    const [from, tempo] = tempi.filter(([start]) => start <= now).pop() || tempi[0], next = tempi.find(([start]) => start > now);
    setTempo(tempo);
    window.__resetBeat(now - from);
    if (next) nextTempo = setTimeout(keepBeat, (next[0] - now) * 1000 + 5);
  }
  for (const event of ["playing", "seeked"]) audio.addEventListener(event, keepBeat);

  // With after, only if nothing has changed in the room since that revision.
  function setRoomSong(track, position, playing, delay = 0, {waits = false, after} = {}) {
    if (!roomJoined || !canControl() || !track?.shared) return;
    sendRoomSong({file: track.file, position, playing, ...order(track), delay, ...waits && {loading: true}}, after);
  }
  const order = track => ({loop: modeOf(track) === "one", ...["list", "random"].includes(mode) && {mode}, ...track.library && from && {series: from}});
  const orderIn = song => song.mode || (song.loop ? "one" : "once");

  function sendRoomSong(song, after) {
    if (window.RoomMedia.set("song", song, after) && after === undefined) {
      pendingRoomSong = { ...song, at: roomClock() + (song.delay || 0), expires: performance.now() + 3000 };
    }
  }

  function songPending() {
    return pendingRoomSong && performance.now() < pendingRoomSong.expires ? pendingRoomSong : null;
  }

  const placeIn = song => song.position + (song.playing ? Math.max(0, (roomClock() - song.at) / 1000) : 0);
  const samePlace = (a, b) => { // In a loop the end lies beside the start.
    const length = audio.duration || Infinity, apart = Math.abs(placeIn(a) - placeIn(b)) % length;
    return Math.min(apart, length - apart) < .3;
  };

  let songMovedAt = -Infinity;
  function syncRoomPlayback(forceSeek = false) {
    const song = roomSong;
    // Only a start waits for its moment. A pause or stop a few milliseconds ahead of the clock here would be lost.
    if (!song || roomLoadError || song.loading || song.playing && roomClock() < song.at) return;
    let position = placeIn(song);
    const duration = audio.duration;
    const ended = song.playing && !song.loop && Number.isFinite(duration) && position >= duration;
    if (Number.isFinite(duration) && duration > 0) {
      position = song.loop ? position % duration : Math.min(position, duration);
    }
    // Not again and again on a device that is slow to start after a jump.
    const now = performance.now();
    if (audio.readyState > 0 && !seeking && (forceSeek || Math.abs(audio.currentTime - position) > window.RoomMedia.tolerance && now - songMovedAt > 5000)) {
      songMovedAt = now;
      audio.currentTime = position;
    }
    if (!song.playing || ended) {
      audio.pause();
      state = ended ? "ended" : "paused";
      if (ended) askForNext();
    } else if (audio.paused && !audio.ended && !needsGesture && !playAttempt) {
      const attempt = playAttempt = audio.play();
      attempt.then(() => {
        if (playAttempt !== attempt) return;
        playAttempt = null;
        needsGesture = false;
        syncRoomPlayback(true);
      }, error => {
        if (playAttempt !== attempt) return;
        playAttempt = null;
        needsGesture = error.name === "NotAllowedError";
        roomLoadError = !needsGesture;
        state = "paused";
        updStatusText();
      });
      return;
    } else if (!audio.paused) {
      state = "playing";
    }
    updStatusText();
  }

  // Whoever may choose asks for what comes next, and the server takes the first of them.
  function askForNext() {
    const {revision} = roomState();
    if (loading || askedAt === revision || !canControl() || !goesOn(curTrack)) return;
    askedAt = revision;
    startInRoom(nextOf(curTrack), revision);
  }

  function startRoomSchedule(song) {
    if (song.loading) { // It waits at its start until whoever chose it has loaded it.
      audio.pause();
      if (audio.readyState > 0) audio.currentTime = 0;
      state = "loading";
      updStatusText();
      return;
    }
    const wait = song.playing ? song.at - roomClock() : 0;
    if (wait > 0) {
      state = "countdown";
      if (song.position === 0 && isStaged(curTrack)) clearView(); // Going on after a pause is no reason to close a page.
      cdTimer = setTimeout(() => { if (roomSong === song) startRoomSchedule(song); }, wait);
      updStatusText();
      return;
    }
    if (song.playing && song.position === 0 && wait > -2000) applyBeat();
    syncRoomPlayback(true);
  }

  function followRoomSong(song, reload = false) {
    const track = tracks.find(item => item.shared && item.file === song?.file);
    if (loading !== track || song.playing) endLoading(); // Else whoever chose it is still loading it.
    playAttempt = null;
    needsGesture = false;
    roomLoadError = false;
    seeking = seekDirty = false;
    if (!track) {
      if (!canControl()) rebuildSelect("");
      stopAll(true);
      return;
    }
    if (track.performance && (song.playing || song.position > 0)) {
      window.requestConcertStage?.(track.performance, { auto: true });
    }
    if (loadedKey !== track.key || reload) {
      audio.pause();
      if (loadedKey !== track.key) rebuildSelect(track.key);
      loadedKey = track.key;
      state = "loading";
      loadPct = -1;
      audio.src = trackUrl(track);
      audio.load();
    } else if (!song.playing || song.at > roomClock()) {
      audio.pause();
    }
    curTrack = track;
    remember(track);
    audio.loop = song.loop;
    updStatusText();
    startRoomSchedule(song);
  }

  function onRoomMediaChange() {
    const room = roomState();
    const joined = !!room?.joined;
    if (joined !== roomJoined) {
      if (joined) {
        soloSelection = selectedKey;
        soloMode = mode;
        if (curTrack?.shared && !audio.paused && !audio.ended) {
          entrySong = { file: curTrack.file, position: audio.currentTime, playing: true, ...order(curTrack) };
        }
      } else {
        entrySong = null;
      }
      roomJoined = joined;
      roomSong = null;
      roomSongKey = "";
      pendingRoomSong = null;
      playAttempt = null;
      needsGesture = false;
      roomLoadError = false;
      stopAll(true);
      if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = ""; }
      audio.preload = joined ? "auto" : "none";
      mode = joined ? "once" : soloMode;
      audio.loop = false;
      closePicker();
      rebuildSelect(joined ? "" : soloSelection);
    }
    if (!room?.canControl || !room?.ready) pendingRoomSong = null;
    if (!roomJoined || !room?.ready) { updStatusText(); return; }
    if (entrySong) {
      const song = entrySong;
      entrySong = null;
      if (room.host && !room.song && room.revision === 0) sendRoomSong(song);
    }
    if (pendingRoomSong && room.song && ["file", "position", "playing", "loop", "mode", "series", "loading"].every(key =>
      pendingRoomSong[key] === room.song[key])) pendingRoomSong = null;
    const nextKey = room.song ? JSON.stringify(room.song) : "";
    if (nextKey === roomSongKey) { updStatusText(); return; }
    const before = roomSong;
    roomSong = room.song;
    roomSongKey = nextKey;
    if (roomSong && !songPending()) {
      setMode(orderIn(roomSong));
      from = roomSong.series || "";
    }
    // Nothing but the order was changed: it plays on without a jump.
    if (before?.playing && roomSong?.playing && before.file === roomSong.file && !roomLoadError && !needsGesture &&
        state === "playing" && samePlace(before, roomSong)) {
      audio.loop = roomSong.loop;
      updStatusText();
    } else followRoomSong(roomSong);
  }

  function playFromStart() {
    // Sync stage BPM (if specified) & beat phase right at song start!
    applyBeat();
    syncBgmVol();
    remember(curTrack);
    audio.loop = modeOf(curTrack) === "one";
    audio.currentTime = 0;
    const p = audio.play();
    state = "playing";
    updStatusText();
    if (p && p.catch) {
      p.catch(() => {
        state = "paused";
        updStatusText();
        openPage();
      });
    }
  }

  // A show has far more to fetch than its song, so how far it is stands over the whole view.
  // For a song its card says enough.
  function openLoading(track) {
    endLoading();
    loading = track;
    if (!isStaged(track)) return;
    clearView();
    cdSong.textContent = track.title + " · " + T("加载中");
    cdNum.textContent = "0%";
    cdWrap.classList.add("show");
    let shown = 0;
    cdTimer = setInterval(() => {
      shown = Math.max(shown, Math.floor((stageLoaded(track) * .75 + soundLoaded(track) * .25) * 100));
      cdNum.textContent = Math.min(99, shown) + "%";
    }, 60);
  }
  const stageLoaded = track => track.show ? window.stageShow?.loaded(track) ?? 1 : 1;
  const soundLoaded = track => roomJoined
    ? roomSong?.file === track.file && !roomSong.playing && loadedKey === track.key ? Math.min(1, audio.readyState / 3) : 0
    : loadedKey === track.key ? 1 : Math.max(0, loadPct) / 101;

  // True once the stage and the sound are ready, false if something else was started instead.
  async function allLoaded(track, seq) {
    const start = performance.now();
    while (seq === loadSeq && loading) {
      if (!isStaged(track) && performance.now() - start > 6000) return true; // Then the room does not wait any longer.
      if (soundLoaded(track) === 1 && (stageLoaded(track) === 1 || performance.now() - start > 60000)) return true; // Else the music alone.
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    return false;
  }

  async function startShow(seq) {
    try { audio.pause(); audio.currentTime = 0; } catch {}
    if (!loading) openLoading(curTrack);
    state = "loading";
    updStatusText();
    if (!await allLoaded(curTrack, seq)) return;
    endLoading();
    playFromStart();
  }

  // Everybody in the room fetches it first. It starts for all when whoever chose it is ready.
  async function startInRoom(track, after) {
    const seq = ++loadSeq, staged = isStaged(track);
    setRoomSong(track, 0, false, 0, {waits: !staged, after});
    openLoading(track);
    updStatusText();
    const ready = await allLoaded(track, seq);
    if (seq !== loadSeq) return;
    endLoading();
    if (ready) setRoomSong(track, 0, true, staged ? 1000 : 400, {after: after === undefined ? after : roomState().revision});
    updStatusText();
  }

  function assignAndWaitReady(seq, newSrc, oldBlobToRevoke) {
    return new Promise((resolve, reject) => {
      if (seq !== loadSeq) return reject(new Error("aborted"));
      let done = false;
      const cleanup = () => {
        audio.removeEventListener("canplaythrough", onOk);
        audio.removeEventListener("canplay", onOk);
        audio.removeEventListener("loadeddata", onLoaded);
        audio.removeEventListener("error", onErr);
      };
      const finish = () => {
        if (done) return;
        done = true;
        cleanup();
        if (oldBlobToRevoke) { try { URL.revokeObjectURL(oldBlobToRevoke); } catch {} }
        resolve();
      };
      const onOk = () => finish();
      const onLoaded = () => { if (audio.readyState >= 2) finish(); };
      const onErr = () => {
        if (done) return;
        // Ignore stale error events that do not belong to newSrc
        if (audio.src && audio.src.startsWith("data:")) return;
        done = true;
        cleanup();
        reject(new Error("audio_error"));
      };
      audio.src = newSrc;
      if (audio.readyState >= 3) { finish(); return; }
      audio.addEventListener("canplaythrough", onOk);
      audio.addEventListener("canplay", onOk);
      audio.addEventListener("loadeddata", onLoaded);
      audio.addEventListener("error", onErr);
      audio.load();
    });
  }

  // Fetches what is chosen and plays it. Only a show closes the page, to be seen.
  async function loadSelected() {
    const tr = selectedTrack();
    if (!tr || !canControl()) return;
    localLoadError = false;
    if (tr.performance) {
      window.requestConcertStage?.(tr.performance, { auto: true });
    }
    if (roomJoined) {
      unlockAudio(!loadedKey);
      startInRoom(tr);
      return;
    }

    const isAsyncFetch = !tr.fileObj && /^https?:$/.test(location.protocol);
    unlockAudio(isAsyncFetch || !!tr.fileObj); // Both have to wait before they can load.

    const begin = seq => isStaged(tr) ? startShow(seq) : playFromStart();

    // If this exact track is ALREADY loaded in memory, play it without re-downloading!
    if (loadedKey === tr.key && audio.src && !audio.src.startsWith("data:")) {
      curTrack = tr;
      begin(++loadSeq);
      return;
    }

    const prevBlob = blobUrl;
    blobUrl = "";
    stopAll(true);
    const seq = ++loadSeq;
    curTrack = tr;
    state = "loading";
    loadPct = -1;
    if (isStaged(tr)) openLoading(tr);
    updStatusText();

    try {
      if (tr.fileObj) {
        // Local File picked by user: ONLY this 1 selected File is turned into an ObjectURL and decoded!
        const file = await window.__liveSound.steady(tr.fileObj); // So that jumps land where they say.
        if (seq !== loadSeq) return;
        blobUrl = URL.createObjectURL(file);
        await assignAndWaitReady(seq, blobUrl, prevBlob);
      } else if (tr.library && isAsyncFetch && !window.__autoTempo?.on) {
        // The browser fetches it while it plays, and the server sends only what is soon needed.
        // The tempo detector would have to fetch it all once more, so with it the song comes whole, as below.
        audio.preload = "auto";
        await assignAndWaitReady(seq, trackUrl(tr), prevBlob);
      } else if (isAsyncFetch) {
        // HTTP / GitHub Pages: stream ONLY this 1 selected MP3 completely into memory Blob before it starts!
        abortCtrl = new AbortController();
        const url = trackUrl(tr);
        const resp = await fetch(url, { signal: abortCtrl.signal });
        if (!resp.ok) throw new Error("http_" + resp.status);
        const total = +(resp.headers.get("content-length") || 0);
        if (resp.body && resp.body.getReader) {
          const reader = resp.body.getReader();
          const chunks = [];
          let rec = 0;
          loadPct = 0;
          updStatusText();
          while (true) {
            const { done, value } = await reader.read();
            if (seq !== loadSeq) { try { reader.cancel(); } catch {} return; }
            if (done) break;
            chunks.push(value);
            rec += value.byteLength;
            if (total > 0) {
              loadPct = Math.min(99, Math.round(rec / total * 100));
              updStatusText();
            }
          }
          const blob = new Blob(chunks, { type: "audio/mpeg" });
          blobUrl = URL.createObjectURL(blob);
        } else {
          const blob = await resp.blob();
          if (seq !== loadSeq) return;
          blobUrl = URL.createObjectURL(blob);
        }
        abortCtrl = null;
        loadPct = 100;
        updStatusText();
        await assignAndWaitReady(seq, blobUrl, prevBlob);
      } else {
        // file:// direct open: prime & load ONLY the 1 selected MP3 directly without SILENT_WAV swap
        const localUrl = trackUrl(tr);
        await assignAndWaitReady(seq, localUrl, prevBlob);
        if (!unlocked) {
          unlocked = true;
          try {
            audio.muted = true;
            const p = audio.play();
            if (p && p.then) p.then(() => { if (state !== "playing") { audio.pause(); audio.currentTime = 0; } audio.muted = false; }).catch(() => { audio.muted = false; });
            else audio.muted = false;
          } catch { audio.muted = false; }
        }
      }

      if (seq !== loadSeq) return;
      loadedKey = tr.key;
      begin(seq);
    } catch (err) {
      if (seq !== loadSeq) return;
      localLoadError = true;
      stopAll(true);
      window.__toast?.(T("歌曲加载失败"));
    }
  }

  goBtn.addEventListener("click", loadSelected);
  const retryRoomAudio = () => {
    if (!roomJoined || !roomSong?.playing) return;
    unlockAudio();
    if (roomLoadError) followRoomSong(roomSong, true);
    else {
      needsGesture = false;
      syncRoomPlayback(true);
    }
  };
  listenBtn.addEventListener("click", retryRoomAudio);
  syncBgmVol();
  function fromStart() {
    if (!canControl() || !loadedKey || !curTrack) return;
    unlockAudio();
    if (roomJoined) startInRoom(curTrack);
    else if (isStaged(curTrack)) startShow(++loadSeq);
    else playFromStart();
  }
  // To another song of the same list.
  function turnTo(track) {
    if (!canControl() || !track) return;
    if (roomJoined) startInRoom(track);
    else {
      choose(track);
      loadSelected();
    }
  }
  re5Btn.addEventListener("click", fromStart);
  nextBtn.addEventListener("click", () => {
    const track = songOn();
    if (track && hasNext(track)) turnTo(nextOf(track));
  });
  // As everywhere: back to the start of this song, or right at its start to the one before.
  prevBtn.addEventListener("click", () => {
    const track = songOn(), before = track && previousOf(track);
    if (before && (track !== curTrack || window.practiceMusic.time < 3)) turnTo(before);
    else fromStart();
  });
  cdCancel.addEventListener("click", () => {
    if (!canControl() || !loading) return;
    if (roomJoined) { loadSeq++; endLoading(); updStatusText(); } else stopAll(true);
  });

  playBtn.addEventListener("click", () => {
    if (!canControl() || !loadedKey) return;
    unlockAudio();
    if (roomJoined) {
      const pending = songPending();
      const song = pending || roomSong;
      const ended = !pending && state === "ended";
      if (!pending && song?.playing && (needsGesture || roomLoadError)) retryRoomAudio();
      else if (song?.file === curTrack?.file) {
        setRoomSong(curTrack, ended ? 0 : (pending?.position ?? audio.currentTime), ended || !song.playing);
      }
      return;
    }
    if (audio.paused) {
      if (curTrack?.performance) window.requestConcertStage?.(curTrack.performance, { auto: true });
      if (audio.ended) audio.currentTime = 0;
      audio.play().then(() => { state = "playing"; updStatusText(); }).catch(() => {});
    } else {
      audio.pause();
      state = "paused";
      updStatusText();
    }
  });

  stopBtn.addEventListener("click", () => {
    if (!canControl()) return;
    if (roomJoined) {
      const track = songOn();
      loadSeq++;
      endLoading();
      setRoomSong(track, 0, false);
      updStatusText();
      return;
    }
    if (!loadedKey) { stopAll(true); return; } // It was still loading.
    endLoading();
    audio.pause();
    audio.currentTime = 0;
    seekEl.value = 0;
    showTime(0, audio.duration);
    state = "paused";
    updStatusText();
  });

  audio.addEventListener("timeupdate", () => {
    if (seeking) return;
    const dur = audio.duration || 0, cur = audio.currentTime || 0;
    if (dur > 0) seekEl.value = Math.round(cur / dur * 1000);
    showTime(cur, dur);
  });
  audio.addEventListener("loadedmetadata", () => {
    if (roomJoined && roomSong) syncRoomPlayback(true);
    showTime(audio.currentTime, audio.duration);
  });
  audio.addEventListener("error", () => {
    if (!roomJoined || !roomSong || !audio.error || audio.src.startsWith("data:")) return;
    roomLoadError = true;
    updStatusText();
  });
  audio.addEventListener("ended", () => {
    if (audio.loop) return;
    state = "ended";
    if (roomJoined) setTimeout(syncRoomPlayback, 300); // The room's clock says when it is over for everybody.
    else if (goesOn(curTrack)) { turnTo(nextOf(curTrack)); return; }
    updStatusText();
  });

  seekEl.addEventListener("pointerdown", () => { seeking = canControl(); });
  seekEl.addEventListener("input", () => {
    if (!canControl()) return;
    seeking = seekDirty = true;
    const dur = audio.duration || 0;
    if (dur > 0) showTime(seekEl.value / 1000 * dur, dur);
  });
  const endSeek = () => {
    if (!seekDirty || !canControl()) return;
    seeking = seekDirty = false;
    const dur = audio.duration || 0;
    if (!(dur > 0)) return;
    const position = Math.max(.01, seekEl.value / 1000 * dur); // Paused at zero means stopped.
    if (roomJoined) {
      const song = songPending() || roomSong;
      if (song?.file === curTrack?.file) {
        setRoomSong(curTrack, position, song.playing, Math.max(0, Math.round(song.at - roomClock())));
      }
    } else audio.currentTime = position;
  };
  seekEl.addEventListener("change", endSeek);
  seekEl.addEventListener("pointerup", () => { seeking = false; });
  seekEl.addEventListener("pointercancel", () => { seeking = seekDirty = false; });
  seekEl.addEventListener("blur", () => { seeking = false; });

  volEl.addEventListener("input", () => {
    const v = +volEl.value;
    syncBgmVol();
    volV.textContent = v + "%";
  });
  modeBtn.addEventListener("click", () => {
    const track = songOn();
    if (!canControl() || !track) return;
    const modes = modesOf(track);
    setMode(modes[(modes.indexOf(modeOf(track)) + 1) % modes.length]);
    if (roomJoined) {
      const song = songPending() || roomSong;
      if (song?.file === track.file) setRoomSong(track, placeIn(song) % (audio.duration || Infinity), song.playing, Math.max(0, Math.round(song.at - roomClock())));
    } else audio.loop = mode === "one";
    updStatusText();
  });

  // Toggle BGM sheet mutually exclusively with Settings & Room panels
  btn.addEventListener("click", () => {
    const open = panel.classList.toggle("open");
    if (!open) closePicker();
    btn.setAttribute("aria-expanded", open);
    if (open) {
      $("panel").classList.remove("open");
      $("setBtn").setAttribute("aria-expanded", "false");
      $("roomPanel").classList.remove("open");
    }
  });
  $("setBtn").addEventListener("click", () => {
    panel.classList.remove("open");
    btn.setAttribute("aria-expanded", "false");
    closePicker();
  });
  $("hudBtn").addEventListener("click", () => {
    panel.classList.remove("open");
    btn.setAttribute("aria-expanded", "false");
    closePicker();
  });

  window.addEventListener("langchange", () => {
    // Song titles belong to the installed catalogue or to local files.
    labelPicker();
    updStatusText();
  });
  window.addEventListener("roommediachange", onRoomMediaChange);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && roomJoined && roomSong) syncRoomPlayback();
  });
  setInterval(() => {
    if (roomJoined && roomSong?.playing) syncRoomPlayback();
  }, 1000);
  window.__getBgmTitle = () => {
    if (loadedKey && curTrack && (state === "playing" || state === "countdown" || !audio.paused)) {
      return (curTrack.title || curTrack.file || "").replace(/\.mp3$/i, "").trim();
    }
    if (roomJoined && roomSong?.file) {
      return tracks.find(track => track.file === roomSong.file)?.title || roomSong.file.replace(/\.mp3$/i, "").trim();
    }
    return "";
  };
  window.__setEjectMuteBgm = muted => {
    ejectMuted = Boolean(muted);
    syncBgmVol();
  };
  onRoomMediaChange();
})();
