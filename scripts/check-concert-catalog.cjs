'use strict';
// Static installs, injected concert metadata and ordinary MP3s share one player.
const assert = require('node:assert/strict');
global.window = {SITE_CONFIG: {concertPack: true}};
require('../assets/concert-catalog.js');
const {installedTracks, trackUrl, fistWindows} = window.concertCatalog;
assert.deepEqual(installedTracks(null), []);
const tracks = installedTracks([
  null, 'skip.txt', 'one.MP3', 'one.MP3',
  {file:'迷星叫.mp3', title:'迷星叫', version:'a b', performance:'mayoiuta', bpm:190},
  {file:'焚音打.mp3', title:'焚音打', version:'2', performance:'tanebi', bpm:190},
]);
assert.equal(tracks.length, 3);
assert.equal(tracks[0].title, 'one');
assert.equal(tracks[0].performance, undefined);
assert.equal(trackUrl(tracks[0]), './music/one.MP3');
assert.equal(trackUrl(tracks[1]), './music/' + encodeURIComponent('迷星叫.mp3') + '?v=a%20b');
assert.equal(tracks[2].performance, 'tanebi');
assert.equal(tracks[2].bpm, 190);
// With the pack switched off, its songs play as ordinary music.
window.SITE_CONFIG.concertPack = false;
const plain = installedTracks([{file:'焚音打.mp3', performance:'tanebi', bpm:190}]);
assert.equal(plain[0].performance, undefined);
// The stage menu lists the shows by series, and those it does not know at the end.
const grouped = window.concertCatalog.stageGroups([
  ...plain, 'plain.mp3', {file:'other.mp3'}, {show:'muzyuryoku-shuttle'}, {show:'relations'},
  {show:'hanazakari'}, {show:'new'}, {show:'future', series:'cinderella'}
]);
assert.deepEqual(grouped.map(([key, rows]) => [key, rows.map(t => t.show)]), [
  ['765', ['relations']], ['million', ['hanazakari']], ['cinderella', ['muzyuryoku-shuttle', 'future']],
  ['other', ['new']]
]);
// Only a stage song with a picture has a cover.
const [covered, bare] = installedTracks([{file:'a.mp3', show:'relations', cover:'12ab'}, {file:'b.mp3', show:'new'}]);
assert.equal(window.concertCatalog.coverUrl(covered), './assets/local-shows/relations/cover.webp?v=12ab');
assert.equal(window.concertCatalog.coverUrl(bare), '');
// Songs kept on the server are fetched from a folder of their own, with a tiny picture for their list.
const [kept, plainKept] = window.concertCatalog.libraryTracks([
  {id:'cgss-1', title:'歌', bpm:150, cover:true, version:'ab'}, {id:'cgss-2', title:'曲', bpm:71, cover:false, version:'cd'}]);
assert.equal(trackUrl(kept), './assets/local-songs/cgss-1.mp3?v=ab');
assert.equal(window.concertCatalog.coverUrl(kept), './assets/local-songs/cgss-1.webp?v=ab');
assert.equal(window.concertCatalog.coverUrl(kept, true), './assets/local-songs/cgss-1-s.webp?v=ab');
assert.equal(window.concertCatalog.coverUrl(plainKept), '');
assert.deepEqual([kept.shared, kept.file], [true, 'cgss-1.mp3']);
assert.equal(plain[0].bpm, 190);
assert.deepEqual(fistWindows.mayoiuta.map(cue=>cue.id), [0]);
assert.deepEqual(fistWindows.tanebi.map(cue=>cue.id), [1,2]);
for (const {show, send, meet, hide, end} of fistWindows.tanebi) {
  assert(show < send && send < meet && meet < hide && hide < end);
}
console.log('Concert catalogue, ordinary files, versions and fist windows passed');
