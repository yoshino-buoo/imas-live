// 在线资源: the songs kept on the server, on a page of their own behind the music page.
// Their list is fetched once the page itself is there, a tiny picture for each row when it
// comes into view, and the cover and the sound of a song only when it is played.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const L = (zh, ja) => window.__I18N?.lang === 'ja' ? ja : zh;
  const NAMES = ['在线资源', 'オンライン楽曲'];
  const SERIES = {million:['剧场', 'シアター'], cinderella:['346', '346']}; // Named as on the wall of stage shows.
  const panel = $('bgmPanel'), pane = panel.querySelector('.tabp'), entry = $('songOpen'), find = $('songSearch'), series = $('songSeries'), cover = $('bgmCover'), box = $('songList'), none = $('songNone');
  const player = window.practiceMusic, {coverUrl, libraryTracks, tempoText} = window.concertCatalog;
  let songs = [], rows = null, lit = null, groups = [], wide = 0;
  if (window.SITE_CONFIG?.concertPack) return; // The original edition has songs of its own.

  function build() {
    const {fold, key} = window.imasNames;
    rows = new Map();
    for (const track of songs) {
      const {artists, kana, latin} = track.library;
      const row = document.createElement('button'), cover = document.createElement('span'), text = document.createElement('span');
      const name = document.createElement('b'), who = document.createElement('small'), pace = document.createElement('span');
      row.type = 'button';
      row.className = 'songRow';
      cover.className = 'showCover';
      const picture = coverUrl(track, true);
      if (picture) cover.append(Object.assign(new Image(), {loading:'lazy', decoding:'async', alt:'', src:picture}));
      name.textContent = track.title;
      who.textContent = artists.join('、');
      text.append(name, who);
      pace.className = 'songPace';
      pace.textContent = tempoText(track);
      row.append(cover, text, pace);
      row.addEventListener('click', () => player.play(track, series.value)); // What is listed now follows it.
      // Titles are found by their reading too, singers in Chinese and in Latin letters.
      rows.set(track, {track, row, pace, words:[track.title, kana, latin].map(fold).concat(artists.map(artist => key(artist))).join('\n')});
    }
    const all = [...rows.values()].map(({row}) => row);
    while (all.length) {
      const group = document.createElement('div');
      group.append(...all.splice(0, 10));
      groups.push(group);
    }
    box.append(...groups);
  }
  // Only the groups near the view are there, the others keep their place empty. Otherwise each move of
  // the progress bar above takes the browser through all songs again, and the stage behind stutters.
  const SPARE = 1500; // Kept ready above and below, for quick scrolling.
  let ends = []; // Where each group ends in the list.
  function near() {
    if (!box.offsetWidth) return;
    const view = pane.getBoundingClientRect(), top = box.getBoundingClientRect().top - view.top;
    groups.forEach((group, i) => group.classList.toggle('away', top + ends[i] < -SPARE || top + (ends[i - 1] || 0) > view.height + SPARE));
  }
  // A title may need two lines: so all are shown for a moment to see how tall each group is.
  function measure() {
    if (!box.offsetWidth) return;
    wide = box.offsetWidth;
    for (const group of groups) group.classList.remove('away');
    const heights = groups.map(group => group.getBoundingClientRect().height);
    let end = 0;
    ends = heights.map(height => end += height);
    groups.forEach((group, i) => group.style.setProperty('--tall', heights[i] + 'px'));
    near();
  }
  pane.addEventListener('scroll', () => { if (rows) near(); }, {passive:true});
  new ResizeObserver(() => { if (rows && box.offsetWidth !== wide) measure(); }).observe(box);

  function search() {
    const wanted = window.imasNames.fold(find.value);
    let found = 0;
    // By a class, not by hidden: some styles ask for that one with :has(), and Safari would go
    // through them again for each row, which took seconds.
    for (const [{library}, {row, words}] of rows) {
      const fits = (!series.value || library.series === series.value) && words.includes(wanted);
      found += !row.classList.toggle('off', !fits);
    }
    none.hidden = found > 0;
    pane.scrollTop = 0;
    measure();
  }
  find.addEventListener('input', search);
  series.addEventListener('change', search);
  find.addEventListener('keydown', event => { if (event.key === 'Enter') find.blur(); });

  function show(open) {
    const first = open && !rows;
    if (first) {
      build();
      paint(); // The song that is on may be one of them.
    }
    panel.classList.toggle('library', open);
    window.panels.behind('bgmPanel', open ? NAMES : null, () => { show(false); entry.focus({preventScroll:true}); });
    pane.scrollTop = 0;
    if (first) measure();
    else if (open) near();
  }
  entry.addEventListener('click', () => show(true));

  // Back to the list the present song was chosen from.
  function restore() {
    show(true);
    find.value = '';
    series.value = player.from;
    search();
  }
  panel.addEventListener('opened', () => {
    if (!entry.hidden && player.on?.track.library) restore();
    else if (rows) near();
  });
  // The cover of the song that is on leads to its place in there.
  cover.addEventListener('click', () => {
    restore();
    const row = rows.get(player.on?.track)?.row;
    if (!row) return;
    row.parentElement.classList.remove('away');
    row.scrollIntoView({block:'center'});
    near();
  });

  function paint() {
    entry.hidden = !songs.length || !player.control;
    $('songCount').textContent = L(`${songs.length} 首`, `${songs.length}曲`);
    find.placeholder = L('搜索歌名或偶像', '曲名・アイドル名で検索');
    series.setAttribute('aria-label', L('企划', 'シリーズ'));
    for (const option of series.options) {
      const name = L(...SERIES[option.value] || ['全部', 'すべて']);
      if (option.textContent !== name) option.textContent = name; // It may be open just now.
    }
    find.setAttribute('aria-label', L('搜索歌曲', '曲を検索'));
    none.textContent = L('没有找到', '見つかりません');
    if (entry.hidden && panel.classList.contains('library')) show(false);
    cover.disabled = entry.hidden || !player.on?.track.library;
    cover.setAttribute('aria-label', L('在列表中显示这首歌', 'この曲を一覧で表示'));
    if (!rows) return;
    const now = rows.get(player.on?.track) || null;
    if (lit && lit !== now) {
      lit.row.removeAttribute('aria-current');
      lit.pace.textContent = tempoText(lit.track);
    }
    if (now) {
      now.row.setAttribute('aria-current', 'true');
      now.pace.textContent = player.fetched === null ? tempoText(now.track) : player.fetched + '%';
    }
    lit = now;
  }
  for (const event of ['nowplaying', 'langchange']) window.addEventListener(event, paint);

  const load = async () => {
    try {
      const answer = await fetch('./assets/local-songs/index.json', {cache:'no-cache'});
      if (answer.ok) songs = libraryTracks(await answer.json());
    } catch {} // A copy without a server has none.
    const there = Object.keys(SERIES).filter(id => songs.some(({library}) => library.series === id));
    series.append(...['', ...there].map(id => Object.assign(document.createElement('option'), {value:id})));
    series.hidden = there.length < 2;
    if (songs.length) player.add(songs);
  };
  if (document.readyState === 'complete') load(); else window.addEventListener('load', load, {once:true});
})();
