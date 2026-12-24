// The keyboard page of the settings, next to the one for the gamepad. Pick a
// row, press the new key, and it counts at once.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const ui = window.mygoActionControls, list = $('keyList'), search = $('keySearch');
  if (!ui || !list) return;
  const L = (zh, ja) => window.__I18N?.lang === 'ja' ? ja ?? zh : zh;
  const groups = {
    call:['应援动作','応援'], movement:['基础','基本'], hands:['手部','手とペンライト'],
    performance:['地下艺','ヲタ芸'], view:['视角与画面','視点と画面'], room:['房间与播放','ルームと再生']
  };
  const calls = ['clap', 'uo-spin', 'uo-break', 'fan', 'arm-press', 'headbang', 'shoulder'];
  const groupOf = item => calls.includes(item.id) ? 'call' : item.category;
  const keyNames = {BracketLeft:'[', BracketRight:']', Slash:'/', Comma:',', Period:'.', Backslash:'\\', Quote:"'", Semicolon:';', Equal:'=', Minus:'-',
    Backquote:'`', ArrowUp:'↑', ArrowDown:'↓', ArrowLeft:'←', ArrowRight:'→'};
  const keyText = code => keyNames[code] || code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'N');
  const make = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    if (tag === 'button') el.type = 'button';
    return el;
  };
  let items = new Map(), listening = '';

  const nameOf = id => { const item = items.get(id); return item ? L(item.zh, item.ja) : id; };
  const keysOf = id => [...new Set([ui.keyFor(id), ...ui.aliasesFor(id)])].filter(Boolean).map(keyText).join(' / ');
  function usedBy(id, code) {
    if (!code) return '';
    return [...items.keys()].find(other => other !== id && [ui.keyFor(other), ...ui.aliasesFor(other)].includes(code)) || '';
  }

  // There is no keyboard to press on a touch screen, so offer the keys.
  function picker(id) {
    const box = make('li', 'keyPick');
    const letters = [...'123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(c => [(/\d/.test(c) ? 'Digit' : 'Key') + c, c]);
    for (const [code, text] of [...letters, ['BracketLeft', '['], ['BracketRight', ']'], ['Escape', L('取消', '戻る')]]) {
      const button = make('button', text.length > 1 ? 'wide' : '', text);
      button.dataset.code = code;
      button.disabled = !!usedBy(id, code);
      box.append(button);
    }
    return box;
  }
  function paint() {
    items = new Map(ui.items().map(item => [item.id, item]));
    search.placeholder = L('搜索动作', '動作を検索');
    search.setAttribute('aria-label', search.placeholder);
    const query = search.value.trim().toLocaleLowerCase(), rows = document.createDocumentFragment();
    for (const [group, title] of Object.entries(groups)) {
      const found = [...items.values()].filter(item => groupOf(item) === group &&
        (!query || [item.zh, item.ja].some(text => text?.toLocaleLowerCase().includes(query))));
      if (found.length) rows.append(make('li', 'keyGroup', L(...title)));
      for (const {id} of found) {
        const row = make('li'), text = keysOf(id), on = listening === id;
        const bind = make('button', 'bind' + (on ? ' cap' : text ? '' : ' none'), on ? L('按下新按键…', 'キーを押して…') : text || L('未设置', '未割り当て'));
        const clear = make('button', 'clr', '×');
        bind.dataset.id = id;
        clear.dataset.clr = id;
        clear.disabled = !ui.keyFor(id);
        clear.setAttribute('aria-label', L('取消绑定：' + nameOf(id), nameOf(id) + 'の割り当てを外す'));
        row.append(make('span', 'nm', nameOf(id)), bind, clear);
        rows.append(row);
        if (on && matchMedia('(pointer:coarse)').matches) rows.append(picker(id));
      }
    }
    if (!rows.childNodes.length) rows.append(make('li', 'keyGroup', L('没有匹配的动作', '該当する動作がありません')));
    list.replaceChildren(rows);
  }
  function commit(keys) {
    ui.commitKeys(keys);
    dispatchEvent(new Event('shortcutschange'));
  }
  function set(id, code) {
    const keys = ui.draftKeys();
    keys.set(id, code);
    listening = '';
    commit(keys);
    paint();
  }
  function take(code) {
    if (code === 'Escape') { listening = ''; paint(); return; }
    if (!code || /^(Control|Alt|Shift|Meta)/.test(code)) return;
    if (code === 'Backspace' || code === 'Delete') { set(listening, ''); return; }
    const other = usedBy(listening, code);
    if (other) { window.__toast(L('这个键已用于「' + nameOf(other) + '」', '「' + nameOf(other) + '」に割り当て済みです')); return; }
    if (!ui.validKey(code)) { window.__toast(L('这个键不能用', 'このキーは使用できません')); return; }
    set(listening, code);
  }

  list.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.code) take(button.dataset.code);
    else if (button.dataset.clr) set(button.dataset.clr, '');
    else {
      const id = button.dataset.id;
      listening = listening === id ? '' : id;
      ui.releaseAll();
      paint();
      list.querySelector(`[data-id="${CSS.escape(id)}"]`)?.focus({preventScroll:true});
    }
  });
  window.addEventListener('keydown', event => {
    if (!listening || event.isComposing) return;
    // The page was left while a row was still waiting.
    if (event.key === 'Tab' || !list.offsetParent) { listening = ''; paint(); return; }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.ctrlKey && !event.altKey && !event.metaKey && !event.repeat) take(event.code);
  }, true);
  search.addEventListener('input', () => { listening = ''; paint(); });
  $('keyReset').addEventListener('click', () => {
    const before = ui.draftKeys();
    listening = '';
    commit(new Map());
    paint();
    window.__toast(L('键盘已恢复默认', 'キーボードを初期設定に戻しました'), L('撤销', '元に戻す'), () => { commit(before); paint(); });
  });
  for (const type of ['langchange', 'mygo:techniquesloaded']) window.addEventListener(type, paint);
  paint();
})();
