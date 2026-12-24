// Lets the page hear a Bilibili live. The official player keeps its sound to itself, so
// this reads the same broadcast once more, takes the sound out of it and hands over plain
// samples to be analysed. Nothing is played. The picture comes along in the same files,
// so callers should listen for a while and then stop, not all the time.
(() => {
  'use strict';
  const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000];
  const text = (view, at) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));

  /** Calls visit(type, start of content, end) for each MP4 box between two places. */
  function boxes(view, from, to, visit) {
    for (let at = from; at + 8 <= to;) {
      const size = view.getUint32(at) || to - at;
      if (size < 8 || at + size > to) return;
      visit(text(view, at + 4), at + 8, at + size, at);
      at += size;
    }
  }
  const NESTED = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'moof', 'traf', 'mvex']);

  /** Track number, AAC profile, rate and channels from the header all segments share. */
  function soundTrack(buffer) {
    const view = new DataView(buffer), defaults = new Map();
    let track = 0, found = null;
    const walk = (from, to) => boxes(view, from, to, (type, start, end) => {
      if (type === 'tkhd') track = view.getUint32(start + (view.getUint8(start) ? 20 : 12));
      else if (type === 'trex') defaults.set(view.getUint32(start + 4), view.getUint32(start + 16));
      else if (type === 'mp4a' || type === 'stsd') boxes(view, start + (type === 'stsd' ? 8 : 28), end, (inner, a, b) => {
        if (inner === 'mp4a') boxes(view, a + 28, b, (deep, c, d) => { if (deep === 'esds') read(c, d); });
      });
      else if (NESTED.has(type)) walk(start, end);
    });
    // The decoder's own setup sits behind tag 5, after a length of up to four bytes.
    const read = (from, to) => {
      for (let at = from + 4; at + 4 < to; at++) {
        if (view.getUint8(at) !== 5) continue;
        let next = at + 1;
        while (next < at + 5 && view.getUint8(next) & 0x80) next++;
        const setup = view.getUint16(next + 1), rate = setup >> 7 & 15, channels = setup >> 3 & 15;
        if (setup >> 11 && rate < RATES.length && channels) { found = {track, profile: Math.min(setup >> 11, 4), rate, channels}; return; }
      }
    };
    walk(0, view.byteLength);
    if (found) found.size = defaults.get(found.track) || 0;
    return found;
  }

  /** The AAC frames of one segment, each with the header that lets it stand alone. */
  function soundFrames(buffer, info) {
    const view = new DataView(buffer), frames = [];
    boxes(view, 0, view.byteLength, (type, start, end, moof) => {
      if (type !== 'moof') return;
      boxes(view, start, end, (part, a, b) => {
        if (part !== 'traf') return;
        let mine = false, base = moof, size = info.size;
        boxes(view, a, b, (inner, c) => {
          const flags = view.getUint32(c) & 0xffffff;
          if (inner === 'tfhd') {
            mine = view.getUint32(c + 4) === info.track;
            let at = c + 8;
            if (flags & 1) { base = Number(view.getBigUint64(at)); at += 8; }
            if (flags & 2) at += 4;
            if (flags & 8) at += 4;
            if (flags & 16) size = view.getUint32(at);
          } else if (inner === 'trun' && mine) {
            const count = view.getUint32(c + 4);
            let at = c + 8, place = base;
            if (flags & 1) { place += view.getInt32(at); at += 4; }
            if (flags & 4) at += 4;
            for (let i = 0; i < count; i++) {
              if (flags & 0x100) at += 4;
              let length = size;
              if (flags & 0x200) { length = view.getUint32(at); at += 4; }
              if (flags & 0x400) at += 4;
              if (flags & 0x800) at += 4;
              if (!length || place + length > view.byteLength) return;
              const whole = length + 7, frame = new Uint8Array(whole);
              frame.set([0xff, 0xf1, info.profile - 1 << 6 | info.rate << 2 | info.channels >> 2,
                (info.channels & 3) << 6 | whole >> 11, whole >> 3 & 255, (whole & 7) << 5 | 0x1f, 0xfc]);
              frame.set(new Uint8Array(buffer, place, length), 7);
              frames.push(frame);
              place += length;
            }
          }
        });
      });
    });
    return frames;
  }

  function join(frames) {
    const all = new Uint8Array(frames.reduce((sum, frame) => sum + frame.length, 0));
    let at = 0;
    for (const frame of frames) { all.set(frame, at); at += frame.length; }
    return all.buffer;
  }

  /** Follows one room until stop(). hear(samples) gets mono sound at the context's rate. */
  function follow(room, context, hear, failed) {
    const LEAD = 3; // Frames repeated before each piece: a decoder needs a run-up.
    const abort = new AbortController();
    let stopped = false, tail = [];
    const wait = ms => new Promise(done => setTimeout(done, ms));
    const load = async (url, kind, cache = 'no-store') => {
      const response = await fetch(url, {signal: abort.signal, cache, credentials: 'omit', referrerPolicy: 'no-referrer'});
      if (!response.ok) throw new Error('live sound ' + response.status);
      return response[kind]();
    };
    (async () => {
      const {src} = await load('/bilibili/live/' + room + '/sound', 'json');
      let info = null, last = -1, idle = 0;
      while (!stopped) {
        const lines = (await load(src, 'text')).split('\n').map(line => line.trim());
        const first = Number(lines.find(line => line.startsWith('#EXT-X-MEDIA-SEQUENCE:'))?.split(':')[1] || 0);
        if (!info) {
          const header = lines.find(line => line.startsWith('#EXT-X-MAP:'))?.match(/URI="([^"]+)"/)?.[1];
          info = header && soundTrack(await load(new URL(header, src), 'arrayBuffer', 'default'));
          if (!info) throw new Error('live sound has no AAC track');
        }
        const fresh = lines.filter(line => line && line[0] !== '#').map((name, i) => [first + i, name]).filter(([number]) => number > last);
        idle = fresh.length ? 0 : idle + 1;
        if (idle > 12) throw new Error('live sound stands still');
        for (const [number, name] of fresh) {
          if (stopped) return;
          if (number !== last + 1) tail = [];
          last = number;
          const frames = soundFrames(await load(new URL(name, src), 'arrayBuffer', 'default'), info);
          if (!frames.length) continue;
          const sound = await context.decodeAudioData(join([...tail, ...frames]));
          tail = frames.slice(-LEAD);
          if (stopped) return;
          // Counted from the end: Safari leaves out the first 2112 samples of whatever it
          // decodes, others do not. Pieces that came out short would raise the tempo.
          const skip = Math.max(0, sound.length - Math.round(frames.length * 1024 / RATES[info.rate] * sound.sampleRate));
          const left = sound.getChannelData(0), right = sound.numberOfChannels > 1 ? sound.getChannelData(1) : left;
          hear(left.subarray(skip).map((x, i) => (x + right[skip + i]) / 2));
        }
        await wait(900);
      }
    })().catch(error => { if (!stopped) { stopped = true; failed(error); } });
    return {stop() { stopped = true; abort.abort(); }};
  }

  window.__liveSound = {follow, soundTrack, soundFrames};
})();
