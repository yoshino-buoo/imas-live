// "Automatic BPM": listens to whatever is on the big screen or in the music
// player and keeps the beat clock on it. Sound is only analysed here, in the
// page. Players embedded from other sites do not let a page hear them. For a
// Bilibili live, live-sound.js reads the broadcast a second time instead.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const L = (zh, ja) => window.__I18N?.lang === 'ja' ? ja : zh;
  const KEY = 'imas.autotempo.v1', CORE = $('autoTempoCore').src;
  const button = $('autoTempo'), octave = $('tempoOctave'), music = $('bgmAudio'), screen = $('biliScreen');
  const tracker = new TempoTracker();
  // Routing an element through Web Audio cannot be undone, so each one is
  // connected once, only when needed, and stays connected to the speakers.
  const routed = new WeakMap();
  let anyRouted = false;
  let on = false, context = null, reader = null, opening = null;
  let source = null, input = null, announced = 0, shown = 0, fresh = 0, lag = 0, warned = false, given = 0;

  // A live costs data, so it is only heard in turns: until the tempo is clear, then
  // again now and then in case the song has changed.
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
    const mine = live, envelope = new TempoEnvelope(context.sampleRate);
    let heard = 0;
    tracker.restart();
    const rest = seconds => {
      mine.sound?.stop();
      mine.sound = null;
      mine.again = performance.now() + seconds * 1000;
    };
    mine.sound = window.__liveSound.follow(mine.room, context, samples => {
      if (live !== mine || !on) return;
      mine.tries = 0;
      heard += samples.length / context.sampleRate;
      const values = [];
      envelope.push(samples, (...frame) => values.push(...frame));
      // Second by second, as sound from a player would arrive.
      const second = TempoTracker.WIDTH * TempoTracker.RATE;
      for (let i = 0; i < values.length; i += second) hear(values.slice(i, i + second));
      // Something else than the known tempo may be a new song: hear it out.
      const doubt = !tracker.bpm || tracker.votes && Math.abs(tracker.vote / tracker.bpm - 1) > .03;
      if (heard > (doubt ? LONGEST : TURN)) rest(tracker.bpm ? REST : 10);
    }, () => {
      if (live !== mine) return;
      if (++mine.tries < 3) rest(4);
      else { rest(60); unheard(); }
    });
  }
  function stopLive() {
    live?.sound?.stop();
    if (live && source === live) { source = null; }
    live = null;
  }

  const embedded = () => !!screen.querySelector('iframe');
  function find() {
    const video = screen.querySelector('video');
    if (video?.srcObject) {
      if (video.srcObject.getAudioTracks().some(track => track.readyState === 'live')) return video.srcObject;
    } else if (video?.crossOrigin && video.readyState && !video.error) return video;
    if (!music.paused && music.readyState && /^(blob:|http)/.test(music.currentSrc)) {
      if (music.currentSrc.startsWith('blob:') || new URL(music.currentSrc).origin === location.origin) return music;
    }
    return null;
  }

  function route(target) {
    if (target instanceof MediaStream) return context.createMediaStreamSource(target);
    let node = routed.get(target);
    if (!node) {
      node = context.createMediaElementSource(target);
      node.connect(context.destination);
      target.dataset.tempo = '';
      anyRouted = true;
      routed.set(target, node);
      const here = action => () => { if (source === target) action(); };
      target.addEventListener('seeking', here(() => tracker.restart()));
      // The music player reuses its element for every song. A video that
      // reloads is the same one in another quality.
      target.addEventListener('emptied', here(() => { if (target === music) begin(); else tracker.restart(); }));
    }
    return node;
  }

  function begin() {
    tracker.forget();
    announced = fresh = 0;
    paint();
  }

  function listen(target) {
    if (target === source) return;
    if (input) try { input.disconnect(reader); } catch {}
    // The same video on another server: the song goes on, and so does its tempo.
    const goesOn = target?.dataset?.roomNativeVideo && source?.dataset?.roomNativeVideo === target.dataset.roomNativeVideo;
    source = target;
    input = target && target !== live ? route(target) : null;
    input?.connect(reader);
    if (goesOn) tracker.restart(); else begin();
  }

  function hear(values, time) {
    if (!on || !source) return;
    // From the audio clock to the moment this reaches the listener's ears.
    const offset = performance.now() / 1000 - context.currentTime;
    lag = Math.abs(offset - lag) > .1 ? offset : lag + .1 * (offset - lag);
    const {WIDTH} = TempoTracker;
    for (let i = 0; i < values.length; i += WIDTH) tracker.push(...values.slice(i, i + WIDTH));
    fresh += values.length / WIDTH;
    if (fresh < TempoTracker.RATE) return;
    fresh = 0;
    const found = tracker.step();
    if (!found) return;
    // The broadcast read here runs ahead of or behind the player by an unknown time, so it
    // tells how fast the song is but not when a beat falls.
    window.__followBeat(found.bpm, found.sure && time !== undefined ? time + lag + (context.outputLatency || context.baseLatency || 0) - found.ago : undefined);
    if (found.changed) announce();
    else if (Math.abs(tracker.bpm - shown) > .15) paint();
  }

  function announce() {
    paint();
    const bpm = Math.round(tracker.bpm);
    if (bpm === announced) return;
    announced = bpm;
    window.__toast(L('识别到 ', '検出：') + bpm + ' BPM');
  }

  // The reader runs all the time and reports silence when nothing is connected to it,
  // which must not mix with a live.
  const read = (values, time) => { if (input) hear(values, time); };

  async function open() {
    const made = new (window.AudioContext || window.webkitAudioContext)();
    let node;
    if (made.audioWorklet) {
      await made.audioWorklet.addModule(CORE);
      node = new AudioWorkletNode(made, 'tempo-envelope');
      node.port.onmessage = ({data}) => read(data.values, data.time);
    } else {
      // Plain http pages other than localhost have no audio worklets.
      const envelope = new TempoEnvelope(made.sampleRate);
      node = made.createScriptProcessor(4096, 1, 1);
      node.onaudioprocess = event => {
        const values = [];
        envelope.push(event.inputBuffer.getChannelData(0), (...frame) => values.push(...frame));
        read(values, made.currentTime - envelope.since);
      };
    }
    // Silent, but a node must lead somewhere to be run.
    node.connect(made.destination);
    context = made;
    reader = node;
  }

  function check() {
    if (!on) return;
    // A stage show comes with its tempo, and its beats count from its first moment: nothing
    // to listen for. Speakers are about 30 ms behind the player.
    const before = given;
    given = window.__songTempo?.() || 0;
    if (given !== before) paint();
    if (given) {
      stopLive();
      listen(null);
      window.__followBeat(given, performance.now() / 1000 - music.currentTime + .03);
      return;
    }
    if (!context) {
      // Browsers start sound only after the visitor has pressed something.
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
      opening ??= open().then(check, () => { set(false); window.__toast(L('这个浏览器不支持自动识别 BPM', 'このブラウザはBPMの自動検出に対応していません')); }).finally(() => { opening = null; });
      return;
    }
    if (context.state !== 'running') { context.resume().catch(() => {}); return; }
    const target = find(), room = target ? '' : window.__biliLiveRoom?.() || '';
    if (room) { hearLive(room); return; }
    stopLive();
    listen(target);
    if (target || !embedded()) warned = false;
    else unheard();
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
  // A routed player is silent while its context is suspended.
  for (const event of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown', 'visibilitychange']) {
    document.addEventListener(event, () => { if (context && context.state !== 'running' && (on || anyRouted)) context.resume().catch(() => {}); }, true);
  }

  function paint() {
    button.setAttribute('aria-pressed', String(on));
    button.title = !on ? L('自动识别 BPM：听视频或音乐，自动对准拍点', 'BPMを自動検出：動画や音楽を聞いて拍に合わせます')
      : tracker.bpm ? L('正在跟随音乐，点按关闭自动识别', '音楽に追従中。押すと自動検出を終了')
      : L('正在听，约 10 秒后识别；点按关闭', '聞き取り中（約10秒）。押すと終了');
    const other = on ? tracker.other : 0;
    octave.hidden = !other;
    octave.textContent = other === 2 ? '×2' : '÷2';
    octave.title = other === 2 ? L('识别成一半速度时，点按加倍', '半分の速さで検出されたら倍にします') : L('识别成两倍速度时，点按减半', '倍の速さで検出されたら半分にします');
    octave.setAttribute('aria-label', octave.title);
    shown = tracker.bpm;
    window.dispatchEvent(new Event('autotempochange'));
  }

  function set(value) {
    on = value;
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch {}
    warned = false;
    if (on) check();
    else if (context) {
      stopLive();
      listen(null);
      if (!anyRouted) context.suspend().catch(() => {});
    }
    paint();
  }

  button.addEventListener('click', () => {
    set(!on);
    if (!on) window.__toast(L('自动识别 BPM 已关闭', 'BPMの自動検出を終了しました'));
    else if (!embedded() || find() || window.__biliLiveRoom?.()) window.__toast(find() || window.__biliLiveRoom?.() ? L('正在听，约 10 秒后识别出 BPM', '聞き取り中です。約10秒でBPMを検出します') : L('自动识别已开启：播放视频或音乐后开始', '自動検出オン：動画や音楽の再生後に始まります'));
  });
  octave.addEventListener('click', () => {
    tracker.flip();
    window.__followBeat(tracker.bpm);
    announce();
  });
  // Only the speed of a live is known. One tap on the BPM says where its beat falls,
  // and is not a change of tempo.
  function tap() {
    if (!on || !live || !tracker.bpm) return false;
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
    get label() { return !on ? undefined : given ? given.toFixed(1) + ' BPM' : !source ? L('待识别', '検出待ち') : shown ? shown.toFixed(1) + ' BPM' : L('识别中…', '検出中…'); },
    get on() { return on; }, get bpm() { return tracker.bpm; }, get listening() { return !!source; }, set, tap};
  try { on = localStorage.getItem(KEY) === '1'; } catch {}
  paint();
})();
