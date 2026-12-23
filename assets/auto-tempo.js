// "Automatic BPM": listens to whatever is on the big screen or in the music
// player and keeps the beat clock on it. Sound is only analysed here, in the
// page. Players embedded from other sites do not let a page hear them.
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
  let source = null, input = null, announced = 0, shown = 0, fresh = 0, lag = 0, warned = false;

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
    source = target;
    input = target ? route(target) : null;
    input?.connect(reader);
    begin();
  }

  function hear(values, time) {
    if (!on || !source) return;
    // From the audio clock to the moment this reaches the listener's ears.
    const offset = performance.now() / 1000 - context.currentTime;
    lag = Math.abs(offset - lag) > .1 ? offset : lag + .1 * (offset - lag);
    for (let i = 0; i < values.length; i += 3) tracker.push(values[i], values[i + 1], values[i + 2]);
    fresh += values.length / 3;
    if (fresh < TempoTracker.RATE) return;
    fresh = 0;
    const found = tracker.step();
    if (!found) return;
    window.__followBeat(found.bpm, found.sure ? time + lag + (context.outputLatency || context.baseLatency || 0) - found.ago : undefined);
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

  async function open() {
    const made = new (window.AudioContext || window.webkitAudioContext)();
    let node;
    if (made.audioWorklet) {
      await made.audioWorklet.addModule(CORE);
      node = new AudioWorkletNode(made, 'tempo-envelope');
      node.port.onmessage = ({data}) => hear(data.values, data.time);
    } else {
      // Plain http pages other than localhost have no audio worklets.
      const envelope = new TempoEnvelope(made.sampleRate);
      node = made.createScriptProcessor(4096, 1, 1);
      node.onaudioprocess = event => {
        const values = [];
        envelope.push(event.inputBuffer.getChannelData(0), (...frame) => values.push(...frame));
        hear(values, made.currentTime);
      };
    }
    // Silent, but a node must lead somewhere to be run.
    node.connect(made.destination);
    context = made;
    reader = node;
  }

  function check() {
    if (!on) return;
    if (!context) {
      // Browsers start sound only after the visitor has pressed something.
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
      opening ??= open().then(check, () => { set(false); window.__toast(L('这个浏览器不支持自动识别 BPM', 'このブラウザはBPMの自動検出に対応していません')); }).finally(() => { opening = null; });
      return;
    }
    if (context.state !== 'running') { context.resume().catch(() => {}); return; }
    const target = find();
    listen(target);
    if (target || !embedded()) warned = false;
    else if (!warned) {
      warned = true;
      window.__toast(L('这个来源的声音无法读取，请改用「捕获标签页」并共享声音', 'この動画の音声は読み取れません。「タブ・ウィンドウを共有」で音声も共有してください'));
    }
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
      listen(null);
      if (!anyRouted) context.suspend().catch(() => {});
    }
    paint();
  }

  button.addEventListener('click', () => {
    set(!on);
    if (!on) window.__toast(L('自动识别 BPM 已关闭', 'BPMの自動検出を終了しました'));
    else if (!embedded() || find()) window.__toast(find() ? L('正在听，约 10 秒后识别出 BPM', '聞き取り中です。約10秒でBPMを検出します') : L('自动识别已开启：播放视频或音乐后开始', '自動検出オン：動画や音楽の再生後に始まります'));
  });
  octave.addEventListener('click', () => {
    tracker.flip();
    window.__followBeat(tracker.bpm);
    announce();
  });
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
    get on() { return on; }, get bpm() { return tracker.bpm; }, get listening() { return !!source; }, set};
  try { on = localStorage.getItem(KEY) === '1'; } catch {}
  paint();
})();
