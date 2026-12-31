// Lets the page hear a Bilibili live or video without touching the player: this reads the
// same broadcast or file once more, takes the sound out of it and hands over plain samples
// to be analysed. Nothing is played. The picture comes along in the same bytes, so callers
// should listen for a while and then stop, not all the time.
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
  const NESTED = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'moof', 'traf', 'mvex', 'edts']);
  const LEAD = 3; // Frames repeated before each piece: a decoder needs a run-up.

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
    // Descriptors lie in one another: 3 the stream, 4 its decoder, 5 the decoder's own setup.
    // Each has a length of up to four bytes, then in 3 and 4 some fields before the next one.
    const read = (from, to) => {
      for (let at = from + 4; at + 4 < to;) {
        const tag = view.getUint8(at++);
        while (at < to - 2 && view.getUint8(at) & 0x80) at++;
        at++;
        if (tag === 3) {
          const flags = view.getUint8(at + 2);
          at += 3 + (flags & 0x80 ? 2 : 0) + (flags & 0x40 ? 1 + view.getUint8(at + 3 + (flags & 0x80 ? 2 : 0)) : 0) + (flags & 0x20 ? 2 : 0);
        } else if (tag === 4) at += 13;
        else {
          const setup = tag === 5 ? view.getUint16(at) : 0, kind = setup >> 11, rate = setup >> 7 & 15, channels = setup >> 3 & 15;
          // HE-AAC (5, 29) is plain AAC at half the rate with the high notes added. Frames that
          // stand alone say only the first; Safari refuses them otherwise.
          if (kind && rate < RATES.length && channels) found = {track, profile: kind === 5 || kind === 29 ? 2 : Math.min(kind, 4), rate, channels};
          return;
        }
      }
    };
    walk(0, view.byteLength);
    if (found) found.size = defaults.get(found.track) || 0;
    return found;
  }

  /** One AAC frame with the header that lets it stand alone. */
  function framed(info, buffer, place, length) {
    const whole = length + 7, frame = new Uint8Array(whole);
    frame.set([0xff, 0xf1, info.profile - 1 << 6 | info.rate << 2 | info.channels >> 2,
      (info.channels & 3) << 6 | whole >> 11, whole >> 3 & 255, (whole & 7) << 5 | 0x1f, 0xfc]);
    frame.set(new Uint8Array(buffer, place, length), 7);
    return frame;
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
              frames.push(framed(info, buffer, place, length));
              place += length;
            }
          }
        });
      });
    });
    return frames;
  }

  const QUIET = 6000; // ms
  /** Loads something whole. Gives up once nothing has come in for a while: a connection that hangs reports no error. */
  async function load(url, {signal, ...options} = {}) {
    const stop = new AbortController(), end = () => stop.abort();
    signal?.addEventListener('abort', end);
    let timer = setTimeout(end, QUIET);
    const alive = () => { clearTimeout(timer); timer = setTimeout(end, QUIET); };
    try {
      const response = await fetch(url, {...options, signal: stop.signal, credentials: 'same-origin', referrerPolicy: 'no-referrer'}), parts = [];
      if (response.ok) for (const reader = response.body.getReader();;) {
        alive();
        const {done, value} = await reader.read();
        if (done) break;
        parts.push(value);
      } else end();
      return {status: response.status, ok: response.ok, data: join(parts)};
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', end); }
  }

  function join(frames) {
    const all = new Uint8Array(frames.reduce((sum, frame) => sum + frame.length, 0));
    let at = 0;
    for (const frame of frames) { all.set(frame, at); at += frame.length; }
    return all.buffer;
  }

  /** `seconds` of some frames as mono sound: those behind `lead`, or else the last ones. */
  async function decode(context, frames, seconds, lead) {
    const sound = await context.decodeAudioData(join(frames)), length = Math.round(seconds * sound.sampleRate);
    // AAC is counted from the end: Safari leaves out the first 2112 samples of whatever it
    // decodes, others do not. Pieces that came out short would raise the tempo.
    const skip = lead === undefined ? Math.max(0, sound.length - length) : Math.round(lead * sound.sampleRate);
    const left = sound.getChannelData(0), right = sound.numberOfChannels > 1 ? sound.getChannelData(1) : left;
    return left.subarray(skip, skip + length).map((x, i) => (x + right[skip + i]) / 2);
  }

  /** Where each sound frame of an MP4 file lies, from its index: places, sizes, seconds per frame. */
  function soundIndex(buffer) {
    const info = soundTrack(buffer), view = new DataView(buffer), at = {};
    if (!info) return null;
    let track = 0, clock = 1;
    const walk = (from, to) => boxes(view, from, to, (type, start, end) => {
      if (type === 'mvhd') clock = view.getUint32(start + (view.getUint8(start) ? 20 : 12));
      else if (type === 'tkhd') track = view.getUint32(start + (view.getUint8(start) ? 20 : 12));
      else if (NESTED.has(type)) walk(start, end);
      else if (track === info.track) at[type] ??= start;
    });
    walk(0, view.byteLength);
    const wide = at.co64 !== undefined, chunks = wide ? at.co64 : at.stco;
    if (!at.mdhd || !at.stts || !at.stsz || !at.stsc || !chunks) return null;
    const each = view.getUint32(at.stts + 12) / view.getUint32(at.mdhd + (view.getUint8(at.mdhd) ? 20 : 12));
    const same = view.getUint32(at.stsz + 4), count = view.getUint32(at.stsz + 8);
    const sizes = Uint32Array.from({length: count}, (_, i) => same || view.getUint32(at.stsz + 12 + i * 4)), places = new Float64Array(count);
    const runs = view.getUint32(at.stsc + 4), many = view.getUint32(chunks + 4);
    for (let run = 0, i = 0; run < runs; run++) {
      const row = at.stsc + 8 + run * 12, last = run + 1 < runs ? view.getUint32(row + 12) - 1 : many, per = view.getUint32(row + 4);
      for (let chunk = view.getUint32(row) - 1; chunk < last; chunk++) {
        let place = wide ? Number(view.getBigUint64(chunks + 8 + chunk * 8)) : view.getUint32(chunks + 8 + chunk * 4);
        for (let k = 0; k < per && i < count; k++, i++) { places[i] = place; place += sizes[i]; }
      }
    }
    // An edit list may start the sound later, or cut off its beginning.
    let start = 0;
    if (at.elst && !view.getUint8(at.elst)) for (let k = 0; k < view.getUint32(at.elst + 4); k++) {
      const from = view.getInt32(at.elst + 12 + k * 12);
      if (from >= 0) { start -= from / view.getUint32(at.mdhd + (view.getUint8(at.mdhd) ? 20 : 12)); break; }
      start += view.getUint32(at.elst + 8 + k * 12) / clock;
    }
    return {info, each, start, sizes, places};
  }

  /** The index of an MP4 file, wherever in the file it lies. */
  async function filmIndex(part) {
    for (let from = 0, tries = 0; tries < 6; tries++) {
      const head = await part(from, 256 * 1024), view = new DataView(head);
      let at = 0;
      while (at + 16 <= head.byteLength) {
        let size = view.getUint32(at);
        if (size === 1) size = Number(view.getBigUint64(at + 8));
        if (size < 8) return null;
        if (text(view, at + 4) === 'moov') return soundIndex(at + size <= head.byteLength ? head.slice(at, at + size) : await part(from + at, size));
        at += size;
      }
      from += at;
    }
    return null;
  }

  // Kilobits of an MP3 frame, by the number in its header: MPEG 1, then MPEG 2 and 2.5.
  const BITS = [[32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]];
  /** The same for an MP3 file. It has no index, so its frames are gone through one by one. */
  async function songIndex(part) {
    const PART = 1 << 20, sizes = [], places = [];
    let bytes = new Uint8Array(await part(0, PART)), base = 0, kind = 0, each = 0, note = null, first = true;
    // Titles and covers come before the sound.
    let at = bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33 ? 10 + (bytes[6] << 21 | bytes[7] << 14 | bytes[8] << 7 | bytes[9]) + (bytes[5] & 16 ? 10 : 0) : 0;
    for (;;) {
      if (at + 2000 > base + bytes.length) {
        if (bytes.length < PART && at + 4 > base + bytes.length) break;
        if (bytes.length === PART) {
          base = at;
          bytes = new Uint8Array(await part(base, PART));
          if (!bytes.length) break;
        }
      }
      const i = at - base, head = (bytes[i] << 24 | bytes[i + 1] << 16 | bytes[i + 2] << 8 | bytes[i + 3]) >>> 0;
      const version = head >>> 19 & 3, bits = head >>> 12 & 15, pace = head >>> 10 & 3;
      // Version, layer 3 and rate stay the same through a file. Anything else is no frame.
      if (head >>> 21 !== 0x7ff || version === 1 || (head >>> 17 & 3) !== 1 || !bits || bits === 15 || pace === 3 || kind && (head & 0xfffe0c00) >>> 0 !== kind) { at++; continue; }
      const rate = [44100, 48000, 32000][pace] >> (version === 3 ? 0 : version === 2 ? 1 : 2), values = version === 3 ? 1152 : 576;
      const size = Math.floor(values / 8 * BITS[version === 3 ? 0 : 1][bits - 1] * 1000 / rate) + (head >>> 9 & 1);
      if (first) {
        // Cover pictures can look like a frame. A real one has another behind it.
        const next = i + size;
        if (next + 2 < bytes.length && (bytes[next] !== bytes[i] || (bytes[next + 1] ^ bytes[i + 1]) & 0xfe || (bytes[next + 2] ^ bytes[i + 2]) & 12)) { at++; continue; }
        first = false;
        kind = (head & 0xfffe0c00) >>> 0;
        each = values / rate;
        // The first frame may only tell about the file.
        const mono = (head >>> 6 & 3) === 3, place = 4 + (version === 3 ? mono ? 17 : 32 : mono ? 9 : 17), name = String.fromCharCode(...bytes.subarray(i + place, i + place + 4));
        if (name === 'Xing' || name === 'Info') {
          note = {bytes: bytes.slice(i, i + size), place};
          at += size;
          continue;
        }
      }
      sizes.push(size);
      places.push(at);
      at += size;
    }
    return sizes.length ? {each, start: 0, sizes, places, note, kind} : null;
  }
  /**
   * What the file tells about itself, for `count` of its frames. With it in front a decoder
   * takes a piece as it would take the file, and leaves out the silence encoders put before a
   * song just as the browser's own player does. Browsers differ in that.
   */
  function noted({bytes, place}, count, size, even = false) {
    const copy = bytes.slice(), view = new DataView(copy.buffer), flags = view.getUint32(place + 4);
    if (even) { // Frames of one length: another name, and a table of places that is a straight line.
      copy.set([0x49, 0x6e, 0x66, 0x6f], place);
      if (flags & 4) for (let i = 0; i < 100; i++) copy[place + 8 + (flags & 1 ? 4 : 0) + (flags & 2 ? 4 : 0) + i] = Math.round(i * 2.56);
    }
    if (flags & 1) view.setUint32(place + 8, count);
    if (flags & 2) view.setUint32(place + (flags & 1 ? 12 : 8), size + copy.length);
    // A checksum closes it. Safari believes nothing without a right one, neither here nor in its player.
    const end = place + 154, sum = data => {
      let crc = 0;
      for (let i = 0; i < end; i++) {
        crc ^= data[i];
        for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? crc >>> 1 ^ 0xa001 : crc >>> 1;
      }
      return crc;
    };
    if (flags === 15 && end + 2 <= copy.length && sum(bytes) === view.getUint16(end)) view.setUint16(end, sum(copy));
    return copy;
  }

  /**
   * The same MP3 with all frames of one length. Where they vary, a file has only a rough table
   * of places, and after a jump players are up to seconds away from the time they show. The
   * sound is moved over as it is, not packed anew. Gives back `file` if there is nothing to do.
   */
  async function steady(file) {
    const part = (from, size) => file.slice(from, from + size).arrayBuffer(), index = await songIndex(part).catch(() => null);
    const most = index?.sizes.reduce((a, b) => Math.max(a, b)), least = index?.sizes.reduce((a, b) => Math.min(a, b));
    if (!index || most - least < 2) return file;
    const version = index.kind >>> 19 & 3, first = version === 3, kilo = BITS[first ? 0 : 1];
    const unit = (first ? 144000 : 72000) / ([44100, 48000, 32000][index.kind >>> 10 & 3] >> (first ? 0 : version === 2 ? 1 : 2));
    for (let bits = 1; bits <= kilo.length; bits++) {
      if (Math.floor(kilo[bits - 1] * unit) + 1 < most) continue;
      const made = await arrange(part, index, bits, kilo[bits - 1] * unit, first);
      if (made) return new Blob(made, {type: 'audio/mpeg'});
    }
    return file;
  }
  /** Puts the sound of every frame into frames `long` bytes apart. Null if it does not fit. */
  async function arrange(part, {sizes, places, note}, bits, long, first) {
    // What a frame plays may begin up to REACH bytes before its own room, in what the frames
    // before it left free. `room` counts these rooms in one row, without the heads between them.
    const REACH = first ? 511 : 255, TURN = 512, place = k => Math.floor(k * long + 1e-6), out = [];
    let head = 0, row = 0, before = new Uint8Array(0), last = null;
    const room = k => place(k) - k * head;
    for (let from = 0; from < sizes.length; from += TURN) {
      const to = Math.min(sizes.length, from + TURN), base = places[from], data = new Uint8Array(await part(base, places[to - 1] + sizes[to - 1] - base));
      const block = {from, bytes: new Uint8Array(place(to) - place(from))};
      for (let k = from; k < to; k++) {
        const at = places[k] - base, mono = data[at + 3] >> 6 === 3, side = first ? mono ? 17 : 32 : mono ? 9 : 17, skip = data[at + 1] & 1 ? 4 : 6; // Two bytes of checksum.
        if (head && head !== 4 + side) return null;
        head = 4 + side;
        const info = data.slice(at + skip, at + skip + side), own = data.subarray(at + skip + side, at + sizes[k]);
        const known = new Uint8Array(before.length + own.length);
        known.set(before);
        known.set(own, before.length);
        // How many bits each part of the frame takes.
        let length = 0;
        for (let i = 0; i < (first ? 2 : 1) * (mono ? 1 : 2); i++) {
          const bit = first ? (mono ? 18 : 20) + i * 59 : (mono ? 9 : 10) + i * 63;
          length += (info[bit >> 3] << 16 | info[(bit >> 3) + 1] << 8 | info[(bit >> 3) + 2]) >> 12 - (bit & 7) & 4095;
        }
        length = length + 7 >> 3;
        const begin = before.length - (first ? info[0] << 1 | info[1] >> 7 : info[0]);
        // Cut off from what came before: nobody can play it.
        if (begin < 0 || begin + length > known.length) { info.fill(0); length = 0; }
        const start = Math.max(row, room(k) - REACH), back = room(k) - start;
        if (back < 0 || start + length > room(k + 1)) return null;
        if (first) { info[0] = back >> 1; info[1] = info[1] & 127 | (back & 1) << 7; } else info[0] = back;
        const to = place(k) - place(from);
        block.bytes.set([255, data[at + 1] | 1, bits << 4 | data[at + 2] & 13 | (place(k + 1) - place(k) - Math.floor(long + 1e-6)) << 1, data[at + 3]], to);
        block.bytes.set(info, to + 4);
        for (let done = 0, f = k; done < length;) {
          while (room(f) > start + done) f--;
          while (room(f + 1) <= start + done) f++;
          const into = f < from ? last : block, count = Math.min(length - done, room(f + 1) - start - done);
          into.bytes.set(known.subarray(begin + done, begin + done + count), place(f) - place(into.from) + head + start + done - room(f));
          done += count;
        }
        row = start + length;
        before = known.slice(-REACH);
      }
      if (last) out.push(new Blob([last.bytes])); // Out of the way: a recording may be long.
      last = block;
    }
    out.push(new Blob([last.bytes]));
    if (note) out.unshift(noted(note, sizes.length, place(sizes.length), true));
    return out;
  }

  /**
   * Opens a file, MP4 or MP3, from which any part of the sound can be asked for, however long it
   * is. It comes in `count` pieces of `span` seconds, the first at second `start`; piece(n)
   * reads and decodes one of them.
   */
  async function open(url, context, seconds = 4) {
    const part = async (from, size) => {
      const {status, data} = await load(url, {headers: {Range: `bytes=${from}-${from + size - 1}`}});
      if (status === 416) return new ArrayBuffer(0); // Behind the end.
      if (status !== 206) throw new Error('sound of a file ' + status);
      return data;
    };
    const film = text(new DataView(await part(0, 16)), 4) === 'ftyp', index = await (film ? filmIndex : songIndex)(part);
    if (!index) throw new Error('no sound found in the file');
    const {info, each, start, sizes, places, note} = index, step = Math.round(seconds / each);
    return {start, span: step * each, count: Math.ceil(sizes.length / step), async piece(n) {
      const first = n * step, last = Math.min(sizes.length, first + step) - 1, early = Math.max(0, first - LEAD);
      const end = film ? last : Math.min(sizes.length - 1, last + LEAD); // MP3 comes out late, and its end is cut.
      const from = places[early], size = places[end] + sizes[end] - from, buffer = await part(from, size), frames = [];
      for (let i = early; i <= end; i++) frames.push(film ? framed(info, buffer, places[i] - from, sizes[i]) : new Uint8Array(buffer).subarray(places[i] - from, places[i] - from + sizes[i]));
      if (film) return decode(context, frames, (last + 1 - first) * each);
      if (note) frames.unshift(noted(note, frames.length, size));
      return decode(context, frames, (last + 1 - first) * each, (first - early) * each);
    }};
  }

  /** Follows one room until stop(). hear(samples) gets mono sound at the context's rate. */
  function follow(room, context, hear, failed) {
    const abort = new AbortController();
    let stopped = false, tail = [];
    const wait = ms => new Promise(done => setTimeout(done, ms));
    const get = async (url, kind, cache = 'no-store') => {
      const {ok, status, data} = await load(url, {signal: abort.signal, cache});
      if (!ok) throw new Error('live sound ' + status);
      return kind === 'arrayBuffer' ? data : kind === 'json' ? JSON.parse(new TextDecoder().decode(data)) : new TextDecoder().decode(data);
    };
    (async () => {
      const {src} = await get('/bilibili/live/' + room + '/sound', 'json');
      let info = null, last = -1, idle = 0;
      while (!stopped) {
        const lines = (await get(src, 'text')).split('\n').map(line => line.trim());
        const first = Number(lines.find(line => line.startsWith('#EXT-X-MEDIA-SEQUENCE:'))?.split(':')[1] || 0);
        if (!info) {
          const header = lines.find(line => line.startsWith('#EXT-X-MAP:'))?.match(/URI="([^"]+)"/)?.[1];
          info = header && soundTrack(await get(new URL(header, src), 'arrayBuffer', 'default'));
          if (!info) throw new Error('live sound has no AAC track');
        }
        const fresh = lines.filter(line => line && line[0] !== '#').map((name, i) => [first + i, name]).filter(([number]) => number > last);
        idle = fresh.length ? 0 : idle + 1;
        if (idle > 12) throw new Error('live sound stands still');
        for (const [number, name] of fresh) {
          if (stopped) return;
          if (number !== last + 1) tail = [];
          last = number;
          const frames = soundFrames(await get(new URL(name, src), 'arrayBuffer', 'default'), info);
          if (!frames.length) continue;
          const sound = await decode(context, [...tail, ...frames], frames.length * 1024 / RATES[info.rate]);
          tail = frames.slice(-LEAD);
          if (stopped) return;
          hear(sound);
        }
        await wait(900);
      }
    })().catch(error => { if (!stopped) { stopped = true; failed(error); } });
    return {stop() { stopped = true; abort.abort(); }};
  }

  window.__liveSound = {follow, open, steady, soundTrack, soundFrames, soundIndex};
})();
