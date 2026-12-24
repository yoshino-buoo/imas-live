// The one-row dock: left hand, body and jump, right hand, with the calls used
// most. A tap calls once, or starts and stops a call while the toolbar's
// automatic mode is on. Everything else is under More, in the same three areas.
// It presses the same actions as the classic buttons, which stay in the page
// and return when it is switched off.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const ui = window.mygoActionControls, auto = window.__autoBeat, uo = window.__uo, engine = () => window.mygoWotagei;
  const L = (zh, ja) => window.__I18N?.lang === 'ja' ? ja : zh;
  const KEY = 'imas.controls.v1';
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch {} };

  // Places from left to right: two for the left hand, two each side of jump, two for the right hand.
  // The four in the middle are the visitor's own choice.
  const MID_KEY = 'imas.dock-middle.v1', usual = ['uo-spin', 'clap', 'headbang', 'shoulder'];
  const fixed = ['wave-left', 'arm-left', 'arm-right', 'wave-right'];
  let middle = [...usual];
  try {
    const saved = JSON.parse(read(MID_KEY)), known = new Set(ui.items().map(item => item.id));
    // Techniques arrive later than this script, so their names are taken on trust.
    if (Array.isArray(saved) && saved.length === 4 && new Set(saved).size === 4 &&
        saved.every(id => typeof id === 'string' && !fixed.includes(id) && (known.has(id) || id.startsWith('technique:')))) middle = saved;
  } catch {}
  const places = () => [...fixed.slice(0, 2), ...middle, ...fixed.slice(2)];
  const names = {
    'wave-left':['挥棒','振り'], 'wave-right':['挥棒','振り'], 'arm-left':['举挥','上げ'], 'arm-right':['举挥','上げ'],
    'uo-spin':['UO转','UO回し'], shoulder:['搭肩','肩組み'], clap:['拍手','拍手'], headbang:['甩头','ヘドバン'], lock:['锁定连跳','ジャンプ固定'], 'stop-technique':['停止地下艺','ヲタ芸を止める']
  };
  // Shorter still, for the dock itself.
  const short = {
    fan:['扇形','ワイパー'], 'arm-press':['下压','押し下げ'], 'point-wave':['手势','手の形'], lock:['锁定','ロック'], 'uo-break':['敲化棒','UO折り'],
    grip:['栏杆','柵'], 'stop-technique':['停止','停止']
  };
  // More: [page, area, title, actions]. What each hand holds is chosen directly.
  const pages = {moves:['动作','動作'], tech:['地下艺','ヲタ芸'], rest:['圈和其他','その他']};
  const sections = [
    ['moves', 'call', ['应援','コール'], 'call'],
    ['moves', 'right', ['右手','右手'], ['fan','arm-press','point','point-wave']],
    ['moves', 'mid', ['双手和身体','両手・からだ'], ['uo-spin','clap','headbang','shoulder','lock','charge','sway','grip','lift','crowd-surf']],
    ['tech', 'tech', null, 'performance'],
    ['rest', 'circle', ['圈','サークル'], 'circle'],
    ['rest', 'other', ['其他','その他'], ['photo']]
  ];
  // The same action has another name in the gamepad settings.
  const padIds = {
    jump:'jump', charge:'init', 'arm-left':'handL', 'arm-right':'handR', point:'pointR', 'wave-left':'upL', 'wave-right':'upR', lock:'lock',
    sway:'tate', headbang:'hb', shoulder:'kata', lift:'lift', clap:'clap', 'uo-spin':'uo', 'uo-break':'uoAct', fan:'fan', 'arm-press':'press',
    'item-left':'penL', 'item-right':'penR', 'point-wave':'wave', grip:'back'
  };

  const make = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    if (tag === 'button') el.type = 'button';
    return el;
  };
  const pad = $('pad'), jump = $('bJ'), dock = make('div');
  dock.id = 'dock';
  const row = make('div', 'dkRow'), more = make('div', 'dkMore'), moreButton = make('button', 'dkEnd dkMoreBtn');
  more.id = 'dockMore';
  more.hidden = true;
  more.setAttribute('role', 'dialog');
  moreButton.setAttribute('aria-controls', more.id);
  moreButton.setAttribute('aria-expanded', 'false');

  // ---- What a button says and whether it is lit -------------------------
  const items = () => new Map(ui.items().map(item => [item.id, item]));
  function nativeText(id) {
    const target = id.startsWith('technique:') ? $('wotageiActions').querySelector(`[data-technique="${id.slice(10)}"]`) : null;
    return target?.textContent.trim() || '';
  }
  function nameOf(id, item, brief) {
    if (id === 'uo-break') return uo.label;
    if (brief && short[id]) return L(...short[id]);
    if (names[id]) return L(...names[id]);
    return nativeText(id) || (item ? L(item.zh, item.ja) : id);
  }
  // Some classic buttons name their present state, such as holding the rail.
  const stateful = {'point-wave':'mHand', grip:'mGrip'};
  const stateText = id => (id === 'point-wave' ? L('手势：', '手の形：') : '') + $(stateful[id]).textContent;

  // Hints follow the device: the controller's own names while one is connected,
  // keys with a mouse or trackpad, nothing on touch screens.
  const mouse = matchMedia('(hover:hover) and (pointer:fine)');
  const keyNames = {ArrowUp:'↑', ArrowDown:'↓', ArrowLeft:'←', ArrowRight:'→', BracketLeft:'[', BracketRight:']', Slash:'/',
    Comma:',', Period:'.', Backslash:'\\', Quote:"'", Semicolon:';', Equal:'=', Backquote:'`'};
  function hint(id) {
    if (window.__gamepad?.connected) return window.__gamepad.label(padIds[id]);
    if (!mouse.matches) return '';
    const code = ui.keyFor(id);
    if (code === 'Space') return L('空格', 'Space');
    return keyNames[code] || code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'N');
  }
  function lit(id, item) {
    if (id.startsWith('technique:')) return engine()?.roomPresence?.().motion?.id === id.slice(10);
    if (id === 'uo-break') return uo.state === 'on';
    if (id === 'lock' || id === 'sway') return jump.classList.contains(id === 'lock' ? 'lock' : 'tate');
    const target = item?.targetId && $(item.targetId);
    return !!target && ['lift', 'peacock', 'oad', 'crowd-surf'].includes(id) &&
      (target.matches('.on,.pk,.riding') || target.getAttribute('aria-pressed') === 'true');
  }

  // ---- Pressing -----------------------------------------------------------
  // A finger that lands on a button may be about to scroll the panel or swipe
  // across the screen. The dock waits a moment to see whether it moves. In the
  // panel a tap counts once the finger lifts, and a held call once it rests.
  const SLOP = 9, SETTLE = 55, REST = 170, TAP = 130;
  function bind(button) {
    let pressed = null, waiting = null, lifting = 0;
    const running = () => auto.running.includes(button.dataset.action);
    function forget() {
      clearTimeout(waiting?.timer);
      waiting = null;
    }
    function up() {
      clearTimeout(lifting);
      lifting = 0;
      button.classList.remove('down');
      if (pressed) ui.release(pressed, button);
      pressed = null;
    }
    function down() {
      const id = button.dataset.action;
      if (editing >= 0) { edit(button); return; }
      if (running()) { auto.stop(id); return; }
      if (id.startsWith('technique:') && !ui.items().some(item => item.id === id)) engine()?.triggerTechnique(id.slice(10));
      else if (ui.press(id, button)) pressed = id;
      button.classList.add('down');
    }
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0 || waiting) return;
      if (lifting) up();
      if (pressed) return;
      event.preventDefault();
      try { button.setPointerCapture(event.pointerId); } catch {}
      if (event.pointerType !== 'touch') { down(); return; }
      const slot = button.classList.contains('dkSlot'), held = slot || items().get(button.dataset.action)?.hold;
      waiting = {id: event.pointerId, x: event.clientX, y: event.clientY,
        timer: held ? setTimeout(() => { waiting = null; down(); }, slot ? SETTLE : REST) : 0};
    });
    button.addEventListener('pointermove', event => {
      if (waiting?.id === event.pointerId && Math.hypot(event.clientX - waiting.x, event.clientY - waiting.y) > SLOP) forget();
    });
    button.addEventListener('pointerup', () => {
      if (!waiting) { if (!lifting) up(); return; }
      // Lifted before it counted as held: a quick tap.
      forget();
      down();
      lifting = setTimeout(up, TAP);
    });
    button.addEventListener('pointercancel', () => { forget(); up(); });
    button.addEventListener('lostpointercapture', () => { if (!waiting && !lifting) up(); });
    button.addEventListener('contextmenu', event => event.preventDefault());
    // Enter, or an assistive tool. Pointer presses were handled above.
    button.addEventListener('click', event => { if (event.detail === 0) { down(); setTimeout(up, 180); } });
    window.addEventListener('blur', () => { forget(); up(); });
  }
  function actionButton(cls) {
    const button = make('button', cls);
    button.append(make('i'), make('b'), make('kbd'));
    bind(button);
    return button;
  }
  function fill(button, id, all) {
    const item = all.get(id), full = item ? L(item.zh, item.ja) : nameOf(id), key = hint(id);
    button.dataset.action = id;
    button.dataset.icon = id;
    const slot = button.classList.contains('dkSlot'), text = stateful[id] && !slot ? stateText(id) : nameOf(id, item, slot);
    button.children[1].textContent = text;
    button.classList.toggle('long', slot && text.length > (/[a-z\u3040-\u30ff]/i.test(text) ? 5 : 4));
    button.children[2].textContent = key;
    button.classList.toggle('loops', auto.ids.includes(id));
    button.title = full + (key ? `（${key}）` : '');
    button.setAttribute('aria-label', full);
  }

  // ---- The row ------------------------------------------------------------
  const slots = places().map((_, i) => {
    const button = actionButton('dkSlot ' + (i < 2 ? 'L' : i > 5 ? 'R' : 'B'));
    button.style.gridArea = 's' + (i + 1);
    return button;
  });
  const hands = [['item-left', 'cPenL', 'mPenL', 'L'], ['item-right', 'cPenR', 'mPenR', 'R']].map(([id, source, label, side]) => {
    const button = make('button', 'dkItem ' + side);
    button.dataset.action = id;
    button.style.gridArea = 'i' + side;
    button.append(make('i'), make('b'), make('kbd'));
    button.addEventListener('click', () => ui.press(id, button));
    return {button, source:$(source), label:$(label), id};
  });
  const place = make('div', 'dkJump');
  // Three trays, so it is plain which calls share a hand.
  const trays = ['L', 'B', 'R'].map(side => make('div', 'dkTray ' + side));
  trays[0].append(hands[0].button, ...slots.slice(0, 2));
  trays[1].append(...slots.slice(2, 4), place, ...slots.slice(4, 6));
  trays[2].append(...slots.slice(6), hands[1].button);
  const techButton = make('button', 'dkEnd dkTech');
  techButton.setAttribute('aria-controls', more.id);
  techButton.setAttribute('aria-expanded', 'false');
  for (const button of [techButton, moreButton]) button.append(make('i'), make('b'));
  row.append(techButton, ...trays, moreButton);

  // ---- Breaking a UO --------------------------------------------------------
  // Always in the same place over the left hand: what a press does, and a tube
  // whose length and glow are what is left of the light.
  const uoButton = make('button', 'dkUo'), uoState = make('b'), uoTube = make('u'), uoKey = make('kbd');
  uoTube.append(make('i'));
  uoButton.append(uoState, uoKey, uoTube);
  uoButton.addEventListener('pointerdown', event => event.preventDefault());
  uoButton.addEventListener('click', () => uo.press());
  trays[0].append(uoButton);
  function paintUo() {
    const {state, level} = uo;
    uoButton.dataset.state = state;
    dock.style.setProperty('--level', state === 'on' || state === 'lighting' ? level.toFixed(2) : 0);
    uoState.textContent = uo.label + (state === 'on' ? ' ' + Math.round(level * 100) + '%' : '');
    uoKey.textContent = hint('uo-break');
    uoButton.title = uo.electric ? '' : L('敲亮手里的化棒，亮着时把旧的丢在地上重敲一对', '手のUOを折って点灯。点灯中なら古い2本を床に落として折り直す');
    paintHands();
    paintLit();
    for (const button of slots) if (button.dataset.action === 'uo-break') button.children[1].textContent = nameOf('uo-break', null, true);
  }

  // The peacock stick lies on top of what the right hand holds.
  const peacock = hand => hand.id === 'item-right' && $('cPeacock').classList.contains('pk');
  function paintHands() {
    for (const hand of hands) {
      const {button, source, label, id} = hand, fan = peacock(hand);
      const all = items().get(id);
      button.children[1].textContent = fan ? L('孔雀', '孔雀') : label.textContent;
      button.children[2].textContent = hint(id);
      button.classList.toggle('held', fan || source.matches('.on,.uo'));
      button.classList.toggle('uo', !fan && source.classList.contains('uo'));
      button.classList.toggle('glow', uo.state === 'on');
      button.title = L('点按切换：空手、应援棒、UO', '押して切替：素手・ペンラ・UO');
      button.setAttribute('aria-label', (all ? L(all.zh, all.ja) : id) + '：' + button.children[1].textContent);
    }
  }
  function paintLit() {
    const running = new Set(auto.running), all = items();
    for (const button of dock.querySelectorAll('.dkSlot,.dkAct')) {
      const id = button.dataset.action;
      button.classList.toggle('autoRun', running.has(id));
      button.classList.toggle('on', lit(id, all.get(id)));
      if (id === 'uo-break') button.setAttribute('aria-pressed', String(uo.state === 'on'));
      else if (auto.on && auto.ids.includes(id)) button.setAttribute('aria-pressed', String(running.has(id)));
      else button.removeAttribute('aria-pressed');
    }
  }
  function paint() {
    const all = items();
    slots.forEach((button, i) => fill(button, places()[i], all));
    place.dataset.key = hint('jump');
    moreButton.lastChild.textContent = L('更多', 'その他');
    techButton.lastChild.textContent = L('地下艺', 'ヲタ芸');
    more.setAttribute('aria-label', L('更多动作', 'その他のアクション'));
    paintUo();
    if (!more.hidden) paintMore();
    paintLit();
  }

  // ---- Everything else ------------------------------------------------------
  // Circle buttons change with the room and answer to long presses, so the real
  // ones are borrowed, like the jump button with its swipes.
  const borrowed = new Map();
  function borrow(el, home) {
    if (!el || el.parentNode === home) return;
    if (!borrowed.has(el)) {
      const mark = document.createComment('');
      el.before(mark);
      borrowed.set(el, mark);
    }
    home.append(el);
  }
  function giveBack() {
    for (const [el, mark] of borrowed) mark.replaceWith(el);
    borrowed.clear();
  }
  const circles = ['wotageiCircle', 'wotageiDissolve', 'wotageiWall'].map($).filter(Boolean);
  const circleBox = make('div', 'dkGrid');
  // One press of the classic button moves on by one: nothing, penlight, UO.
  function carry(hand, wanted) {
    const {source, id} = hand, now = source.classList.contains('uo') ? 2 : source.classList.contains('on') ? 1 : 0;
    const fan = peacock(hand);
    if (wanted === 'peacock') { if (!fan) ui.press('peacock', more); return; }
    for (let left = fan && now === wanted ? 3 : (wanted - now + 3) % 3; left; left--) ui.press(id, more);
  }
  function carryBox() {
    const block = make('section', 'hands');
    hands.forEach((hand, i) => {
      const line = make('div', 'dkHand ' + (i ? 'R' : 'L')), box = make('div', 'dkCarry'), name = i ? L('右手', '右手') : L('左手', '左手');
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', name);
      const choices = [[0, L('空手', '素手')], [1, L('应援棒', 'ペンラ')], [2, 'UO']];
      if (i) choices.push(['peacock', L('孔雀', '孔雀')]);
      for (const [value, text] of choices) {
        const button = make('button', '', text);
        button.dataset.carry = value;
        button.addEventListener('click', () => { carry(hand, value); paintCarry(); });
        box.append(button);
      }
      line.append(make('span', '', name), box);
      block.append(line);
    });
    return block;
  }
  function paintCarry() {
    more.querySelectorAll('.dkHand').forEach((line, i) => {
      const source = hands[i].source;
      const now = peacock(hands[i]) ? 'peacock' : source.classList.contains('uo') ? '2' : source.classList.contains('on') ? '1' : '0';
      for (const button of line.querySelectorAll('[data-carry]')) button.setAttribute('aria-pressed', String(button.dataset.carry === now));
    });
  }
  let page = 'moves';
  const body = make('div', 'dkBody');
  function pageBar() {
    const bar = make('div', 'dkPages');
    bar.setAttribute('role', 'group');
    for (const [id, title] of Object.entries(pages)) {
      const button = make('button', '', L(...title));
      button.setAttribute('aria-pressed', String(id === page));
      button.addEventListener('click', () => { page = id; paintMore(); body.scrollTop = 0; });
      bar.append(button);
    }
    return bar;
  }
  function paintMore() {
    const all = items(), focus = document.activeElement?.closest?.('.dkAct')?.dataset.action;
    const blocks = [], taken = editing >= 0 ? fixed : places();
    if (page === 'moves' && editing < 0) blocks.push(carryBox());
    for (const [on, area, title, wanted] of sections) {
      const box = wanted === 'circle' ? circleBox : make('div', 'dkGrid'), block = make('section', area);
      if (title) block.append(make('h3', '', L(...title)));
      if (wanted === 'circle') {
        // Borrowed buttons stay in the page on every tab, so their shortcuts work.
        for (const button of circles) borrow(button, circleBox);
        block.hidden = on !== page || editing >= 0 || circles.every(button => button.hidden);
        block.append(box);
        blocks.push(block);
        continue;
      }
      if (on !== page) continue;
      const ids = Array.isArray(wanted) ? wanted
        : [...all.values()].filter(item => item.id.startsWith('technique:') && item.category === wanted).map(item => item.id);
      if (wanted === 'performance') ids.push('oad', 'stop-technique');
      for (const id of ids) {
        if (taken.includes(id)) continue;
        const item = all.get(id), target = item?.targetId && $(item.targetId);
        if (!item || (id !== 'stop-technique' && target && (target.hidden || target.disabled))) continue;
        const button = actionButton('dkAct');
        fill(button, id, all);
        if (editing >= 0) button.classList.toggle('chosen', middle.includes(id));
        else if (item.closeOnPress) button.addEventListener('click', () => openMore(false));
        box.append(button);
      }
      if (area === 'other' && editing < 0) {
        const own = make('button', '', L('自定义中间按钮', '中央のボタンを変更'));
        own.addEventListener('click', () => startEditing(0));
        const keys = make('button', '', L('快捷键设置', 'キー設定')), classic = make('button', '', L('换回旧布局', '以前の配置'));
        keys.addEventListener('click', () => { openMore(false); $('actionConfigBtn').click(); });
        classic.addEventListener('click', () => choose('classic'));
        box.append(own, keys, classic);
      }
      if (!box.children.length) continue;
      block.append(box);
      blocks.push(block);
    }
    if (page === 'moves' && editing < 0) blocks.push(make('p', 'dkTip', L('带圆点的动作可以自动跟拍：先开顶部的「自动跟拍」，点一次开始，再点停止', '点の付いた動作は自動で続けられます。上の「自動モード」をオンにして、押すと開始、もう一度で停止')));
    more.classList.toggle('editing', editing >= 0);
    body.className = 'dkBody ' + page;
    body.replaceChildren(...blocks);
    more.replaceChildren(...(editing >= 0 ? [editBar()] : []), pageBar(), body);
    paintCarry();
    paintLit();
    if (focus) more.querySelector(`[data-action="${CSS.escape(focus)}"]`)?.focus({preventScroll:true});
  }
  // ---- Choosing the middle four --------------------------------------------
  // Pick a place in the dock, then an action from More. Choosing one that is
  // already in the middle swaps the two.
  let editing = -1;
  function markSlots() {
    dock.classList.toggle('editing', editing >= 0);
    slots.forEach((button, i) => button.classList.toggle('picked', editing >= 0 && i === editing + 2));
  }
  function startEditing(index) {
    for (const id of auto.running) auto.stop(id);
    editing = index;
    page = 'moves';
    markSlots();
    paintMore();
    body.scrollTop = 0;
  }
  function edit(button) {
    const at = slots.indexOf(button);
    if (at >= 2 && at <= 5) { editing = at - 2; markSlots(); return; }
    if (at >= 0) return;
    const id = button.dataset.action, other = middle.indexOf(id);
    if (other >= 0) middle[other] = middle[editing];
    middle[editing] = id;
    saveMiddle();
  }
  function saveMiddle() {
    write(MID_KEY, JSON.stringify(middle));
    const top = body.scrollTop;
    paint();
    markSlots();
    body.scrollTop = top;
  }
  function editBar() {
    const bar = make('div', 'dkEdit'), reset = make('button', '', L('恢复默认', '初期設定')), done = make('button', 'done', L('完成', '完了'));
    bar.append(make('p', '', L('先点底栏中间要换的格子，再点下面的动作', '下の中央のボタンを選び、次に置きたい動作を押します')), reset, done);
    reset.addEventListener('click', () => { middle = [...usual]; saveMiddle(); });
    done.addEventListener('click', () => openMore(false));
    return bar;
  }

  // Opens on the side of the button that was pressed, and lights that one.
  let opener = moreButton;
  function openMore(open, by = moreButton) {
    if (open === !more.hidden && (!open || by === opener)) return;
    if (open) opener = by;
    more.hidden = !open;
    more.classList.toggle('left', opener === techButton);
    if (!open && editing >= 0) { editing = -1; markSlots(); }
    for (const button of [moreButton, techButton]) button.setAttribute('aria-expanded', String(open && button === opener));
    if (open) { window.panels?.closeOthers(); paint(); }
  }
  window.panels?.glide?.(more);
  moreButton.addEventListener('click', () => {
    const open = more.hidden || opener !== moreButton;
    if (open) page = 'moves';
    openMore(open);
  });
  techButton.addEventListener('click', () => {
    if (!more.hidden && opener === techButton) { openMore(false); return; }
    page = 'tech';
    openMore(true, techButton);
    body.scrollTop = 0;
  });
  // By path, because choosing an action redraws the list the button was in.
  document.addEventListener('pointerdown', event => { if (!more.hidden && !event.composedPath().includes(dock)) openMore(false); });
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !more.hidden) { event.preventDefault(); openMore(false); opener.focus({preventScroll:true}); }
  });

  // Plugging in a controller, rebinding it or picking up a mouse changes the hints.
  window.addEventListener('gamepadlabels', () => { if (!dock.hidden) paint(); });
  mouse.addEventListener('change', () => { if (!dock.hidden) paint(); });

  // ---- Switching between the two layouts -------------------------------------
  const select = $('controlsLayout');
  // A layout somebody arranged for themselves is not replaced unasked.
  let layout = read(KEY) || (read('mygo.action-layout.v2') ? 'classic' : 'dock');
  if (layout !== 'classic') layout = 'dock';
  function apply() {
    const show = layout === 'dock';
    document.body.classList.toggle('dock-on', show);
    select.value = layout;
    dock.hidden = !show;
    if (show) { borrow(jump, place); paint(); } else { openMore(false); giveBack(); }
  }
  function choose(value) {
    layout = value;
    write(KEY, value);
    apply();
    window.__toast(value === 'dock' ? L('已换成新底栏', '新しい配置にしました')
      : L('已换回旧布局，可在「设置 → 相机」再切换', '以前の配置に戻しました。「設定 → カメラ」で切り替えられます'));
  }
  select.addEventListener('change', () => choose(select.value));
  // Saving in the shortcut dialog lays the classic buttons out again.
  $('actionConfigDialog')?.addEventListener('close', () => setTimeout(() => { if (!dock.hidden) paint(); }));

  dock.append(more, row);
  pad.append(dock);
  apply();
  for (const event of ['langchange', 'mygo:techniquesloaded']) window.addEventListener(event, () => { if (!dock.hidden) paint(); });
  window.addEventListener('uochange', () => { if (!dock.hidden) paintUo(); });
  for (const event of ['autobeatchange', 'mygo:motionchange']) window.addEventListener(event, () => { if (!dock.hidden) paintLit(); });
  // Keys and friends change these too, so the classic buttons are the source.
  const watcher = new MutationObserver(() => { if (!dock.hidden) { paintHands(); if (more.hidden) paintLit(); else refreshMore(); } });
  let queued = 0;
  function refreshMore() {
    if (queued) return;
    queued = setTimeout(() => {
      queued = 0;
      if (more.hidden || editing >= 0) return;
      for (const button of more.querySelectorAll('.dkAct')) {
        const id = button.dataset.action;
        if (stateful[id]) button.children[1].textContent = stateText(id);
      }
      paintCarry();
      paintLit();
    });
  }
  for (const id of ['cPenL', 'cPenR', 'cWave', 'cUoAct', 'cBack', 'cLift', 'cPeacock', 'wotageiOad', 'crowdSurf']) {
    if ($(id)) watcher.observe($(id), {attributes:true, attributeFilter:['class', 'aria-pressed'], childList:true, subtree:true, characterData:true});
  }
  // The tutorial's steps about the buttons, told for this layout.
  hands[0].button.id = 'dockLeft';
  hands[1].button.id = 'dockRight';
  moreButton.id = 'dockMoreBtn';
  function guide(step) {
    if (dock.hidden) return null;
    if (step === 1) return {target:'dockLeft', also:'dockRight', title:L('左手、身体、右手', '左手・からだ・右手'),
      body:L('左边管左手，右边管右手。点一下打一次。想跟着 BPM 自动打，开顶部的「自动跟拍」。最外侧切换手里的应援棒。', '左側は左手、右側は右手です。タップで1回。BPMに合わせて続けるには、上の「自動モード」をオンにします。両端でペンライトを持ち替えます。')};
    if (step === 2) return {target:'dockMoreBtn', title:L('更多动作', 'その他のアクション'),
      body:L('分成动作、地下艺、圈和其他三页。中间的 4 个按钮可以在这里换成自己常用的，旧布局也在这里换回。', '動作・ヲタ芸・その他の3ページです。中央の4つのボタンの変更や、以前の配置への切り替えもここでできます。')};
    return null;
  }
  window.__dock = {get layout() { return layout; }, get middle() { return [...middle]; }, choose, guide};
})();
