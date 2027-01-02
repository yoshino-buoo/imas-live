// The character page: everybody by series on one side, the one you are looking
// at in full on the other. Looking costs one picture. The model itself is only
// downloaded, by you and by everyone in your room, once you put it on.
window.createCharacterSelect = function (models, host) {
  'use strict';
  const {root, current, wear, state, warm} = host;
  const $ = id => document.getElementById(id);
  const L = (zh, ja) => window.__I18N?.lang === 'ja' ? ja : zh;
  const PLAIN = '#94abc4';
  const GROUPS = [
    ['765', '本家', '本家', 'ALLSTARS'],
    ['million', '剧场', 'シアター', 'MILLION LIVE!'],
    ['961', '961', '961', ''],
    ['cinderella', '346', '346', 'CINDERELLA GIRLS'],
    ['gakuen', '初星学园', '初星学園', 'GAKUEN IDOLM@STER'],
    ['shiny', '283', '283', 'SHINY COLORS'],
    ['sidem', '315', '315', 'SIDEM'],
    ['other', '其他', 'その他', '']
  ];
  const TYPES = {Princess:'#ff5a9d', Fairy:'#4d8dff', Angel:'#ffb91f', Cute:'#ff5a9d', Cool:'#4d8dff', Passion:'#ffb91f'};
  const nameOf = model => model.name; // As they are written at home. The search also knows the Chinese names.
  const make = (tag, name, text) => {
    const node = document.createElement(tag);
    if (name) node.className = name;
    if (text) node.textContent = text;
    return node;
  };
  // Dark letters on light image colours and the other way round.
  const ink = colour => {
    const [r, g, b] = [1, 3, 5].map(i => (parseInt(colour.slice(i, i + 2), 16) / 255) ** 2.2);
    return .2126 * r + .7152 * g + .0722 * b > .3 ? '#15161f' : '#fff';
  };

  const button = $('audienceAvatar'), panel = make('div', 'sheet');
  panel.id = 'avatarPanel';
  panel.dataset.nosnippet = '';
  $('vidPanel').after(panel);
  window.panels?.decorate(panel);
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', panel.id);
  button.setAttribute('aria-expanded', 'false');

  // ---- The one you are looking at ----------------------------------------
  const view = make('section', 'csView'), giant = make('span', 'csGiant'), picture = make('img', 'csFigure');
  const about = make('div', 'csAbout'), series = make('p', 'csSeries'), title = make('strong', 'csName'), reading = make('span', 'csReading');
  title.lang = 'ja';
  const put = make('button', 'csWear'), simple = make('button', 'csSimple');
  giant.setAttribute('aria-hidden', 'true');
  picture.alt = '';
  picture.decoding = 'async';
  put.type = simple.type = 'button';
  about.setAttribute('aria-live', 'polite');
  about.append(series, title, reading);
  view.append(giant, picture, about, put, simple);

  // ---- Everybody ---------------------------------------------------------
  const main = make('div', 'csMain'), tools = make('div', 'csTools'), tabs = make('nav', 'csTabs'), search = make('input', 'csSearch');
  const list = make('div', 'csList'), none = make('p', 'csNone');
  search.type = 'search';
  search.autocomplete = 'off';
  search.spellcheck = false;
  search.enterKeyHint = 'search';
  none.hidden = true;
  tools.append(tabs, search);
  main.append(tools, list);
  panel.append(view, main);

  const sections = [], cards = new Map();
  const known = window.imasNames;
  // A portrait is fetched when its card comes near the view.
  const loadPortrait = img => {
    if (!img?.dataset.src) return;
    img.src = img.dataset.src;
    delete img.dataset.src;
    portraitObserver?.unobserve(img);
  };
  const portraitObserver = 'IntersectionObserver' in window
    ? new IntersectionObserver(entries => {
        for (const entry of entries) if (entry.isIntersecting) loadPortrait(entry.target);
      }, {root: list, rootMargin: '60px 0px'})
    : null;
  for (const [id, zh, ja, latin] of GROUPS) {
    const members = models.filter(model => (GROUPS.some(([key]) => key === model.group) ? model.group : 'other') === id);
    if (!members.length) continue;
    const box = make('section', 'csGroup'), head = make('h3'), label = make('span');
    head.append(label, make('small', '', latin));
    box.append(head);
    const tab = make('button', 'csTab'), tabName = make('span');
    tab.type = 'button';
    tab.append(tabName, make('small', '', String(members.length)));
    tab.addEventListener('click', () => {
      search.value = '';
      filter();
      list.scrollTop = box.offsetTop;
      spy();
    });
    tabs.append(tab);
    const blocks = [];
    for (const type of [...Object.keys(TYPES), undefined]) {
      const some = members.filter(model => (model.type in TYPES ? model.type : undefined) === type);
      if (!some.length) continue;
      const block = make('div', 'csBlock'), grid = make('div', 'csGrid');
      if (type) {
        const heading = make('h4', '', type);
        heading.style.setProperty('--type', TYPES[type]);
        block.append(heading);
      }
      for (const model of some) grid.append(card(model));
      block.append(grid);
      box.append(block);
      blocks.push({block, ids:some.map(model => model.id)});
    }
    list.append(box);
    sections.push({box, tab, blocks, names:() => { label.textContent = tabName.textContent = L(zh, ja); }});
  }
  list.append(none);
  tabs.hidden = sections.length < 2;

  function card(model) {
    const node = make('button', 'csCard'), face = make('img'), label = make('span');
    node.type = 'button';
    face.alt = '';
    label.lang = 'ja'; // The Japanese forms of the characters, whatever the page speaks.
    face.width = face.height = 104;
    face.decoding = 'async';
    face.fetchPriority = 'low';
    if (portraitObserver) {
      face.dataset.src = root + model.id + '/portrait.webp?v=4';
      portraitObserver.observe(face);
    } else {
      face.loading = 'lazy';
      face.src = root + model.id + '/portrait.webp?v=4';
    }
    node.style.setProperty('--own', model.color || PLAIN);
    node.append(face, label);
    node.addEventListener('click', () => { if (looking === model.id) choose(model.id); else look(model.id); });
    cards.set(model.id, {model, node, face, label, key:known?.key(model.name, model.zh, model.id) ?? [model.name, model.zh, model.id].join('\n').toLowerCase()});
    return node;
  }

  let looking, warmTimer;
  function look(id) {
    looking = id;
    const model = cards.get(id)?.model;
    if (!model) return;
    loadPortrait(cards.get(id).face);
    clearTimeout(warmTimer);
    if (warm) warmTimer = setTimeout(() => warm(id), 150);
    const colour = model.color || PLAIN;
    panel.style.setProperty('--own', colour);
    panel.style.setProperty('--ink', ink(colour));
    giant.textContent = model.id.toUpperCase();
    const src = root + id + '/figure.webp?v=5';
    if (!picture.src.endsWith(src.slice(1))) {
      picture.classList.remove('in', 'face');
      picture.onload = () => picture.classList.add('in');
      // Models imported before figures were drawn only have a face.
      picture.onerror = () => {
        picture.onerror = null;
        picture.classList.add('face');
        picture.src = root + id + '/portrait.webp?v=4';
      };
      picture.fetchPriority = 'high';
      picture.src = src;
    }
    paint();
  }
  function paint() {
    const model = cards.get(looking)?.model, worn = current();
    for (const [id, {node, label, model}] of cards) {
      label.textContent = nameOf(model);
      node.classList.toggle('on', id === looking);
      node.classList.toggle('worn', id === worn);
      node.classList.toggle('loading', state(id) === 'loading');
      node.setAttribute('aria-pressed', String(id === looking));
    }
    for (const {names} of sections) names();
    if (model) {
      const group = GROUPS.find(([key]) => key === model.group);
      series.textContent = [group && L(group[1], group[2]), model.type].filter(Boolean).join(' · ');
      title.textContent = nameOf(model);
      reading.textContent = known?.reading(model.name) || '';
      put.textContent = looking === worn ? L('正在使用，回到舞台', '使用中・ステージへ戻る') : L('换上', 'このキャラにする');
    }
    simple.textContent = L('改用简易人物', 'シンプルな人物にする');
    simple.hidden = !worn;
    search.placeholder = L('搜索名字', '名前で検索');
    search.setAttribute('aria-label', search.placeholder);
    none.textContent = L('没有找到，试试假名或罗马字', '見つかりません。かなやローマ字でもどうぞ');
    const face = worn && cards.has(worn) ? `url("${new URL(root + worn + '/portrait.webp?v=4', document.baseURI)}")` : 'none';
    button.style.setProperty('--face', face);
    button.classList.toggle('loading', state(worn) === 'loading');
  }
  function choose(id) {
    if (id !== current() || state(id) === 'failed') wear(id);
    toggle(false);
    button.focus({preventScroll:true});
  }
  put.addEventListener('click', () => { if (looking) choose(looking); });
  simple.addEventListener('click', () => choose(undefined));

  // By a class, not by hidden: some styles ask the whole page for that one, and Safari would
  // look it all through again for each card, which took seconds.
  const show = (node, on) => node.classList.toggle('off', !on);
  function filter() {
    const wanted = known ? known.fold(search.value) : search.value.trim().toLowerCase();
    let first;
    for (const {box, blocks} of sections) {
      let any = false;
      for (const {block, ids} of blocks) {
        let some = false;
        for (const id of ids) {
          const {node, key} = cards.get(id), hit = !wanted || key.includes(wanted);
          show(node, hit);
          if (hit) { some = true; first ??= id; }
        }
        show(block, some);
        any ||= some;
      }
      show(box, any);
    }
    none.hidden = !!first;
    if (wanted && first) look(first);
    spy();
  }
  search.addEventListener('input', () => { list.scrollTop = 0; filter(); });

  // Mark the series that is scrolled into view.
  function spy() {
    const seen = sections.filter(({box}) => !box.classList.contains('off'));
    const end = list.scrollTop + list.clientHeight >= list.scrollHeight - 2 && list.scrollTop > 0;
    const now = end ? seen.at(-1) : seen.filter(({box}) => box.offsetTop <= list.scrollTop + 60).at(-1) || seen[0];
    for (const section of sections) {
      const newly = section === now && !section.tab.classList.contains('on');
      section.tab.classList.toggle('on', section === now);
      // There may be more series than fit side by side.
      if (newly) tabs.scrollLeft = section.tab.offsetLeft - tabs.offsetLeft - (tabs.clientWidth - section.tab.offsetWidth) / 2;
      if (section === now) section.tab.setAttribute('aria-current', 'true'); else section.tab.removeAttribute('aria-current');
    }
  }
  list.addEventListener('scroll', spy, {passive:true});

  // Arrows move between cards by where they are on screen.
  function step(from, key) {
    const a = from.getBoundingClientRect(), ax = a.x + a.width / 2, ay = a.y + a.height / 2;
    let best, least = Infinity;
    for (const {node} of cards.values()) {
      if (node === from || !node.offsetParent) continue;
      const b = node.getBoundingClientRect(), dx = b.x + b.width / 2 - ax, dy = b.y + b.height / 2 - ay;
      const along = {ArrowLeft:-dx, ArrowRight:dx, ArrowUp:-dy, ArrowDown:dy}[key], across = /Left|Right/.test(key) ? Math.abs(dy) : Math.abs(dx);
      if (along < 8 || /Left|Right/.test(key) && across > 8) continue;
      const far = along + across * 3;
      if (far < least) { least = far; best = node; }
    }
    return best;
  }
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (!search.value) return; // panels.js closes the page.
      search.value = '';
      filter();
      event.preventDefault();
    } else if (event.key.startsWith('Arrow') && event.target.classList.contains('csCard')) {
      const next = step(event.target, event.key);
      if (next) { next.focus(); look([...cards].find(([, {node}]) => node === next)[0]); }
      event.preventDefault();
    } else if (event.key === 'Enter' && event.target === search && looking && !event.isComposing) choose(looking);
    // Space and letters press buttons here instead of cheering.
    event.stopPropagation();
  });

  function toggle(open = !panel.classList.contains('open')) {
    // Their buttons also close this panel, so clear the others before opening.
    if (open) window.panels?.closeOthers(panel.id);
    panel.classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
    if (!open) return;
    search.value = '';
    filter();
    const id = cards.has(current()) ? current() : cards.has(looking) ? looking : cards.keys().next().value;
    look(id);
    const {node} = cards.get(id);
    node.scrollIntoView({block:'center'});
    spy();
    node.focus({preventScroll:true});
  }
  for (const id of ['setBtn', 'vidBtn', 'bgmBtn', 'roomBtn', 'hudBtn', 'cPenCol']) $(id)?.addEventListener('click', () => toggle(false));
  window.addEventListener('langchange', paint);
  paint();
  return {toggle, paint};
};
