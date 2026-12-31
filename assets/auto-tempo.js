// "Automatic BPM": finds the tempo of whatever is on the big screen or in the music player and
// keeps the beat clock on it. Sound is only analysed here, in the page, and a player is never
// touched: taken into Web Audio, it runs a second or more away from its own time in Safari
// (WebKit bugs 204228 and 221334). Instead a copy of the file is read, a little ahead of the
// player, and tempo and beats are noted by their place in the file. The player's time then says
// exactly when a beat falls, and the notes still hold after a pause or a jump.
// Players embedded from other sites do not let a page hear them. For a Bilibili live,
// live-sound.js reads the broadcast a second time. A shared tab hands over its sound itself.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const L = (zh, ja) => window.__I18N?.lang === 'ja' ? ja : zh;
  const KEY = 'imas.autotempo.v1', CORE = $('autoTempoCore').src, RATE = 24000;
  const button = $('autoTempo'), octave = $('tempoOctave'), music = $('bgmAudio'), screen = $('biliScreen');
  const tracker = new TempoTracker();
  const decoder = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, RATE);
  let on = false, context = null, reader = null, opening = null;
  let source = null, input = null, announced = 0, shown = 0, fresh = 0, lag = 0, warned = false;

  // ---- Lives ----
  // The picture comes along and costs data, so a live is only heard in turns: until the tempo
  // is clear, then again now and then in case the song has changed.
  const TURN = 16, LONGEST = 26, REST = 25;
  let live = null;
  function hearLive(room) {
    if (live?.room === room) {
      if (!live.sound && performance.now() > live.again) startLive();
      return;
    }
    stopLive();
    live = {room, sound: null, again: 0, tries: 0};
    listen(live);
    startLive();
  }
  function startLive() {
    const mine = live, envelope = new TempoEnvelope(RATE);
    let heard = 0;
    tracker.restart();
    const rest = seconds => {
      mine.sound?.stop();
      mine.sound = null;
      mine.again = performance.now() + seconds * 1000;
    };
    mine.sound = window.__liveSound.follow(mine.room, decoder, samples => {
      if (live !== mine || !on) return;
      mine.tries = 0;
      heard += samples.length / RATE;
      const values = [];
      envelope.push(samples, (...frame) => values.push(...frame));
      // Second by second, as sound from a player would arrive.
      const second = TempoTracker.WIDTH * TempoTracker.RATE;
      // The broadcast read here runs ahead of or behind the player by an unknown time, so it
      // tells how fast the song is but not when a beat falls.
      for (let i = 0; i < values.length; i += second) {
        const found = hear(values.slice(i, i + second));
        if (found) tell(found.bpm);
      }
      // Something else than the known tempo may be a new song: hear it out.
      const doubt = !tracker.bpm || tracker.votes && Math.abs(tracker.vote / tracker.bpm - 1) > .03;
      if (heard > (doubt ? LONGEST : TURN)) rest(tracker.bpm ? REST : 10);
    }, () => {
      if (live === mine) rest(pause(mine) / 1000);
    });
  }
  function stopLive() {
    live?.sound?.stop();
    if (live && source === live) { source = null; }
    live = null;
  }

  // ---- Copies ----
  const STEP = .1, SPAN = 4, NEAR = 8, AHEAD = 16; // seconds
  let copy = null;
  /**
   * `name` tells copies apart, load(copy) resolves to {start, span, count, piece(n)}. The copy is
   * read from the server the player uses, and goes along when that one changes.
   */
  function hearCopy(name, load) {
    if (copy?.name !== name) copy = {name, file: null, asked: null, again: 0, tries: 0, from: '', pieces: new Map(), envelope: null, parts: [], reading: null, told: null};
    const mine = copy, from = source.currentSrc;
    if (mine.from !== from) { mine.from = from; mine.file = null; mine.again = mine.tries = 0; }
    if (mine.file || performance.now() < mine.again) return;
    const asked = mine.asked = {}; // Only the last answer counts.
    mine.again = Infinity;
    load(mine).then(file => { if (mine.asked === asked) { mine.file = file; mine.pieces.clear(); } })
      .catch(() => { if (mine.asked === asked) failed(mine); });
  }
  // The network is away or an address has run out: asked for anew, soon at first. What was
  // found so far stays good.
  function failed(mine) {
    if (copy !== mine) return;
    mine.file = null;
    mine.again = performance.now() + pause(mine);
  }
  const pause = mine => {
    if (++mine.tries === 4 && !shown) unheard();
    return Math.min(30000, 1000 * 2 ** mine.tries);
  };
  async function openVideo(mine) {
    const {small, playing} = await window.__stageVideoFile?.(mine.tries) || {}, {open} = window.__liveSound, player = source;
    if (!small) throw new Error('no video file');
    const file = await open(small, decoder, SPAN);
    // Measured once: it is the same on every server.
    if (small !== playing) file.start -= mine.later ??= await later(file, await open(playing, decoder, SPAN / 2), player.currentTime);
    return file;
  }
  // The versions of a video are packed differently, and the sound of one lies some hundredths
  // of a second later than that of another. Two seconds of both tell how much.
  async function later(file, other, now) {
    const THIN = 8, REACH = .15, thin = sound => Float32Array.from({length: sound.length / THIN | 0}, (_, i) => {
      let sum = 0;
      for (let k = 0; k < THIN; k++) sum += sound[i * THIN + k];
      return sum;
    });
    let n = Math.max(0, Math.floor((now - file.start) / file.span));
    for (let tries = 0; tries < 3 && n < file.count; tries++, n++) {
      const from = file.start + n * file.span, m = Math.ceil((from - other.start) / other.span);
      if (m >= other.count) break;
      const [long, short] = (await Promise.all([file.piece(n), other.piece(m)])).map(thin), rate = RATE / THIN;
      const at = Math.round((other.start + m * other.span - from) * rate), reach = Math.round(REACH * rate);
      let best = 0, lag = 0;
      for (let d = -reach; d <= reach; d++) {
        let both = 0, one = 1e-9, two = 1e-9;
        for (let i = Math.max(0, -at - d); i < short.length && i + at + d < long.length; i++) {
          both += short[i] * long[i + at + d];
          one += short[i] ** 2;
          two += long[i + at + d] ** 2;
        }
        both /= Math.sqrt(one * two);
        if (both > best) { best = both; lag = d; }
      }
      if (best > .6) return lag / rate; // Otherwise it was quiet there.
    }
    return 0;
  }
  function piece(mine, n) {
    const {pieces, file} = mine;
    if (!pieces.has(n)) {
      pieces.set(n, null);
      for (const old of pieces.keys()) if (pieces.size > 10) pieces.delete(old);
      file.piece(n).then(sound => { if (mine.file !== file) return; mine.tries = 0; warned = false; if (pieces.has(n)) pieces.set(n, sound); }).catch(() => { if (mine.file === file) failed(mine); });
    }
    return pieces.get(n);
  }
  setInterval(() => {
    if (!on || !copy) return;
    const mine = copy, {file} = mine, player = source, now = player.currentTime, clock = performance.now() / 1000;
    if (player.paused || player.seeking || player.readyState < 3) { mine.stood = true; return; }
    // The player goes on, so the network is back.
    if (mine.stood && !file && mine.again !== Infinity) mine.again = 0;
    mine.stood = false;
    const passed = clock - mine.clock, jumped = !(Math.abs(now - mine.now - passed) < .15);
    mine.clock = clock;
    mine.now = now;
    if (jumped) mine.told = null;
    // What has been heard of the file, part by part. Somewhere new, listening starts again.
    let part = mine.parts.findLast(part => now >= part.from - .1 && now <= part.at + .1);
    if (!part && file) {
      const from = Math.max(now, file.start);
      mine.parts.push(part = mine.reading = {from, at: from, marks: []});
      tracker.restart();
      mine.envelope = new TempoEnvelope(RATE);
    }
    if (!part) return;
    // A little at a time, so that no picture has to wait.
    if (file && part === mine.reading) for (const began = performance.now(); performance.now() - began < 5 && read(mine, now, passed););
    // What was found where the player will be in a moment, or else the first thing found.
    const mark = part.marks.findLast(mark => mark.at <= now + NEAR) || part.marks[0];
    if (!mark || mark === mine.told) return;
    mine.told = mark;
    tell(mark.bpm, mark.beat === undefined ? undefined : clock + mark.beat - now);
  }, STEP * 1000);

  /** Hears the next bit of the copy and notes the tempo and a time in the file at which a beat falls. False if there is none. */
  function read(mine, now, passed) {
    const {file, reading: part} = mine, {marks} = part, ahead = now + AHEAD, n = Math.floor((part.at - file.start) / file.span + 1e-6);
    if (part.at > ahead || n >= file.count) return false;
    const sound = piece(mine, n);
    if (n + 1 < file.count && part.at < ahead - SPAN) piece(mine, n + 1);
    if (!sound) return false;
    // Hidden pages come here less often and take more.
    const from = Math.round((part.at - file.start - n * file.span) * RATE), values = [];
    const to = Math.min(sound.length, from + Math.round(RATE * Math.max(.5, Math.min(SPAN, 2 * passed || 0))));
    mine.envelope.push(sound.subarray(from, to), (...frame) => values.push(...frame));
    part.at = to < sound.length ? file.start + n * file.span + to / RATE : file.start + (n + 1) * file.span;
    const found = hear(values);
    if (found) marks.push({at: part.at, bpm: found.bpm, beat: found.sure ? part.at - mine.envelope.since - found.ago : undefined});
    return true;
  }

  // ---- What there is to hear ----
  const embedded = () => !!screen.querySelector('iframe');
  function find() {
    const video = screen.querySelector('video');
    if (video?.srcObject) {
      if (video.srcObject.getAudioTracks().some(track => track.readyState === 'live')) return video.srcObject;
      // Between two addresses it is still the same video.
    } else if (video?.dataset.roomNativeVideo && (video === source || video.readyState && !video.error)) return video;
    if (!music.paused && music.readyState && /^(blob:|http)/.test(music.currentSrc)) {
      if (music.currentSrc.startsWith('blob:') || new URL(music.currentSrc).origin === location.origin) return music;
    }
    return null;
  }
  music.addEventListener('emptied', () => { if (source === music) { copy = null; begin(); } });

  function begin() {
    tracker.forget();
    announced = fresh = shown = 0;
    paint();
  }

  function listen(target) {
    if (target === source) return;
    // The same video on another server: the song goes on, and so does its tempo.
    const goesOn = target?.dataset?.roomNativeVideo && source?.dataset?.roomNativeVideo === target.dataset.roomNativeVideo;
    source = target;
    if (goesOn) return;
    input?.disconnect();
    input = null;
    copy = null;
    begin();
  }

  /** Takes in new values. Returns what the tracker found, about once a second. */
  function hear(values) {
    const {WIDTH} = TempoTracker;
    for (let i = 0; i < values.length; i += WIDTH) tracker.push(...values.slice(i, i + WIDTH));
    fresh += values.length / WIDTH;
    if (fresh < TempoTracker.RATE) return null;
    fresh = 0;
    return tracker.step();
  }

  /** `at`: a moment at which a beat is heard, in seconds of the page's clock, if that is known. */
  function tell(bpm, at) {
    window.__followBeat(bpm, at);
    const other = Math.abs(bpm / (shown || 1) - 1) > .03;
    if (!other && Math.abs(bpm - shown) <= .15) return;
    shown = bpm;
    paint();
    if (!other || Math.round(bpm) === announced) return;
    announced = Math.round(bpm);
    window.__toast(L('识别到 ', '検出：') + announced + ' BPM');
  }

  // The reader runs all the time and reports silence when nothing is connected to it,
  // which must not mix with a live.
  const received = (values, time) => {
    if (!on || !input) return;
    const offset = performance.now() / 1000 - context.currentTime;
    lag = Math.abs(offset - lag) > .1 ? offset : lag + .1 * (offset - lag);
    const found = hear(values);
    if (found) tell(found.bpm, found.sure ? time + lag - found.ago : undefined);
  };

  async function open() {
    const made = new (window.AudioContext || window.webkitAudioContext)();
    let node;
    if (made.audioWorklet) {
      await made.audioWorklet.addModule(CORE);
      node = new AudioWorkletNode(made, 'tempo-envelope');
      node.port.onmessage = ({data}) => received(data.values, data.time);
    } else {
      // Plain http pages other than localhost have no audio worklets.
      const envelope = new TempoEnvelope(made.sampleRate);
      node = made.createScriptProcessor(4096, 1, 1);
      node.onaudioprocess = event => {
        const values = [];
        envelope.push(event.inputBuffer.getChannelData(0), (...frame) => values.push(...frame));
        received(values, made.currentTime - envelope.since);
      };
    }
    // Silent, but a node must lead somewhere to be run.
    node.connect(made.destination);
    context = made;
    reader = node;
  }

  // Whether the reader is there and running.
  function ready() {
    if (!context) {
      // Browsers start sound only after the visitor has pressed something.
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return false;
      opening ??= open().then(check, () => { set(false); window.__toast(L('这个浏览器不支持自动识别 BPM', 'このブラウザはBPMの自動検出に対応していません')); }).finally(() => { opening = null; });
      return false;
    }
    if (context.state !== 'running') { context.resume().catch(() => {}); return false; }
    return true;
  }

  function check() {
    if (!on) return;
    const target = find(), room = target ? '' : window.__biliLiveRoom?.() || '';
    if (room) { hearLive(room); return; }
    stopLive();
    listen(target);
    if (!target) { if (embedded()) unheard(); else warned = false; return; }
    if (target instanceof MediaStream) {
      if (!ready() || input) return;
      input = context.createMediaStreamSource(target);
      input.connect(reader);
    } else if (target !== music) hearCopy(new URL(target.currentSrc).pathname, openVideo); // The same on all servers, another for each quality.
    else hearCopy(music.currentSrc, () => window.__liveSound.open(music.currentSrc, decoder, SPAN));
  }
  function unheard() {
    if (warned) return;
    warned = true;
    // Sharing a tab needs a computer and a secure page, and is not offered in rooms.
    const share = navigator.mediaDevices?.getDisplayMedia && !window.RoomMedia?.state.joined;
    window.__toast(share ? L('这个来源的声音无法读取，请改用「捕获标签页」并共享声音', 'この動画の音声は読み取れません。「タブ・ウィンドウを共有」で音声も共有してください')
      : L('这个来源的声音无法读取，请跟着音乐连点 BPM 来测速', 'この動画の音声は読み取れません。音楽に合わせてBPMを連打してください'));
  }
  setInterval(check, 500);
  function paint() {
    button.setAttribute('aria-pressed', String(on));
    button.title = !on ? L('自动识别 BPM：听视频或音乐，自动对准拍点', 'BPMを自動検出：動画や音楽を聞いて拍に合わせます')
      : shown ? L('正在跟随音乐，点按关闭自动识别', '音楽に追従中。押すと自動検出を終了')
      : L('正在识别 BPM，点按关闭', 'BPMを検出中。押すと終了');
    const other = on ? tracker.other : 0;
    octave.hidden = !other;
    octave.textContent = other === 2 ? '×2' : '÷2';
    octave.title = other === 2 ? L('识别成一半速度时，点按加倍', '半分の速さで検出されたら倍にします') : L('识别成两倍速度时，点按减半', '倍の速さで検出されたら半分にします');
    octave.setAttribute('aria-label', octave.title);
    window.dispatchEvent(new Event('autotempochange'));
  }

  function set(value) {
    on = value;
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch {}
    warned = false;
    if (on) check();
    else {
      stopLive();
      listen(null);
      context?.suspend().catch(() => {});
    }
    paint();
  }

  button.addEventListener('click', () => {
    set(!on);
    if (!on) window.__toast(L('自动识别 BPM 已关闭', 'BPMの自動検出を終了しました'));
    else if (!embedded() || find() || window.__biliLiveRoom?.()) window.__toast(find() || window.__biliLiveRoom?.() ? L('正在识别 BPM', 'BPMを検出しています') : L('自动识别已开启：播放视频或音乐后开始', '自動検出オン：動画や音楽の再生後に始まります'));
  });
  octave.addEventListener('click', () => {
    tracker.flip();
    // What was found counts at the other speed. It is heard again.
    if (copy) { copy.parts = []; tracker.restart(); }
    tell(tracker.bpm);
  });
  // Only the speed of a live is known. One tap on the BPM says where its beat falls,
  // and is not a change of tempo.
  function tap() {
    if (!on || !live || !shown) return false;
    window.__resetBeat?.();
    window.__toast(L('拍点已对准', '拍を合わせました'));
    return true;
  }
  // A tempo set by hand wins.
  function manual() {
    if (!on) return;
    set(false);
    window.__toast(L('已改为手动 BPM，自动识别已关闭', '手動のBPMに切り替え、自動検出を終了しました'));
  }
  window.addEventListener('mygo:manualtempo', manual);
  $('bpm').addEventListener('input', event => { if (event.isTrusted) manual(); });
  window.addEventListener('langchange', paint);
  window.__autoTempo = {
    get label() { return !on ? undefined : !source ? L('待识别', '検出待ち') : shown ? shown.toFixed(1) + ' BPM' : L('识别中…', '検出中…'); },
    get on() { return on; }, get bpm() { return on ? shown : 0; }, get listening() { return !!source; }, set, tap};
  try { on = localStorage.getItem(KEY) === '1'; } catch {}
  paint();
})();
