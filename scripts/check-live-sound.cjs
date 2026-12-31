'use strict';
// Sound taken out of a live's MP4 segments, on a small broadcast made here.
const assert = require('node:assert/strict');
globalThis.window = globalThis;
require('../assets/live-sound.js');
const {soundTrack, soundFrames, follow, open} = window.__liveSound;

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
// HE-AAC as in Bilibili's 360P files: its frames are signed as plain AAC at the lower rate. A 5 in the bit rate is no tag.
{
  const small = box('esds', u32(0), Buffer.from([3, 0x80, 0x80, 0x80, 0x24, 0, 2, 0, 4, 0x80, 0x80, 0x80, 0x16, 0x40, 0x15, 0, 0, 0, 0, 5, 0xc2, 0xc2, 0, 0, 0xc2, 0xc2, 5, 0x80, 0x80, 0x80, 4, 0x2b, 0x11, 0x88, 0, 6, 0x80, 0x80, 0x80, 1, 2]));
  const moov = box('moov', box('trak', tkhd(2), box('mdia', box('minf', box('stbl', box('stsd', u32(0, 1), box('mp4a', Buffer.alloc(28), small)))))));
  assert.deepEqual(soundTrack(buffer(moov)), {track: 2, profile: 2, rate: 6, channels: 2, size: 0});
}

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

// An MP4 file: its sound frames lie between pictures, two to a chunk and then one. Any piece can be asked for.
const table = (type, ...values) => box(type, u32(0, ...values));
const film = (() => {
  const sizes = Array.from({length: 23}, (_, i) => 5 + i % 4), order = [], chunks = [];
  for (let i = 0; i < sizes.length;) { const many = chunks.length < 8 ? 2 : 1; chunks.push([i, Math.min(many, sizes.length - i)]); i += many; }
  const moov = first => {
    let at = first;
    const places = chunks.map(([i, many]) => { at += 30; const place = at; for (let k = 0; k < many; k++) at += sizes[i + k]; return place; });
    return box('moov', box('mvhd', u32(0, 0, 0, 1000, 480)),
      box('trak', tkhd(1), box('mdia', box('minf', box('stbl', box('stsd', u32(0, 1), box('avc1', Buffer.alloc(78))), table('stco', 1, 7))))),
      box('trak', tkhd(2), box('edts', table('elst', 1, 480, 2048, 0x10000)), box('mdia', box('mdhd', u32(0, 0, 0, 48000, 0)), box('minf', box('stbl',
        box('stsd', u32(0, 1), box('mp4a', Buffer.alloc(28), esds)), table('stts', 1, 23, 1024), table('stsc', 2, 1, 2, 1, 9, 1, 1),
        table('stsz', 0, 23, ...sizes), table('stco', places.length, ...places))))));
  };
  const head = box('ftyp', Buffer.from('isom')), index = moov(head.length + moov(0).length + 8);
  for (const [i, many] of chunks) { order.push(Buffer.alloc(30, 0xee)); for (let k = 0; k < many; k++) order.push(Buffer.alloc(sizes[i + k], i + k + 1)); }
  return Buffer.concat([head, index, box('mdat', ...order)]);
})();

