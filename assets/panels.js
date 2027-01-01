// One behaviour for every panel: a titled header with a close button, Escape,
// a press on any empty area, and only one panel open at a time. Game buttons
// keep a panel open, so sliders can be adjusted while calling. ui.css lets
// presses on the video through to this handler while a panel is open.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const L = (zh, ja) => window.__I18N?.lang === 'ja' ? ja : zh;
  const toggles = {vidPanel:'vidBtn', bgmPanel:'bgmBtn', showPanel:'showOpen', roomPanel:'roomBtn', panel:'setBtn', avatarPanel:'audienceAvatar', statsPanel:'statsBtn'};
  const titles = {
    vidPanel:['播放','再生'], bgmPanel:['播放','再生'], showPanel:['播放','再生'], roomPanel:['联机房间','オンラインルーム'],
    panel:['设置','設定'], avatarPanel:['选择人物','キャラクター'], statsPanel:['播放状况','再生状況']
  };
  // What plays is chosen in one place: a video, a stage show or music. Each has a panel, and one
  // row of tabs, which moves into the one that opens. Music has a button of its own while it plays.
  const parts = {vidPanel:'vidTab', showPanel:'showOpen', bgmPanel:'bgmOpen'};
  const trigger = id => { const button = $(toggles[id] || 'cPenCol'); return id === 'showPanel' || id === 'bgmPanel' && button.hidden ? $('vidBtn') : button; };
  const isOpen = id => !!$(id)?.classList.contains('open');
  // The toolbar button also resets that panel's own state. The stage shows have none.
  const close = id => {
    if (!isOpen(id)) return;
    if (id === 'showPanel') $(id).classList.remove('open');
    else $(toggles[id]).click();
  };
  let closing = false; // Set while buttons are pressed here only to close their own panel.
  function closeOthers(keep) {
    closing = true;
    for (const id of Object.keys(toggles)) if (id !== keep) close(id);
    closing = false;
    if (keep !== 'penColPop' && isOpen('penColPop')) $('pcClose').click();
  }

  const headers = new Map();
  function label() {
    for (const [id, {title, button}] of headers) {
      title.textContent = L(...titles[id]);
      button.setAttribute('aria-label', L('关闭', '閉じる'));
    }
  }
  function decorate(panel) {
    const header = document.createElement('header'), title = document.createElement('h2'), button = document.createElement('button');
    header.className = 'shHead';
    title.id = panel.id + 'Title';
    button.type = 'button';
    button.className = 'shClose';
    button.addEventListener('click', () => { close(panel.id); trigger(panel.id).focus({preventScroll:true}); });
    header.append(title, button);
    panel.prepend(header);
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-labelledby', title.id);
    headers.set(panel.id, {title, button});
    label();
  }
  for (const id of Object.keys(toggles)) if ($(id)) decorate($(id));
  window.addEventListener('langchange', label);
  // The colour menu is older than these panels and does not know their buttons.
  for (const button of Object.values(toggles)) $(button).addEventListener('click', () => { if (!closing && isOpen('penColPop')) $('pcClose').click(); });
  window.panels = {decorate, closeOthers};
  // The other panels close each other, but do not know the stage shows.
  for (const id of ['vidBtn', 'bgmBtn', 'roomBtn', 'setBtn', 'hudBtn']) $(id).addEventListener('click', () => { if (!closing) close('showPanel'); });
  let turning = false; // Set while a tab presses the button of its panel.
  function turnTo(id) {
    if (isOpen(id)) return;
    turning = true;
    $(id).toggleAttribute('data-turned', Object.keys(parts).some(isOpen));
    if (id === 'showPanel') {
      closeOthers(id);
      $(id).classList.add('open');
    } else $(toggles[id]).click();
    turning = false;
  }
  function takeTabs(id) {
    const row = $('playTabs'), held = row.contains(document.activeElement);
    $(id).querySelector('.shHead').after(row);
    for (const [panel, tab] of Object.entries(parts)) $(tab).setAttribute('aria-pressed', String(panel === id));
    if (held) $(parts[id]).focus({preventScroll:true});
  }
  for (const [id, tab] of Object.entries(parts)) $(tab).addEventListener('click', () => turnTo(id));
  window.panels.toggle = id => isOpen(id) ? close(id) : turnTo(id); // For a key of its own.
  // One button opens them, and closes whichever is open.
  $('vidBtn').addEventListener('click', event => {
    if (turning || closing || !['showPanel', 'bgmPanel'].some(id => isOpen(id) && trigger(id) === $('vidBtn'))) return;
    event.stopImmediatePropagation();
    closeOthers();
  }, true);

  const occupied = 'button, a, input, select, textarea, label, summary, dialog, [role="dialog"], [role="listbox"], .sheet, #chatBox, #tut, #hero, #toast, #bgmCd';
  document.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary || !(event.target instanceof Element)) return;
    if (event.target === $('hero')) { $('heroSkip').click(); return; }
    if (!event.target.closest(occupied)) closeOthers();
  });
  // A press leaves its button focused, and browsers would frame it from the next game key on.
  // Who gets about with Tab keeps the frame.
  let byHand = false;
  document.addEventListener('pointerdown', () => { byHand = true; }, true);
  window.addEventListener('keydown', event => {
    if (event.key === 'Tab') byHand = false;
    if (byHand && event.key !== 'Enter' && document.activeElement?.matches('#bar button, #topR button, #dock button, #pad button')) document.activeElement.blur();
  }, true);
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    const open = [...Object.keys(toggles), 'penColPop'].find(isOpen);
    if (!open) return;
    event.preventDefault();
    closeOthers();
    if (!byHand) trigger(open).focus({preventScroll:true});
  });

  // ---- Where panels open ---------------------------------------------------
  // Under their own button on wide screens, but short of the middle, where the
  // player stands, and above the dock if that leaves a useful height. Phones
  // get a sheet at the bottom instead, lifted over the keyboard (ui.css).
  const wide = matchMedia('(min-width:700px)'), calm = matchMedia('(prefers-reduced-motion:reduce)');
  const GAP = 12, STAGE = 90, USEFUL = 380;
  const popups = {...toggles, penColPop:'cPenCol'};
  delete popups.avatarPanel; // A page of its own.
  function place(id) {
    // Turning from one tab to another keeps the place.
    const panel = $(id), button = (parts[id] && !$('vidBtn').hidden ? $('vidBtn') : trigger(id)).getBoundingClientRect();
    if (!wide.matches || !button.width) return;
    const last = button.left > innerWidth / 2 ? innerWidth - GAP : innerWidth / 2 - STAGE;
    panel.style.setProperty('--x', Math.round(Math.max(GAP, Math.min(button.left - 5, last - panel.offsetWidth))) + 'px');
    const top = panel.offsetTop, dock = document.querySelector('.dkRow')?.getBoundingClientRect();
    const above = dock?.height ? dock.top - GAP - top : 0;
    panel.style.setProperty('--room', Math.round(above >= USEFUL ? above : innerHeight - GAP - top) + 'px');
  }
  const placeOpen = () => { for (const id of Object.keys(popups)) if (isOpen(id)) place(id); };
  window.addEventListener('load', placeOpen); // One is open from the start, before the dock is there.
  for (const id of Object.keys(popups)) new MutationObserver(() => {
    if (isOpen(id)) {
      if (parts[id]) takeTabs(id);
      place(id);
    }
    else $(id).removeAttribute('data-turned');
    // The tutorial closes panels without telling their buttons.
    if (!isOpen(id) && $(popups[id]).getAttribute('aria-expanded') === 'true') $(popups[id]).setAttribute('aria-expanded', 'false');
  }).observe($(id), {attributes:true, attributeFilter:['class']});
  window.addEventListener('resize', placeOpen);
  // The chat ends above the dock on tablets (room-layout.css).
  new ResizeObserver(() => document.documentElement.style.setProperty('--dock-space', $('pad').offsetHeight + 'px')).observe($('pad'));
  new ResizeObserver(placeOpen).observe($('bar'));

  // A panel whose content grows or shrinks glides to its new height.
  function glide(panel) {
    let last = 0, motion = null;
    new ResizeObserver(() => {
      if (motion) return;
      const now = panel.offsetHeight, from = last;
      last = now;
      if (!from || !now || Math.abs(now - from) < 3 || calm.matches) return;
      motion = panel.animate([{height:from + 'px'}, {height:now + 'px'}], {duration:170, easing:'cubic-bezier(.2,.7,.3,1)'});
      motion.onfinish = motion.oncancel = () => { motion = null; last = panel.offsetHeight; };
    }).observe(panel);
  }
  for (const id of ['vidPanel', 'bgmPanel', 'showPanel', 'roomPanel']) glide($(id));
  window.panels.glide = glide;

  const viewport = window.visualViewport;
  if (viewport) {
    const lift = () => {
      const typing = document.activeElement?.closest?.('.sheet,#penColPop');
      document.documentElement.style.setProperty('--keyboard', (typing ? Math.max(0, Math.round(innerHeight - viewport.height - viewport.offsetTop)) : 0) + 'px');
    };
    for (const type of ['resize', 'scroll']) viewport.addEventListener(type, lift);
    document.addEventListener('focusout', () => setTimeout(lift));
  }

  // Safari on touch screens reports a pinch with events of its own. Trackpads on
  // a Mac send them too and may still zoom.
  for (const type of ['gesturestart', 'gesturechange']) {
    document.addEventListener(type, event => { if (matchMedia('(pointer:coarse)').matches) event.preventDefault(); }, {passive:false});
  }

  // Buttons shrink to icons when space runs out. Their text becomes the tooltip.
  for (const box of [$('bar'), $('topR')]) box.addEventListener('pointerover', event => {
    const button = event.target.closest('.b');
    if (button && !['statsBtn', 'wotageiTempo', 'stageBtn', 'autoBeat', 'autoTempo', 'tempoOctave'].includes(button.id)) button.title = button.textContent.replace(/\s+/g, ' ').trim();
  });

  // ---- One line of tools ----------------------------------------------------
  // Phones held upright have rows of their own.
  const groups = [...document.querySelectorAll('#bar .grp')], right = $('topR'), steps = ['fit1', 'fit2', 'fit3', 'fit4'];
  function fit() {
    const {classList} = document.body;
    const room = () => $('bar').style.setProperty('--toolbar-right', Math.ceil(right.getBoundingClientRect().width + 20) + 'px');
    classList.remove(...steps);
    if (innerWidth < 700 || classList.contains('hud2')) return;
    room();
    for (const step of steps) {
      if (groups[1].offsetTop < groups[0].offsetTop + groups[0].offsetHeight / 2) break;
      classList.add(step);
      room();
    }
  }
  const watch = new ResizeObserver(fit);
  for (const part of [$('bar'), right, ...groups]) watch.observe(part);
  fit();

  // ---- Stage switch -------------------------------------------------------
  const stage = $('stageBtn');
  const stageName = mode => mode === 'deep' ? L('原舞台', '標準ステージ') : L('近屏舞台', '近距離ステージ');
  const other = () => window.__stageMode.value === 'deep' ? 'near' : 'deep';
  function paintStage() {
    stage.textContent = stageName(window.__stageMode.value);
    stage.dataset.stage = window.__stageMode.value;
    stage.title = L('切换到', '') + stageName(other()) + L('', 'に切り替え');
    stage.setAttribute('aria-label', stage.textContent + L('，', '、') + stage.title);
  }
  stage.addEventListener('click', () => {
    window.__stageMode.set(other());
    window.__toast(L('已切换到', '') + stageName(window.__stageMode.value) + L('', 'に切り替えました'));
  });
  window.addEventListener('stagechange', paintStage);
  window.addEventListener('langchange', paintStage);
  paintStage();

  // ---- Automatic calls ----------------------------------------------------
  const auto = $('autoBeat'), beat = window.__autoBeat;
  function paintAuto() {
    auto.setAttribute('aria-pressed', String(beat.on));
    auto.title = beat.on ? L('动作点一次开始，再点一次停止', '一度押すと開始、もう一度押すと停止') : L('让需要连点的动作自动跟着 BPM 打', '連打の動作をBPMに合わせて自動で続ける');
    const running = new Set(beat.running);
    for (const button of $('pad').querySelectorAll('[data-action]')) button.classList.toggle('autoRun', running.has(button.dataset.action));
  }
  auto.addEventListener('click', () => {
    beat.set(!beat.on);
    window.__toast(beat.on ? L('自动跟拍已开启：动作点一次开始，再点一次停止', '自動モード：一度押すと開始、もう一度押すと停止') : L('自动跟拍已关闭', '自動モードを終了しました'));
  });
  for (const event of ['autobeatchange', 'langchange', 'mygo:techniquesloaded']) window.addEventListener(event, paintAuto);
  paintAuto();
})();
