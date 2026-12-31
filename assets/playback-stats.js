// Shows how the background video is doing on this device: where it is read from, how fast it
// comes in and how much is loaded. Room hosts and guests see it alike, each their own.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const L = (zh, ja) => window.__I18N?.lang === 'ja' ? ja : zh;
  const button = $('statsBtn'), panel = $('statsPanel'), body = $('statsBody');
  const make = (tag, name, parent) => {
    const node = document.createElement(tag);
    if (name) node.className = name;
    parent?.append(node);
    return node;
  };
  const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const show = (node, on) => { if (node.hidden === on) node.hidden = !on; };

  const FIRMS = {cos: ['腾讯云', 'Tencent'], ali: ['阿里云', 'Alibaba'], hw: ['华为云', 'Huawei'], bd: ['百度云', 'Baidu'], akam: ['Akamai', 'Akamai']};
  /** "海外 · 腾讯云" for mirrorcosov. */
  function name(label) {
    const [, firm, abroad] = /^(?:mirror|tf-all-|all-)(cos|ali|hw|bd|akam)(ov)?/.exec(label) || [];
    if (!firm) return label;
    return (abroad || firm === 'akam' ? L('海外', '海外') : L('大陆', '中国本土')) + ' · ' + L(...FIRMS[firm]);
  }
  const STATES = {
    good: ['播放流畅', '順調に再生中'], paused: ['已暂停', '一時停止中'], loading: ['正在缓冲', '読み込み中'],
    slow: ['网络较慢', '通信が遅い'], moving: ['正在换线路', 'サーバーを切り替え中'], offline: ['网络已断开', 'オフライン'],
    blocked: ['暂时无法直接播放，正在重试', '直接再生できません。再試行中'],
    ended: ['已播完', '再生終了'], other: ['由对方的播放器播放', '外部プレーヤーで再生中'],
  };
  const TONES = {good: 'good', paused: 'calm', ended: 'calm', other: 'calm', offline: 'bad', slow: 'bad', blocked: 'bad'};
  const speed = mbps => (mbps < 9.95 ? mbps.toFixed(1) : Math.round(mbps)) + ' Mb/s';

  // ---- Layout ---------------------------------------------------------------
  const head = make('div', 'stHead', body), dot = make('i', 'stDot', head), state = make('b', '', head), size = make('span', '', head);
  state.setAttribute('role', 'status');
  const row = make('div', 'stRow', body), place = make('span', '', row), site = make('button', 'ghostBtn', row), reload = make('button', 'ghostBtn', row);
  site.type = reload.type = 'button';
  const chart = make('figure', 'stChart', body), caption = make('figcaption', '', chart), captionText = make('span', '', caption), now = make('b', '', caption);
  const NS = 'http://www.w3.org/2000/svg', W = 320, H = 56;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('role', 'img');
  const path = (kind, parent = svg) => { const node = document.createElementNS(NS, 'path'); node.setAttribute('class', kind); parent.append(node); return node; };
  const need = path('need'), line = path('line'), cross = path('cross');
  chart.append(svg);
  const needText = make('p', 'stNeed', chart);
  const tiles = make('dl', 'stTiles', body);
  const tile = () => { const box = make('div', '', tiles), label = make('dt', '', box), value = make('dd', '', box); return {box, label, value}; };
  const ahead = tile(), stalls = tile(), moves = tile(), drift = tile();
  const align = make('button', 'ghostBtn', drift.box);
  align.type = 'button';
  const listHead = make('div', 'stListHead', body), listTitle = make('b', '', listHead), test = make('button', 'ghostBtn', listHead);
  test.type = 'button';
  const list = make('ul', 'stList', body), hint = make('p', 'hint', body);

  // ---- Drawing --------------------------------------------------------------
  let marks = [], hover = null;
  function draw(look) {
    marks = look.past;
    const top = Math.max(look.need * 1.5, ...marks.map(mark => mark.mbps), 1), step = W / 119;
    const y = mbps => (H - 3 - mbps / top * (H - 8)).toFixed(1), x = i => (W - (marks.length - 1 - i) * step).toFixed(1);
    line.setAttribute('d', marks.map((mark, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(mark.mbps)).join(''));
    need.setAttribute('d', look.need ? `M0 ${y(look.need)}H${W}` : '');
    const at = hover === null ? -1 : Math.round(marks.length - 1 - (1 - hover) * W / step);
    const mark = marks[at];
    cross.setAttribute('d', mark ? `M${x(at)} 0V${H}` : '');
    const last = marks.at(-1);
    put(now, mark ? L(`${Math.round((marks.length - 1 - at) / 2)} 秒前 `, `${Math.round((marks.length - 1 - at) / 2)}秒前 `) + speed(mark.mbps)
      : look.full ? L('已缓冲充足', '十分に読み込み済み') : last ? speed(last.mbps) : '—');
    svg.setAttribute('aria-label', L('近一分钟的下载速度，现在 ', '直近1分間の受信速度、現在 ') + speed(last?.mbps || 0));
  }
  svg.addEventListener('pointermove', event => { const box = svg.getBoundingClientRect(); hover = (event.clientX - box.left) / box.width; paint(); });
  for (const type of ['pointerleave', 'pointercancel']) svg.addEventListener(type, () => { hover = null; paint(); });

  const rows = [];
  function nodes(look) {
    look.nodes.forEach((node, i) => {
      const row = rows[i] ||= (() => { const box = make('li', '', list); return {box, title: make('span', '', box), code: make('small', '', box), value: make('b', '', box)}; })();
      show(row.box, true);
      row.box.classList.toggle('here', node.here);
      put(row.title, name(node.label));
      put(row.code, (node.here ? L('使用中 · ', '使用中 · ') : '') + node.label);
      put(row.value, node.testing ? L('测速中…', '測定中…') : node.failed ? L('连不上', '接続不可') : node.mbps ? speed(node.mbps) : L('未测', '未測定'));
    });
    for (const row of rows.slice(look.nodes.length)) show(row.box, false);
  }

  // ---- Keeping up -----------------------------------------------------------
  const isOpen = () => panel.classList.contains('open');
  function paint() {
    const look = window.RoomNativeVideo?.look();
    if (button.hidden === !!look) {
      if (!look && isOpen()) toggle(false);
      button.hidden = !look;
    }
    if (!look) return;
    const words = L(...STATES[look.state]);
    button.dataset.tone = TONES[look.state] || 'busy';
    put(button, L('状况', '状態'));
    const label = L('播放状况', '再生状況') + L('：', '：') + words;
    if (button.getAttribute('aria-label') !== label) { button.setAttribute('aria-label', label); button.title = label; }
    if (!isOpen()) return;
    dot.dataset.tone = button.dataset.tone;
    put(state, words);
    put(size, look.width ? look.width + ' × ' + look.height : '');
    put(reload, look.live ? L('重新连接', '再接続') : L('刷新视频', '再読み込み'));
    reload.title = look.live ? L('重新连接直播', '配信に再接続') : L('刷新并回到当前进度', '再読み込み（進行位置を維持）');
    show(site, !!look.site);
    put(site, L('用 B 站播放器', 'bilibili のプレーヤーで再生'));
    const own = !look.bare, gives = L('B 站播放器的声音网页读不到，自动识别 BPM 会停用。', 'bilibili のプレーヤーの音声はページから読み取れないため、BPMの自動検出は使えません。');
    for (const node of [chart, tiles, listHead, list]) show(node, own);
    if (!own) {
      put(place, '');
      put(hint, look.site ? L('没有拿到可以直接播放的地址，会自动重试。', '直接再生できるアドレスを取得できません。自動で再試行します。') + gives : L('这个画面由视频网站自己的播放器播放，线路由它选择，这里看不到细节。', 'この映像は動画サイトのプレーヤーが再生しています。接続先はそのプレーヤーが選ぶため、詳細は表示できません。')
        + (look.retry ? L('点「刷新视频」可以重新尝试直连。', '「再読み込み」で直接再生をもう一度試せます。') : ''));
      return;
    }
    put(place, look.site ? '' : L('线路：', 'サーバー：') + name(look.label));
    put(captionText, L('下载速度', '受信速度'));
    put(needText, look.need ? L('虚线：流畅播放需要 ', '点線：再生に必要な速度 ') + speed(look.need) : '');
    draw(look);
    put(ahead.label, L('已缓冲', '先読み')); put(ahead.value, L(`${Math.round(look.ahead)} 秒`, `${Math.round(look.ahead)}秒`));
    put(stalls.label, L('卡顿', '停止')); put(stalls.value, look.stalls ? L(`${look.stalls} 次 / ${look.still.toFixed(1)} 秒`, `${look.stalls}回 / ${look.still.toFixed(1)}秒`) : L('0 次', '0回'));
    put(moves.label, L('换线', '切り替え')); put(moves.value, L(`${look.moves} 次`, `${look.moves}回`));
    show(drift.box, look.drift !== null);
    if (look.drift !== null) { put(drift.label, L('与房间相差', 'ルームとの差')); put(drift.value, L(`${look.drift.toFixed(2)} 秒`, `${look.drift.toFixed(2)}秒`)); }
    put(align, look.aligning ? L('同步中', '同期中') : L('同步', '同期'));
    align.title = L('立即与房间进度精确对齐', 'ルームの再生位置に正確に合わせます');
    align.disabled = look.aligning || look.state !== 'good';
    put(listTitle, L('可用线路', '利用できるサーバー'));
    put(test, look.testing ? L('测速中…', '測定中…') : L('重新测速', '再測定'));
    test.disabled = look.testing || look.nodes.length < 2;
    nodes(look);
    put(hint, look.site ? gives : L('只显示这台设备的情况。变慢时会自动换到更快的线路，清晰度不变。', 'この端末の状況です。遅くなると、画質はそのままで速いサーバーに自動で切り替わります。'));
  }
  site.addEventListener('click', () => { window.RoomNativeVideo.site(); paint(); });
  reload.addEventListener('click', () => { window.RoomNativeVideo.reload(); paint(); });
  align.addEventListener('click', async () => {
    const work = window.RoomNativeVideo.align();
    paint();
    const off = await work, left = Math.abs(off).toFixed(2);
    paint();
    window.__toast?.(off === null ? L('暂时无法同步，请稍后再试', '現在は同期できません。しばらくしてからお試しください')
      : left <= .06 ? L('已与房间同步', 'ルームと同期しました')
        : L(`已调整，仍相差 ${left} 秒，可再试一次`, `調整しました。差は${left}秒です。もう一度お試しください`));
  });
  test.addEventListener('click', () => { window.RoomNativeVideo.test(); paint(); });

  function toggle(open = !isOpen()) {
    // Their buttons also close this panel, so clear the others before opening.
    if (open) window.panels?.closeOthers(panel.id);
    panel.classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
    if (open) paint();
  }
  button.addEventListener('click', () => toggle());
  for (const id of ['setBtn', 'vidBtn', 'bgmBtn', 'roomBtn', 'hudBtn', 'cPenCol', 'audienceAvatar', 'showOpen']) $(id)?.addEventListener('click', () => { if (isOpen()) toggle(false); });
  window.addEventListener('langchange', paint);
  setInterval(paint, 500);
  paint();
})();