// Following a room: every segment once, in order, with the run-up cut off again.
(async () => {
  {
    const asked = [];
    globalThis.fetch = async (url, {headers}) => {
      const [from, to] = headers.Range.match(/\d+/g).map(Number);
      asked.push([from, to]);
      return new Response(film.subarray(from, to + 1), {status: 206});
    };
    // Each frame becomes 1024 values that say which frame it was.
    const context = {decodeAudioData: async data => {
      const values = [], bytes = new Uint8Array(data);
      for (let at = 0; at < bytes.length;) { const size = (bytes[at + 3] & 3) << 11 | bytes[at + 4] << 3 | bytes[at + 5] >> 5; for (let i = 0; i < 1024; i++) values.push(bytes[at + 7]); at += size; }
      return {length: values.length, sampleRate: 48000, numberOfChannels: 1, getChannelData: () => Float32Array.from(values)};
    }};
    const file = await open('https://cdn.test/film.mp4', context, 5 * 1024 / 48000);
    assert.equal(file.count, 5);
    assert(Math.abs(file.span - 5 * 1024 / 48000) < 1e-9);
    assert(Math.abs(file.start + 2048 / 48000) < 1e-9, 'the edit list cuts off the beginning');
    for (const n of [3, 0, 4, 1]) {
      const sound = await file.piece(n), frames = [];
      for (let i = 0; i < sound.length; i += 1024) frames.push(sound[i]);
      assert.deepEqual(frames, [1, 2, 3, 4, 5].map(k => n * 5 + k).filter(k => k <= 23), 'piece ' + n);
    }
    // An MP3: titles, a picture that looks like a frame, a frame that tells about the file, then frames of several lengths.
    const RATES = [9, 11, 9, 13, 10], KILO = {9: 128, 10: 160, 11: 192, 13: 256}, one = (bits, fill) => {
      const frame = Buffer.alloc(Math.floor(144 * KILO[bits] * 1000 / 44100), fill);
      frame.set([0xff, 0xfb, bits << 4, 0x40]);
      return frame;
    };
    const about = one(9, 0);
    about.write('Info', 36);
    about.writeUInt32BE(3, 40);
    about.writeUInt32BE(22, 44);
    const cover = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x40]), Buffer.alloc(120, 3)]);
    const song = Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 10]), Buffer.alloc(10, 0xff), cover, about,
      ...Array.from({length: 22}, (_, i) => one(RATES[i % 5], i + 1)), Buffer.from('TAG' + ' '.repeat(125))]);
    globalThis.fetch = async (url, {headers}) => {
      const [from, to] = headers.Range.match(/\d+/g).map(Number);
      return from < song.length ? new Response(song.subarray(from, to + 1), {status: 206}) : new Response(null, {status: 416});
    };
    context.decodeAudioData = async data => {
      const values = [], bytes = new Uint8Array(data), said = [new DataView(data).getUint32(44), new DataView(data).getUint32(48)];
      for (let at = Math.floor(144 * 128000 / 44100); at < bytes.length; at += Math.floor(144 * KILO[bytes[at + 2] >> 4] * 1000 / 44100)) for (let i = 0; i < 1152; i++) values.push(bytes[at + 7]);
      assert.deepEqual(said, [values.length / 1152, bytes.length], 'each piece tells its own length');
      return {length: values.length, sampleRate: 44100, numberOfChannels: 1, getChannelData: () => Float32Array.from(values)};
    };
    const tune = await open('blob:song', context, 5 * 1152 / 44100);
    assert.equal(tune.count, 5);
    assert.equal(tune.start, 0);
    for (const n of [2, 0, 4]) {
      const sound = await tune.piece(n), frames = [];
      for (let i = 0; i < sound.length; i += 1152) frames.push(sound[i]);
      assert.deepEqual(frames, [1, 2, 3, 4, 5].map(k => n * 5 + k).filter(k => k <= 22), 'piece ' + n + ' of the song');
    }
    // Frames of several lengths become frames of one. Each still finds its own sound, wherever it began before.
    {
      const KILO = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], size = bits => Math.floor(144 * KILO[bits] * 1000 / 44100);
      const bitsOf = [9, 1, 11, 9, 14, 5, 9, 1, 10, 9], many = 700;
      // The sound of a frame: its number, over and over. It begins as early as it may.
      const row = [], starts = [], lengths = [];
      let filled = 0, room = 0;
      for (let k = 0; k < many; k++) {
        const free = size(bitsOf[k % 10]) - 36, start = Math.max(filled, room - 511), length = Math.min(room + free - start, 60 + k * 37 % 600);
        for (let i = 0; i < length; i++) row[start + i] = k % 251 + 1;
        starts.push(room - start);
        lengths.push(length);
        filled = start + length;
        room += free;
      }
      const frames = [];
      for (let k = 0, at = 0; k < many; k++) {
        const bits = bitsOf[k % 10], frame = Buffer.alloc(size(bits));
        frame.set([0xff, 0xfb, bits << 4, 0x40, starts[k] >> 1, (starts[k] & 1) << 7]);
        // Four parts share the bits; the first two take all of them.
        const all = lengths[k] * 8, shares = [Math.min(all, 4095), Math.max(0, all - 4095)];
        shares.forEach((value, i) => { for (let b = 0; b < 12; b++) if (value >> 11 - b & 1) { const bit = 32 + 20 + i * 59 + b; frame[bit >> 3] |= 128 >> (bit & 7); } });
        for (let i = 36; i < frame.length; i++) frame[i] = row[at++] || 0;
        frames.push(frame);
      }
      const varied = new Blob([Buffer.concat(frames)]), even = await window.__liveSound.steady(varied);
      assert.notEqual(even, varied);
      const data = Buffer.from(await even.arrayBuffer()), sounds = [], places = [];
      let at = 0, whole = [];
      for (let k = 0; k < many; k++) {
        const length = Math.floor((k + 1) * 144 * 320000 / 44100 + 1e-6) - Math.floor(k * 144 * 320000 / 44100 + 1e-6);
        assert.deepEqual([data[at], data[at + 1], data[at + 2] >> 4, data[at + 2] >> 1 & 1], [0xff, 0xfb, 14, length - 1044], 'frame ' + k);
        places.push(whole.length - (data[at + 4] << 1 | data[at + 5] >> 7));
        for (let i = at + 36; i < at + length; i++) whole.push(data[i]);
        at += length;
      }
      assert.equal(at, data.length);
      for (let k = 0; k < many; k++) assert(whole.slice(places[k], places[k] + lengths[k]).every(value => value === k % 251 + 1), 'sound of frame ' + k);
      assert.equal(await window.__liveSound.steady(even), even, 'nothing to do the second time');
      const other = new Blob(['no song at all']);
      assert.equal(await window.__liveSound.steady(other), other);
    }
    globalThis.fetch = async () => new Response(null, {status: 403});
    await assert.rejects(open('https://cdn.test/gone.mp4', context), /403/);
    // A server that says nothing, or stops in the middle, is given up. One that is only slow is not.
    const wait = setTimeout;
    globalThis.setTimeout = (call, ms) => wait(call, ms / 100);
    const cut = signal => new Promise((_, fail) => signal.addEventListener('abort', () => fail(new Error('given up'))));
    globalThis.fetch = (url, {signal}) => cut(signal);
    await assert.rejects(open('https://cdn.test/silent.mp4', context), /given up/);
    const drip = pause => async (url, {headers, signal}) => {
      const [from, to] = headers.Range.match(/\d+/g).map(Number), data = film.subarray(from, to + 1), half = data.length >> 1;
      let turn = 0;
      return new Response(new ReadableStream({async pull(way) {
        if (turn) await Promise.race([cut(signal), new Promise(done => wait(done, pause))]);
        way.enqueue(turn ? data.subarray(half) : data.subarray(0, half));
        if (turn++) way.close();
      }}), {status: 206});
    };
    globalThis.fetch = drip(200);
    await assert.rejects(open('https://cdn.test/stuck.mp4', context), /given up/);
    globalThis.fetch = drip(20);
    assert.equal((await open('https://cdn.test/slow.mp4', context, 5 * 1024 / 48000)).count, 5);
    globalThis.setTimeout = wait;
  }
  let newest = 11, asked = [];
  globalThis.fetch = async url => {
    asked.push(url = String(url));
    const reply = body => new Response(body.src ? JSON.stringify(body) : body);
    if (url === '/bilibili/live/7/sound') return reply({src: 'https://cdn.test/a/index.m3u8?sign=1'});
    if (url === '/bilibili/live/8/sound') return new Response(null, {status: 404});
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
