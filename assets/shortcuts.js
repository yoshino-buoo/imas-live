// The keyboard shortcut settings. Pick an action, press its new key, save.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const ui = window.mygoActionControls, dialog = $('shortcutDialog'), list = $('shortcutList'), search = $('shortcutSearch');
  if (!ui || !dialog) return;
  const L = (zh, ja) => window.__I18N?.lang === 'ja' ? ja ?? zh : zh;
  const groups = {
    all:['全部','すべて'], call:['应援动作','応援'], movement:['基础','基本'], hands:['手部','手とペンライト'],
    performance:['地下艺','ヲタ芸'], view:['视角与画面','視点と画面'], room:['房间与播放','ルームと再生']
  };
  const calls = ['clap', 'uo-spin', 'uo-break', 'fan', 'arm-press', 'headbang', 'shoulder'];
  const groupOf = item => calls.includes(item.id) ? 'call' : item.category;
  const keyNames = {BracketLeft:'[', BracketRight:']', Slash:'/', Comma:',', Period:'.', Backslash:'\\', Quote:"'", Semicolon:';', Equal:'=',
    Backquote:'`', ArrowUp:'↑', ArrowDown:'↓', ArrowLeft:'←', ArrowRight:'→'};
  const keyText = code => keyNames[code] || code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'N');
  const make = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    if (tag === 'button') el.type = 'button';
    return el;
  };
  let items = new Map(), keys = new Map(), group = 'all', listening = '', timer = 0;

  const nameOf = id => { const item = items.get(id); return item ? L(item.zh, item.ja) : id; };
  const keysOf = id => [...ui.lookupKeys(id, keys), ...(id === 'photo' ? ui.aliasesFor(id) : [])].map(keyText).join(' / ');
  function notify(text = '') {
    clearTimeout(timer);
    $('shortcutStatus').textContent = text;
    $('shortcutStatus').hidden = !text;
    if (text) timer = setTimeout(notify, 2400);
  }
  function usedBy(id, code) {
    if (!code) return '';
    if (ui.aliasesFor('photo').includes(code)) return 'photo';
    return [...items.keys()].find(other => other !== id && ui.lookupKeys(other, keys).includes(code)) || '';
  }

  function paint() {
    const query = search.value.trim().toLocaleLowerCase(), rows = document.createDocumentFragment();
    for (const item of items.values()) {
      if (query ? ![item.zh, item.ja].some(text => text?.toLocaleLowerCase().includes(query)) : group !== 'all' && groupOf(item) !== group) continue;
      const row = make('div', 'scRow'), label = keysOf(item.id), key = make('button', 'scKey', listening === item.id ? '…' : label || '—');
      key.dataset.keyFor = item.id;
      key.classList.toggle('unset', !label);
      key.classList.toggle('listening', listening === item.id);
      key.setAttribute('aria-label', nameOf(item.id) + L(' 快捷键', ' キー') + (label ? ' ' + label : ''));
      row.append(make('span', '', nameOf(item.id)), key);
      rows.append(row);
    }
    if (!rows.childNodes.length) rows.append(make('p', '', L('没有匹配的动作', '該当する動作がありません')));
    list.replaceChildren(rows);
    for (const button of $('shortcutTabs').children) button.setAttribute('aria-pressed', String(!query && button.dataset.group === group));
  }
  function paintTabs() {
    search.placeholder = L('搜索动作', '動作を検索');
    search.setAttribute('aria-label', search.placeholder);
    $('shortcutTabs').replaceChildren(...Object.entries(groups).map(([id, text]) => {
      const button = make('button', '', L(...text));
      button.dataset.group = id;
      return button;
    }));
  }

  // ---- Taking a new key ---------------------------------------------------
  function stop() {
    listening = '';
    $('shortcutKeys').hidden = true;
    notify();
  }
  function bind(code) {
    if (code === 'Escape') { stop(); paint(); return; }
    if (!code || /^(Control|Alt|Shift|Meta)/.test(code)) return;
    if (code === 'Backspace' || code === 'Delete') code = '';
    const other = usedBy(listening, code);
    if (other) { notify(L('快捷键已用于「' + nameOf(other) + '」', '「' + nameOf(other) + '」に割り当て済みです')); return; }
    if (code && !ui.validKey(code)) { notify(L('此按键不可用', 'このキーは使用できません')); return; }
    keys.set(listening, code);
    stop();
    paint();
  }
  function listen(id) {
    const again = listening === id;
    stop();
    if (!again) listening = id;
    paint();
    if (again) return;
    list.querySelector('.scKey.listening')?.focus({preventScroll:true});
    if (!matchMedia('(pointer:coarse)').matches) { notify(L('按下快捷键，退格清除', 'キーを押すか、Backspace で解除')); return; }
    // No keyboard to press on a touch screen, so offer the keys.
    const letters = [...'123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(c => [(/\d/.test(c) ? 'Digit' : 'Key') + c, c]);
    const more = [['BracketLeft', '['], ['BracketRight', ']'], ['Backspace', L('清除', '解除')], ['Escape', L('取消', '戻る')]];
    $('shortcutKeys').replaceChildren(...[...letters, ...more].map(([code, text]) => {
      const button = make('button', text.length > 1 ? 'wide' : '', text);
      button.dataset.code = code;
      button.disabled = !!usedBy(id, code);
      return button;
    }));
    $('shortcutKeys').hidden = false;
  }

  dialog.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.code) bind(button.dataset.code);
    else if (button.dataset.keyFor) listen(button.dataset.keyFor);
    else if (button.dataset.group) { stop(); group = button.dataset.group; search.value = ''; paint(); list.scrollTop = 0; }
    else if (button.id === 'shortcutReset') { stop(); keys = new Map(); paint(); }
    else if (button.id === 'shortcutSave') { ui.commitKeys(keys); dialog.close(); }
    else if (button.id === 'shortcutCancel') dialog.close();
  });
  window.addEventListener('keydown', event => {
    if (!dialog.open || !listening || event.isComposing) return;
    if (event.key === 'Tab') { stop(); paint(); return; }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.ctrlKey && !event.altKey && !event.metaKey && !event.repeat) bind(event.code);
  }, true);
  search.addEventListener('input', () => { stop(); paint(); list.scrollTop = 0; });
  dialog.addEventListener('close', stop);
  function refresh() {
    items = new Map(ui.items().map(item => [item.id, item]));
    paintTabs();
    paint();
  }
  for (const type of ['langchange', 'mygo:techniquesloaded']) window.addEventListener(type, () => { if (dialog.open) { stop(); refresh(); } });

  window.__shortcuts = {
    open() {
      ui.releaseAll();
      keys = ui.draftKeys();
      group = 'all';
      search.value = '';
      refresh();
      dialog.showModal();
      list.scrollTop = 0;
      $('shortcutCancel').focus({preventScroll:true});
    }
  };
})();
