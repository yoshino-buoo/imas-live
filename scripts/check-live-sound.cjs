'use strict';
// Sound taken out of a live's MP4 segments, on a small broadcast made here.
const assert = require('node:assert/strict');
globalThis.window = globalThis;
require('../assets/live-sound.js');
const {soundTrack, soundFrames, follow} = window.__liveSound;

const u32 = (...values) => Buffer.concat(values.map(value => { const b = Buffer.alloc(4); b.writeInt32BE(value | 0); return b; }));
const box = (type, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([u32(body.length + 8), Buffer.from(type, 'latin1'), body]); };
const buffer = data => data.buffer.slice(data.byteOffset, data.byteOffset + data.length);

// AAC-LC, 48 kHz, stereo, as track 2 behind a picture track.
const esds = box('esds', u32(0), Buffer.from([3, 0x19, 0, 0, 0, 4, 0x11, 0x40, 0x15, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0x80, 0x80, 0x80, 2, 0x11, 0x90, 6, 1, 2]));
const tkhd = id => box('tkhd', u32(0, 0, 0, id), Buffer.alloc(68));
const header = Buffer.concat([box('ftyp', Buffer.from('iso5')), box('moov',
  box('trak', tkhd(1), box('mdia', box('minf', box('stbl', box('stsd', u32(0, 1), box('avc1', Buffer.alloc(78))))))),
  box('trak', tkhd(2), box('mdia', box('minf', box('stbl', box('stsd', u32(0, 1), box('mp4a', Buffer.alloc(28), esds)))))),
  box('mvex', box('trex', u32(0, 1, 1, 0, 0, 0)), box('trex', u32(0, 2, 1, 0, 0, 0))))]);
const info = soundTrack(buffer(header));
assert.deepEqual(info, {track: 2, profile: 2, rate: 3, channels: 2, size: 0});
assert.equal(soundTrack(buffer(box('moov', box('trak', tkhd(1))))), null);

// Two fragments; sound lies behind the picture in each.
function segment(first) {
  const parts = [];
  for (let part = 0; part < 2; part++) {
    const sounds = [0, 1, 2].map(k => Buffer.alloc(5 + k, first + part * 3 + k)), picture = Buffer.alloc(40, 0xee);
    const moof = place => box('moof', box('mfhd', u32(0, part)),
      box('traf', box('tfhd', u32(0x20000, 1)), box('trun', u32(0x201, 1, place, 40))),
      box('traf', box('tfhd', u32(0x20008, 2, 1024)), box('trun', u32(0x201, 3, place + 40, ...sounds.map(sound => sound.length)))));
    const size = moof(0).length;
    parts.push(moof(size + 8), box('mdat', picture, ...sounds));
  }
  return Buffer.concat(parts);
}
const frames = soundFrames(buffer(segment(1)), info);
assert.deepEqual(frames.map(frame => [frame.length - 7, frame[7], frame.at(-1)]), [[5, 1, 1], [6, 2, 2], [7, 3, 3], [5, 4, 4], [6, 5, 5], [7, 6, 6]]);
for (const frame of frames) {
  assert.deepEqual([frame[0], frame[1], frame[2]], [0xff, 0xf1, 0x4c]);
  assert.equal((frame[3] & 3) << 11 | frame[4] << 3 | frame[5] >> 5, frame.length);
}
assert.deepEqual(soundFrames(buffer(segment(1)).slice(0, 200), info).length < 6, true, 'a cut segment is survived');

// Following a room: every segment once, in order, with the run-up cut off again.
(async () => {
  let newest = 11, asked = [];
  globalThis.fetch = async url => {
    asked.push(url = String(url));
    const reply = body => ({ok: true, json: async () => body, text: async () => body, arrayBuffer: async () => buffer(body)});
    if (url === '/bilibili/live/7/sound') return reply({src: 'https://cdn.test/a/index.m3u8?sign=1'});
    if (url === '/bilibili/live/8/sound') return {ok: false, status: 404};
    if (url.includes('.m3u8')) { const from = newest - 1; newest++; return reply(`#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:${from}\n#EXT-X-MAP:URI="h.m4s"\n#EXTINF:1,\n${from}.m4s\n#EXTINF:1,\n${from + 1}.m4s\n`); }
    if (url === 'https://cdn.test/a/h.m4s') return reply(header);
    return reply(segment(Number(url.match(/(\d+)\.m4s$/)[1])));
  };
  let dropped = 0; // Safari leaves out the start of each piece.
  const context = {decodeAudioData: async data => {
    const values = [], bytes = new Uint8Array(data);
    for (let at = 0; at < bytes.length;) { const size = (bytes[at + 3] & 3) << 11 | bytes[at + 4] << 3 | bytes[at + 5] >> 5; for (let i = 0; i < 1024; i++) values.push(bytes[at + 7]); at += size; }
    values.splice(0, dropped);
    return {sampleRate: 48000, length: values.length, numberOfChannels: 1, getChannelData: () => Float32Array.from(values)};
  }};
  const heard = [];
  await new Promise((done, fail) => {
    const room = follow('7', context, samples => { heard.push([samples.length, samples[0], samples.at(-1)]); if (heard.length === 4) { room.stop(); done(); } }, fail);
  });
  assert.deepEqual(heard, [10, 11, 12, 13].map(n => [6 * 1024, n, n + 5]));
  assert.equal(asked.filter(url => url.endsWith('/h.m4s')).length, 1);
  dropped = 2112;
  heard.length = 0;
  await new Promise((done, fail) => {
    const room = follow('7', context, samples => { heard.push(samples.length); if (heard.length === 3) { room.stop(); done(); } }, fail);
  });
  assert.deepEqual(heard, [6 * 1024 - 2112, 6 * 1024, 6 * 1024]);
  const refused = await new Promise(done => follow('8', context, () => {}, done));
  assert.match(String(refused), /404/);
  console.log('live sound ok');
})().catch(error => { console.error(error); process.exit(1); });
