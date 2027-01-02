// 在线资源: the songs kept on the server, on a page of their own behind the music page.
// Their list is fetched once the page itself is there, a tiny picture for each row when it
// comes into view, and the cover and the sound of a song only when it is played.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const L = (zh, ja) => window.__I18N?.lang === 'ja' ? ja : zh;
  const NAMES = ['在线资源', 'オンライン楽曲'];
  const panel = $('bgmPanel'), entry = $('songOpen'), find = $('songSearch'), cover = $('bgmCover'), box = $('songList'), none = $('songNone');
  const player = window.practiceMusic, {coverUrl, libraryTracks, tempoText} = window.concertCatalog;
  let songs = [], rows = null, lit = null;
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
      row.addEventListener('click', () => player.play(track));
      // Titles are found by their reading too, singers in Chinese and in Latin letters.
      rows.set(track, {track, row, pace, words:[track.title, kana, latin].map(fold).concat(artists.map(artist => key(artist))).join('\n')});
    }
    box.append(...[...rows.values()].map(({row}) => row));
  }
  function search() {
    const wanted = window.imasNames.fold(find.value);
    let found = 0;
    // By a class, not by hidden: some styles ask the whole page for that one, and Safari would
    // look it all through again for each row, which took seconds.
    for (const {row, words} of rows.values()) found += !row.classList.toggle('off', !words.includes(wanted));
    none.hidden = found > 0;
    panel.querySelector('.tabp').scrollTop = 0;
  }
  find.addEventListener('input', search);
  find.addEventListener('keydown', event => { if (event.key === 'Enter') find.blur(); });

  function show(open) {
    if (open && !rows) {
      build();
      paint(); // The song that is on may be one of them.
    }
    panel.classList.toggle('library', open);
    window.panels.behind('bgmPanel', open ? NAMES : null, () => { show(false); entry.focus({preventScroll:true}); });
    panel.querySelector('.tabp').scrollTop = 0;
  }
  entry.addEventListener('click', () => show(true));

  // The cover of the song that is on leads to its place in the list.
  cover.addEventListener('click', () => {
    show(true);
    const row = rows.get(player.on?.track)?.row;
    if (!row) return;
    if (row.classList.contains('off')) {
      find.value = '';
      search();
    }
    row.scrollIntoView({block:'center'});
  });

  function paint() {
    entry.hidden = !songs.length || !player.control;
    $('songCount').textContent = L(`${songs.length} 首`, `${songs.length}曲`);
    find.placeholder = L('搜索歌名或偶像（中文 / 日文 / 罗马音）', '曲名・アイドル名で検索');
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
    if (songs.length) player.add(songs);
  };
  if (document.readyState === 'complete') load(); else window.addEventListener('load', load, {once:true});
})();
