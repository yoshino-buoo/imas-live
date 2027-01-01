'use strict';

window.__I18N?.register?.({
  '自定义快捷短语': '定型文を編集',
  '输入新短语': '新しい定型文を入力',
  '添加': '追加',
  '完成': '完了',
  '删除': '削除',
  '最多可添加 20 条': '追加できるのは20件までです',
  '太顶了！！': 'うおおお！',
  '跳起来！': '跳べー！',
  '你已被禁言': 'チャットの送信が制限されています',
  '连接恢复后再发送': '再接続してから送信してください',
  '消息未发送，请重试': '送信できませんでした。もう一度お試しください',
  '消息未确认，请核对后再发送': '送信を確認できません。履歴を確認してから再送してください',
  '聊天暂时无法保存，消息未发送': 'チャットを保存できなかったため、送信されませんでした',
});

// The room relay owns chat history. Only confirmed messages enter the local log
// when the peer negotiated chat_ack.
window.createRoomChat = function ({sender, inRoom, connected, submit, tell, queueViewportResize, isAdmin}) {
  const byId = id => document.getElementById(id);
  const log = byId('chatLog');
  const box = byId('chatBox');
  const toggle = byId('chatBtn');
  const input = byId('chatIn');
  const bubble = byId('myBubTxt');
  const badge = byId('chatBadge');
  let unread = 0, bubbleTimer, lastBubble = null;

  function refreshBadge() {
    badge.hidden = unread <= 0;
    badge.textContent = unread > 99 ? '99+' : String(unread);
  }

  function append(line, scrollToEnd = false) {
    const nearEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 48;
    log.appendChild(line);
    while (log.childNodes.length > 80) log.firstChild.remove();
    if (scrollToEnd || nearEnd) log.scrollTop = log.scrollHeight;
  }

  // Only redraw system labels that opt in. Keep chat text, names and drafts intact.
  const systemLabels = new WeakMap();
  function system(text) {
    const line = document.createElement('div');
    line.className = 'cm sys';
    if (typeof text === 'function') {
      systemLabels.set(line, text);
      line.textContent = text();
    } else line.textContent = text;
    append(line);
  }

  // Quick phrases: ours until the visitor changes them, then their own, kept in this browser.
  const QUICK = 'imas.chatquick.v1', MOST = 20;
  const quick = byId('chatQuick'), usual = ['アイマス最高！', '太顶了！！', '最高！！', '跳起来！', '神回！', '👏👏👏'];
  let own = null, editing = false;
  try {
    const saved = JSON.parse(localStorage.getItem(QUICK));
    if (Array.isArray(saved)) own = saved.filter(text => typeof text === 'string' && text.trim()).map(text => text.slice(0, 100)).slice(0, MOST);
  } catch {}
  const phrases = () => own || usual.map(text => __T(text));
  function keep(list) {
    own = list;
    try {
      if (own) localStorage.setItem(QUICK, JSON.stringify(own));
      else localStorage.removeItem(QUICK);
    } catch {}
    paintQuick();
  }
  function paintQuick() {
    const make = (text, data, label) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = text;
      Object.assign(button.dataset, data);
      if (label) button.title = label, button.setAttribute('aria-label', label);
      // Whoever may not write can still put phrases in order.
      if ('q' in data) button.disabled = !!window.RoomVoice?.textMuted;
      return button;
    };
    quick.classList.toggle('editing', editing);
    quick.replaceChildren(...phrases().map((text, i) => editing ? make(text, {remove: i}, __T('删除') + ' ' + text) : make(text, {q: text})));
    if (!editing) { quick.append(make('', {edit: ''}, __T('自定义快捷短语'))); return; }
    const field = document.createElement('input');
    field.type = 'text';
    field.maxLength = 100;
    field.placeholder = __T('输入新短语');
    field.setAttribute('aria-label', field.placeholder);
    field.autocomplete = 'off';
    field.enterKeyHint = 'done';
    const row = document.createElement('div');
    row.append(field, make(__T('添加'), {add: ''}));
    const foot = document.createElement('div');
    foot.append(make(__T('恢复默认'), {reset: ''}), make(__T('完成'), {done: ''}));
    quick.append(row, foot);
  }
  function addPhrase() {
    const field = quick.querySelector('input'), text = field.value.replace(/\s+/g, ' ').trim();
    if (text && phrases().length >= MOST) tell(__T('最多可添加 20 条'));
    else if (text && !phrases().includes(text)) keep([...phrases(), text]);
    const next = quick.querySelector('input');
    if (phrases().includes(text)) next.value = '';
    next.focus();
  }
  function syncLanguage() {
    paintQuick();
    for (const line of log.children) {
      const label = systemLabels.get(line);
      if (label) line.textContent = label();
    }
  }
  window.addEventListener('langchange', syncLanguage);
  syncLanguage();

  function add(name, color, text, isSelf, admin) {
    const line = document.createElement('div');
    line.className = 'cm';
    const dot = document.createElement('i');
    dot.className = 'cd';
    dot.style.background = /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#e22b30';
    const now = new Date();
    const time = [now.getHours(), now.getMinutes()].map(n => String(n).padStart(2, '0')).join(':');
    line.append(dot);
    for (const [key, value] of [
      [admin ? 'cn adm' : 'cn', String(name || __T("プロデューサー")).slice(0, 12)],
      ['ct', time],
      ['cx', String(text || '').slice(0, 100)],
    ]) {
      const span = document.createElement('span');
      span.className = key;
      span.textContent = value;
      line.append(span);
    }
    append(line, isSelf);
    if (!isSelf && !box.classList.contains('open')) {
      unread++;
      refreshBadge();
    }
    return line;
  }

  function showPeer(peer, text) {
    if (!peer?.bubEl) return;
    peer.bubEl.textContent = String(text || '').slice(0, 36);
    peer.bubEl.classList.add('show');
    clearTimeout(peer.bubT);
    peer.bubT = setTimeout(() => peer.bubEl?.classList.remove('show'), 4500);
  }

  // Where the chat takes the whole screen (room-layout.css), it is a panel like the others: one at a time.
  const phone = matchMedia('(max-width:699px), (max-width:899px) and (max-height:480px)');
  function openChat(on) {
    if (on && phone.matches) window.panels?.closeOthers();
    box.classList.toggle('open', on);
    document.documentElement.classList.toggle('chat-open', on);
    toggle.classList.toggle('on', on);
    toggle.setAttribute('aria-expanded', String(on));
    if (on) {
      unread = 0;
      refreshBadge();
    }
  }

  function clearBubble() {
    clearTimeout(bubbleTimer);
    lastBubble = null;
    bubble.classList.remove('show');
  }

  function reset() {
    log.textContent = '';
    unread = 0;
    refreshBadge();
    openChat(false);
    byId('myBub').style.display = 'none';
    clearBubble();
  }

  const pending = new Map();
  let acknowledgements = false;
  let lastSend = -Infinity;

  function display(item) {
    item.line = add(item.n, item.c, item.m, true, isAdmin());
    lastBubble = item;
    bubble.textContent = item.m.slice(0, 36);
    bubble.classList.add('show');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(clearBubble, 4500);
  }

  function settle(ref, failure) {
    const item = pending.get(ref);
    if (!item) return false;
    clearTimeout(item.timer);
    pending.delete(ref);
    if (!failure) {
      if (!item.line) display(item);
    } else {
      item.line?.remove();
      if (item === lastBubble) clearBubble();
      if (item.draft && !input.value) {
        input.value = item.draft;
        tell(__T(failure));
      } else {
        // A delayed reply must not overwrite another draft.
        const text = item.m;
        system(() => __T(failure) + ' · ' + text);
      }
    }
    return true;
  }

  function send(raw, typed) {
    const text = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    if (!text) return;
    if (!inRoom()) return tell(__T("ルームに入るとチャットできます"));
    if (window.RoomVoice?.textMuted) return tell(__T('你已被禁言'));
    if (!connected()) return tell(__T('连接恢复后再发送'));
    const now = performance.now();
    if (now - lastSend < 500) return tell(__T("送信が早すぎます（0.5秒ほど待ってね）"));
    const payload = {n: sender.name || __T("プロデューサー"), c: sender.color, m: text};
    const ref = submit(payload);
    if (!ref) return tell(__T('消息未发送，请重试'));
    lastSend = now;
    const item = {...payload, draft: typed ? raw : ''};
    pending.set(ref, item);
    if (typed) {
      input.value = '';
      input.blur();
    }
    // Older relays send only negative replies. Keep the line reversible.
    if (!acknowledgements) display(item);
    item.timer = setTimeout(() => {
      settle(ref, item.line ? null : '消息未确认，请核对后再发送');
    }, 10000);
  }

  function reply(message) {
    if (message.event !== 'phx_reply' || !pending.has(message.ref)) return false;
    const {status, response} = message.payload || {};
    const reason = response?.reason;
    const failure = reason === 'chat_muted' ? '你已被禁言' :
      reason === 'chat_storage_unavailable' ? '聊天暂时无法保存，消息未发送' : '消息未发送，请重试';
    return settle(message.ref, status === 'ok' ? null : failure);
  }

  function disconnect(leave) {
    for (const [ref, item] of pending) {
      settle(ref, item.line ? null : '消息未确认，请核对后再发送');
    }
    acknowledgements = false;
    if (leave) {
      lastSend = -Infinity;
      clearBubble();
    }
  }

  if (window.ResizeObserver) {
    new ResizeObserver(queueViewportResize).observe(byId('view'));
    // Opened, turned or pushed by the keyboard, it shows the newest.
    new ResizeObserver(() => { log.scrollTop = log.scrollHeight; }).observe(log);
  }
  const viewport = window.visualViewport, root = document.documentElement;
  if (viewport) {
    const updateKeyboardInset = () => {
      const here = document.activeElement === input, typing = here && viewport.height < innerHeight - 100;
      root.style.setProperty('--chat-keyboard-inset', (here ? Math.max(0, innerHeight - viewport.height - viewport.offsetTop) : 0) + 'px');
      // What is left above the keyboard, which phones keep for messages (room-layout.css).
      if (typing) root.style.setProperty('--chat-room', viewport.height + 'px');
      else root.style.removeProperty('--chat-room');
      root.classList.toggle('chat-typing', typing);
    };
    viewport.addEventListener('resize', updateKeyboardInset);
    viewport.addEventListener('scroll', updateKeyboardInset);
    input.addEventListener('blur', updateKeyboardInset);
  }
  toggle.addEventListener('click', () => openChat(!box.classList.contains('open')));
  byId('chatMin').addEventListener('click', () => openChat(false));
  byId('chatSend').addEventListener('click', () => send(input.value, true));
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      send(input.value, true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      input.blur();
    }
  });
  quick.addEventListener('click', event => {
    const {dataset: d} = event.target.closest('button') || {};
    if (!d) return;
    if ('q' in d) { send(d.q, false); event.target.blur(); }
    else if ('add' in d) addPhrase();
    else if ('remove' in d) keep(phrases().filter((_, i) => i !== Number(d.remove)));
    else if ('reset' in d) keep(null);
    else { editing = 'edit' in d; paintQuick(); }
  });
  quick.addEventListener('keydown', event => {
    if (event.isComposing || event.target.tagName !== 'INPUT') return;
    if (event.key === 'Enter') { event.preventDefault(); addPhrase(); }
    else if (event.key === 'Escape') { event.preventDefault(); editing = false; paintQuick(); }
  });

  return {
    add, system, showPeer, open: openChat, reset, reply, disconnect,
    join(capabilities) { acknowledgements = capabilities?.includes('chat_ack') === true; },
    get myBubOn() { return !!lastBubble; },
  };
};
