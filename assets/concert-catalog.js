// The player and the audience read from the same concert definitions.
window.concertCatalog = (() => {
  'use strict';
  // These are presentation seconds. The score's 38 ms offset only applies to notes.
  // Arm the receiving side slightly early so room clock skew cannot lose a tap.
  const fistWindows={
    mayoiuta:[{id:0,show:4555/60,hide:4785/60,end:4836/60}],
    tanebi:[
      {id:1,show:16.74,send:17.79,meet:18.19,hide:22.29,end:23.59},
      {id:2,show:283.24,send:284.85,meet:285.39,hide:292.60,end:294.34}
    ]
  };

  function trackUrl(track) {
    const version = track.version ? "?v=" + encodeURIComponent(track.version) : "";
    return (track.library ? "./assets/local-songs/" : "./music/") + encodeURIComponent(track.file) + version;
  }

  function installedTracks(list) {
    if (!Array.isArray(list)) return [];
    const tracks = [];
    list.forEach(item => {
      if (!item) return;
      const file = typeof item === "string" ? item : item.file;
      if (!file || !/\.mp3$/i.test(file)) return;
      const key = "dir:" + file;
      if (tracks.some(t => t.key === key)) return;
      const title = (typeof item === "object" && item.title) ? item.title : file.replace(/\.mp3$/i, "");
      const bpm = (typeof item === "object" && Number.isFinite(+item.bpm)) ? +item.bpm : null;
      tracks.push({ key, file, title, bpm, tempi: item.tempi, fileObj: null, shared: true,
                    performance: window.SITE_CONFIG?.concertPack ? item.performance : undefined,
                    show: window.SITE_CONFIG?.concertPack ? undefined : item.show, version: item.version, cover: item.cover });
    });
    return tracks;
  }

  // The songs kept on the server, as assets/local-songs/index.json lists them.
  const libraryTracks = list => list.map(song => ({
    key: 'song:' + song.id, file: song.id + '.mp3', title: song.title, bpm: song.bpm, fileObj: null, shared: true,
    version: song.version, library: song
  }));

  // Older playlist entries have no series metadata. Keep unknown shows selectable.
  const seriesById = new Map([
    ['relations', '765'],
    ...['denpa-kanshou', 'diamond-joker', 'hanamuke-no-tori', 'hanazakari', 'hyakka-gekka', 'iv', 'kimi-hanabi'].map(id => [id, 'million']),
    ...['brand-new', 'muzyuryoku-shuttle', 'nation-blue', 'otahen-anthem', 'sunshine-see-may', 'tulip'].map(id => [id, 'cinderella']),
    ...['countdown-love', 'deinei-meimei', 'summer-night-paradise'].map(id => [id, 'shiny'])
  ]);
  function stageGroups(list) {
    const groups = new Map(['765', 'million', 'cinderella', 'shiny', 'other'].map(id => [id, []]));
    for (const track of list) {
      if (!track?.show) continue;
      const series = track.series || seriesById.get(track.show);
      (groups.get(series) || groups.get('other')).push(track);
    }
    return [...groups].filter(([, tracks]) => tracks.length);
  }

  // "126 BPM", or "123–151 BPM" for a song that changes its tempo.
  function tempoText(track) {
    const paces = track.tempi?.map(([, pace]) => pace) || (track.bpm ? [+track.bpm] : []);
    if (!paces.length) return '';
    const low = Math.min(...paces), high = Math.max(...paces);
    return (low === high ? low : low + '–' + high) + ' BPM';
  }

  // The picture of a song, or nothing where it has none. Songs of the library have a tiny one for their list as well.
  const coverUrl = (track, small) => track.library?.cover ? `./assets/local-songs/${track.library.id}${small ? '-s' : ''}.webp?v=${track.version}`
    : track.show && track.cover ? `./assets/local-shows/${track.show}/cover.webp?v=${track.cover}` : '';

  return {installedTracks, libraryTracks, trackUrl, fistWindows, stageGroups, tempoText, coverUrl};
})();
