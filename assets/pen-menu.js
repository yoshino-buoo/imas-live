// Light stick colours: series -> type or unit -> idol, plus the crowd around you and
// the lamps on stage.
// simulator.js owns the current colours. This file only chooses them.
(() => {
  'use strict';
  const data = window.IMAS_COLORS, pen = window.penColor;
  const $ = id => document.getElementById(id);
  const pop = $('penColPop'), body = $('pmBody'), search = $('pmSearch'), nav = $('pmNav');
  if (!data || !pen || !body) return;
  const L = (zh, ja) => window.__I18N?.lang === 'ja' ? ja : zh;
  const STORE = 'imas.pen.v1', RECENT = 8;

  // Search accepts Simplified Chinese, Japanese spellings, kana and romaji.
  const SIMPLIFIED = Object.fromEntries((
    '亜亚 來来 倉仓 優优 円圆 沢泽 澤泽 両两 児儿 広广 庭庭 庁厅 帰归 徳德 応应 恵惠 愛爱 憐怜 斉齐 斎斋 東东 桜樱 櫻樱 梅梅 楓枫 楽乐 榊榊 槙槙 様样 樋樋 ' +
    '横横 樹树 橋桥 櫂棹 歩步 毬球 気气 浜滨 渋涩 渚渚 満满 漣涟 瀬濑 灯灯 無无 猫猫 瑠琉 環环 礼礼 穂穗 竜龙 龍龙 築筑 篠筱 糸丝 紀纪 紅红 紗纱 結结 絵绘 綾绫 緋绯 緒绪 織织 ' +
    '翼翼 聖圣 脇胁 茜茜 荘庄 華华 葉叶 蒼苍 蓮莲 薫薰 藍蓝 蘭兰 衛卫 裕裕 見见 詩诗 誠诚 論论 諸诸 豊丰 貴贵 賀贺 輝辉 輿舆 辺边 遊游 郷乡 鈴铃 鋭锐 鍋锅 鐘钟 長长 間间 関关 陽阳 ' +
    '階阶 隼隼 雛雏 難难 雲云 霧雾 静静 響响 頼赖 類类 風风 颯飒 飛飞 馬马 高高 鳥鸟 鳩鸠 鶴鹤 鷹鹰 鷺鹭 麗丽 黒黑 黛黛 亀龟 双双 実实 宮宫 島岛 嵐岚 巻卷 財财 門门 凪凪 塚冢 塩盐 ' +
    '壁壁 奥奥 岡冈 峯峰 彦彦 摂摄 栄荣 浅浅 涼凉 清清 緑绿 総总 蔵藏 覇霸 観观 軍军 辻辻 闘斗 顔颜 剣剑 単单 図图 園园 堀堀 場场 夢梦 奏奏 姫姬 弥弥 悠悠'
  ).split(' ').map(pair => [...pair]));
  const ALIAS = {
    '高槻やよい':'高槻弥生', '三浦あずさ':'三浦梓', '一ノ瀬志希':'一之濑志希', '黒埼ちとせ':'黑埼千岁', '佐久間まゆ':'佐久间麻由',
    '白菊ほたる':'白菊萤', '前川みく':'前川未来', '三村かな子':'三村加奈子', '宮本フレデリカ':'宫本芙蕾德莉卡', '村松さくら':'村松樱',
    '遊佐こずえ':'游佐梢', 'アナスタシア':'阿纳斯塔西娅 安娜斯塔西娅', '橘ありす':'橘爱丽丝', '赤城みりあ':'赤城米莉亚',
    '城ヶ崎美嘉':'城崎美嘉', '城ヶ崎莉嘉':'城崎莉嘉', 'ナターリア':'娜塔莉亚', '諸星きらり':'诸星琪拉莉', '夢見りあむ':'梦见莉亚梦',
    'エミリー':'艾米莉', '徳川まつり':'德川茉莉', 'ロコ':'伴田路子', 'ジュリア':'茱莉亚', '木下ひなた':'木下雏田 木下日向', '島原エレナ':'岛原艾蕾娜 岛原埃琳娜', '福田のり子':'福田法子',
    '馬場このみ':'马场木实', '天ヶ瀬冬馬':'天濑冬马', 'ピエール':'皮埃尔', '古論クリス':'古论克里斯', '大河タケル':'大河武',
    '八宮めぐる':'八宫巡', '芹沢あさひ':'芹泽朝日', '七草にちか':'七草日花', '斑鳩ルカ':'斑鸠路加', '郁田はるき':'郁田阳希',
    '葛城リーリヤ':'葛城莉莉娅', '藤田ことね':'藤田琴音'
  };
  const fold = text => [...String(text).normalize('NFKC').toLowerCase()]
    .map(ch => SIMPLIFIED[ch] ?? (ch >= 'ァ' && ch <= 'ヶ' ? String.fromCharCode(ch.charCodeAt(0) - 96) : ch))
    .join('').replace(/[\s・·.=\-'’]/g, '');

  const people = new Map(), units = new Map();
  for (const brand of data.brands) {
    brand.idols = [];
    for (const group of brand.groups) {
      // Idols without a registered colour stay listed, after those you can pick.
      group.idols.sort((a, b) => !a.c - !b.c);
      group.brand = brand;
      if (group.c) units.set('unit:' + brand.id + ':' + group.id, group);
      for (const idol of group.idols) {
        idol.brand = brand; idol.group = group;
        idol.key = [idol.n, idol.k, idol.r, idol.r.split(' ').reverse().join(''), ALIAS[idol.n] || '', group.n].map(fold).join('\n');
        brand.idols.push(idol);
        people.set(idol.id, idol);
      }
    }
  }
  // The character page searches the same spellings.
  const byName = new Map([...people.values()].map(idol => [idol.n, idol]));
  window.imasNames = {
    fold,
    key:(name, ...more) => [byName.get(name)?.key || fold(name), ...more.map(fold)].join('\n'),
    reading:name => { const idol = byName.get(name); return idol?.r || idol?.k || ''; }
  };

  // Picks are remembered by id, with the colour they had, so a custom colour
  // chosen afterwards is never mislabelled with an idol's name.
  const item = id => {
    const idol = people.get(id), group = units.get(id);
    return idol?.c ? {id, n:idol.n, c:idol.c, brand:idol.brand, group:idol.group}
      : group ? {id, n:group.n, c:group.c, brand:group.brand, group} : null;
  };
  let state = {fav:[], recent:[], pick:{l:'Amami_Haruka', r:'Amami_Haruka'}, crowd:'brand', lights:'auto', own:['#ff2e7e', '#2e6bff']};
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    const ids = list => Array.isArray(list) ? list.filter(id => typeof id === 'string' && item(id)) : [];
    if (saved && typeof saved === 'object') state = {
      fav:ids(saved.fav), recent:ids(saved.recent).slice(0, RECENT),
      pick:{l:saved.pick?.l ?? null, r:saved.pick?.r ?? null},
      crowd:['mine','group','brand','all'].includes(saved.crowd) ? saved.crowd : 'brand',
      lights:['auto','mine','group','brand','own'].includes(saved.lights) ? saved.lights : 'auto',
      own:state.own.map((c, i) => /^#[0-9a-f]{6}$/i.test(saved.own?.[i]) ? saved.own[i] : c)
    };
  } catch {}
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch {} };
  // A light that runs through all colours lies over the one that was picked, which is kept.
  const RUNNING = [null, ['流光', '流れる光'], ['彩虹', 'レインボー']];
  const RAINBOW = ['#ff3030', '#ffd030', '#40e050', '#30d8f0', '#4060ff', '#e040f0'];
  const shown = side => pen.kinds[side] ? RAINBOW : [pen.value[side]];
  const picked = side => {
    const chosen = item(state.pick[side]);
    return chosen && chosen.c === pen.value[side].toLowerCase() ? chosen : null;
  };

  // ---- Crowd and stage lights ----------------------------------------------
  const colours = idols => [...new Set(idols.map(idol => idol.c).filter(Boolean))];
  function coloursOf(whose) {
    if (whose === 'mine') return [...shown('l'), ...shown('r')];
    if (whose === 'all') return colours([...people.values()]);
    const out = new Set();
    for (const side of ['l', 'r']) {
      const chosen = picked(side);
      if (!chosen) for (const c of shown(side)) out.add(c);
      else for (const c of colours(whose === 'group' ? chosen.group.idols : chosen.brand.idols)) out.add(c);
    }
    return [...out];
  }
  const numbers = list => list.map(c => parseInt(c.slice(1), 16));
  // A stage show brings the crowd's colours along, unless others were chosen here.
  window.__crowdPalette = show => show && state.crowd === 'brand' ? show : numbers(coloursOf(state.crowd));
  // Nothing means the built-in sets of colours.
  window.__stageLightPalette = () => state.lights === 'auto' ? null : numbers(state.lights === 'own' ? state.own : coloursOf(state.lights));

  // ---- Menu --------------------------------------------------------------
  let path = [];   // [], [brand] or [brand, group]
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (tag === 'button') node.type = 'button';
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const brandName = brand => L(brand.zh, brand.ja);
  const place = (brand, group) => [brandName(brand), group.n].filter(Boolean).join(' · ');
  function strip(list) {
    const node = el('span', 'pmStrip');
    node.setAttribute('aria-hidden', 'true');
    for (const c of list.slice(0, 7)) node.append(Object.assign(el('i'), {style:'background:' + c}));
    return node;
  }
  function choose(id) {
    const chosen = item(id);
    if (!chosen) return;
    for (const side of pen.mode === 'b' ? ['l', 'r'] : [pen.mode]) state.pick[side] = id;
    state.recent = [id, ...state.recent.filter(other => other !== id)].slice(0, RECENT);
    save();
    pen.set(chosen.c);
  }
  function tile(id, name, colour, note) {
    const row = el('div', 'pmTile'), main = el('button', 'pmPick');
    const dot = el('i', 'pmDot'), label = el('span', 'pmName', name);
    main.append(dot, label);
    if (note) label.append(el('small', '', note));
    row.append(main);
    if (!colour) {
      main.disabled = true;
      dot.classList.add('none');
      label.append(el('small', '', L('暂无应援色', 'カラー未登録')));
      return row;
    }
    dot.style.background = colour;
    main.title = name + ' ' + colour.toUpperCase();
    main.dataset.pick = id;
    main.addEventListener('click', () => choose(id));
    const star = el('button', 'pmStar', state.fav.includes(id) ? '★' : '☆');
    const labelStar = () => {
      const on = state.fav.includes(id);
      star.textContent = on ? '★' : '☆';
      star.setAttribute('aria-pressed', String(on));
      star.setAttribute('aria-label', L('收藏 ', 'お気に入り ') + name);
    };
    labelStar();
    star.addEventListener('click', () => {
      state.fav = state.fav.includes(id) ? state.fav.filter(other => other !== id) : [...state.fav, id];
      save();
      labelStar();
    });
    row.append(star);
    return row;
  }
  const idolTile = (idol, note) => tile(idol.id, idol.n, idol.c, note);
  function section(title, nodes, cls = 'pmGrid') {
    const box = el('div', cls);
    box.append(...nodes);
    if (title) body.append(el('h4', '', title));
    body.append(box);
  }
  function folder(name, count, list, open) {
    const row = el('button', 'pmFolder');
    row.append(strip(list), el('span', 'pmName', name), el('small', '', String(count)), el('b', '', '›'));
    row.addEventListener('click', open);
    return row;
  }
  function go(next) {
    path = next;
    search.value = '';
    render();
    body.scrollTop = 0;
    // The pressed folder is gone. Keep keyboard focus inside the menu.
    if (pop.classList.contains('open')) (nav.querySelector('button') || body.querySelector('button'))?.focus({preventScroll:true});
  }
  const grid = $('pcGrid');
  function render() {
    body.replaceChildren();
    nav.replaceChildren();
    const words = search.value.trim().split(/\s+/).map(fold).filter(Boolean), query = words.length, [brand, group] = path;
    nav.hidden = !!query || !brand;
    if (query) {
      const found = [...people.values()].filter(idol => words.every(word => idol.key.includes(word)))
        .sort((a, b) => !a.c - !b.c).slice(0, 60);
      if (found.length) section('', found.map(idol => idolTile(idol, place(idol.brand, idol.group))));
      else body.append(el('p', 'pmEmpty', L('没有找到，换个写法试试', '見つかりませんでした')));
    } else if (!brand) {
      for (const [title, ids] of [[L('★ 收藏', '★ お気に入り'), state.fav], [L('最近使用', '最近使った色'), state.recent]]) {
        const items = ids.map(item).filter(Boolean);
        if (items.length) section(title, items.map(x => tile(x.id, x.n, x.c)));
      }
      section(L('企划', 'ブランド'), data.brands.map(b => folder(brandName(b), b.idols.length, colours(b.idols), () => go([b]))), 'pmList');
      section(L('基础色', '基本カラー'), [grid], '');
    } else {
      const back = el('button', 'pmBack', '‹ ' + L('返回', '戻る'));
      back.addEventListener('click', () => go(path.slice(0, -1)));
      nav.append(back, el('span', '', group ? place(brand, group) : brandName(brand)));
      if (group || brand.groups.length === 1) {
        const current = group || brand.groups[0], id = 'unit:' + brand.id + ':' + current.id;
        const nodes = current.idols.map(idol => idolTile(idol));
        if (current.c) nodes.unshift(tile(id, current.n, current.c, L('组合色', 'ユニットカラー')));
        section('', nodes);
      } else {
        section('', brand.groups.map(g => folder(g.n, g.idols.length, g.c ? [g.c, ...colours(g.idols)] : colours(g.idols), () => go([brand, g]))), 'pmList');
      }
    }
    mark();
  }
  const crowdButtons = [...document.querySelectorAll('#pmCrowd button')], lightButtons = [...document.querySelectorAll('#pmLights button')];
  const lightInputs = [$('pmLight1'), $('pmLight2')], runButtons = [...pop.querySelectorAll('[data-light]')];
  function mark() {
    const {kinds} = pen, sides = {l:kinds.l ? null : picked('l'), r:kinds.r ? null : picked('r')};
    const current = pen.mode === 'r' ? sides.r : sides.l;
    for (const button of body.querySelectorAll('[data-pick]')) {
      const on = button.dataset.pick === current?.id;
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', String(on));
    }
    const names = ['l', 'r'].map(side => kinds[side] ? L(...RUNNING[kinds[side]]) : sides[side]?.n ?? pen.value[side].toUpperCase());
    $('pmNow').textContent = names[0] === names[1] ? names[0] : L('左 ', '左 ') + names[0] + ' / ' + L('右 ', '右 ') + names[1];
    for (const button of runButtons) {
      const on = (pen.mode === 'b' ? ['l', 'r'] : [pen.mode]).every(side => kinds[side] === +button.dataset.light);
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', String(on));
    }
    for (const button of crowdButtons) {
      const on = button.dataset.crowd === state.crowd;
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', String(on));
    }
    for (const button of lightButtons) {
      const on = button.dataset.lights === state.lights;
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', String(on));
    }
    lightInputs.forEach((input, i) => { input.hidden = state.lights !== 'own'; input.value = state.own[i]; });
  }
  // Pressed again, the plain colour comes back.
  for (const button of runButtons) button.addEventListener('click', () => pen.setKind(button.classList.contains('on') ? 0 : +button.dataset.light));
  for (const button of crowdButtons) button.addEventListener('click', () => {
    state.crowd = button.dataset.crowd;
    save();
    mark();
    window.__paintCrowd?.();
  });
  for (const button of lightButtons) button.addEventListener('click', () => {
    state.lights = button.dataset.lights;
    save();
    mark();
    window.__paintStageLights?.();
  });
  lightInputs.forEach((input, i) => input.addEventListener('input', () => {
    state.own[i] = input.value;
    save();
    window.__paintStageLights?.();
  }));
  search.addEventListener('input', render);
  // Space and Enter must press menu buttons, not jump. Escape steps back out.
  pop.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (search.value) { search.value = ''; render(); }
      else if (path.length) go(path.slice(0, -1));
      else { $('pcClose').click(); $('cPenCol').focus({preventScroll:true}); }
    }
    event.stopPropagation();
  });
  // Favourites and recent colours changed while a deeper page was open.
  $('cPenCol').addEventListener('click', () => {
    if (!pop.classList.contains('open')) return;
    window.panels?.closeOthers(pop.id);
    render();
  });
  // The interface takes the colour in each hand, lightened enough to read.
  const tint = () => {
    const {l, r} = pen.value;
    document.documentElement.style.setProperty('--pen-l', l);
    document.documentElement.style.setProperty('--pen-r', r);
  };
  window.addEventListener('pencolorchange', () => { mark(); tint(); window.__paintCrowd?.(); window.__paintStageLights?.(); });
  tint();
  window.addEventListener('langchange', render);
  render();
  window.__paintCrowd?.();
  window.__paintStageLights?.();
})();
