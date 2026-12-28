// Chooses the Bilibili file server a video is read from. The same signed file lies on several
// of them, and which one is quick depends on where the viewer is and on whether others nearby
// have watched it, so the servers race for a small piece of it instead of being guessed.
(root => {
  'use strict';
  const KEY = 'imas.video.routes.v1';
  const RACERS = 5;
  const START = {bytes: 384 * 1024, ms: 2500};    // at the start: short, since someone waits
  const DURING = {bytes: 768 * 1024, ms: 4000};   // while playing: longer, for a surer answer
  const TRUST_MS = 4 * 60 * 60 * 1000; // how long a winner is used without asking again
  const REST_MS = 10 * 60 * 1000;   // how long a server that failed is left alone
  const GAIN = 1.5;                 // how much quicker another has to be to be worth a change

  const host = src => { try { return new URL(src).host; } catch { return ''; } };
  /** 'mirrorcosov' for upos-sz-mirrorcosov.bilivideo.com. */
  const label = src => host(src).split('.')[0].replace(/^upos-[a-z]+-/, '');

  function create({fetch, now = () => Date.now(), storage = null}) {
    let known = {};
    try { known = JSON.parse(storage?.getItem(KEY)) || {}; } catch {}
    const rests = new Map();
    const save = () => { try { storage?.setItem(KEY, JSON.stringify(known)); } catch {} };
    const note = (src, mbps) => { known[host(src)] = {mbps, at: now()}; save(); };
    const resting = src => rests.get(host(src)) > now();
    const speed = src => {
      const record = known[host(src)];
      return record && record.at <= now() && now() - record.at < TRUST_MS ? record.mbps : 0;
    };

    /** Where in the file second `at` lies, roughly. */
    const place = (source, at, bytes) => {
      const share = source.duration > 0 ? Math.min(.95, Math.max(0, at / source.duration)) : 0;
      return source.size > bytes ? Math.min(source.size - bytes, Math.floor(source.size * share)) : 0;
    };

    /** The first server to hand over a piece of the file from byte `from`, and its speed, or null. */
    function race(list, from, {bytes, ms}) {
      return new Promise(resolve => {
        const started = now(), stops = [], got = list.map(() => 0);
        let left = list.length, done = false;
        const finish = index => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          for (const stop of stops) stop.abort();
          if (index < 0) { resolve(null); return; }
          const mbps = got[index] * 8 / 1000 / Math.max(1, now() - started);
          note(list[index], mbps);
          resolve({src: list[index], mbps});
        };
        // Nobody was done in time: whoever got furthest, if anyone got anywhere.
        const best = () => { const most = Math.max(...got); return most > 0 ? got.indexOf(most) : -1; };
        const timer = setTimeout(() => finish(best()), ms);
        list.forEach(async (src, index) => {
          const stop = new AbortController();
          stops.push(stop);
          let whole = false;
          try {
            const response = await fetch(src, {signal: stop.signal, cache: 'no-store', credentials: 'omit',
              headers: {Range: `bytes=${from}-${from + bytes - 1}`}});
            if (response.status === 206) {
              const reader = response.body.getReader();
              for (;;) {
                const {done: end, value} = await reader.read();
                if (end) break;
                got[index] += value.length;
              }
              whole = got[index] > 0;
            } else stop.abort();
          } catch {}
          if (done) return;
          if (whole) finish(index);
          else {
            got[index] = 0;
            rests.set(host(src), now() + REST_MS);
            if (!--left) finish(-1);
          }
        });
      });
    }

    /**
     * The address to play `source` from at second `at`. `avoid` holds addresses that are out of
     * the question; `fresh` measures again even if a good server is known. Null if none is left.
     */
    async function pick(source, {at = 0, avoid = null, fresh = false} = {}) {
      const all = (source.srcs?.length ? source.srcs : [source.src]).filter(src => !avoid?.has(src));
      if (all.length < 2) return all[0] || null;
      const awake = all.filter(src => !resting(src)), list = awake.length ? awake : all;
      if (list.length === 1) return list[0];
      if (!fresh) {
        const best = list.reduce((a, b) => speed(b) > speed(a) ? b : a);
        if (speed(best)) return best;
      }
      return (await race(list.slice(0, RACERS), place(source, at, START.bytes), START))?.src || list[0];
    }

    /**
     * As pick(), but without waiting: `src` can be played at once, and if nothing is known about
     * the servers yet, `racing` tells later which one turned out to be the quickest.
     */
    function start(source, options = {}) {
      const list = source.srcs?.length ? source.srcs : [source.src];
      const best = list.reduce((a, b) => !resting(b) && (resting(a) || speed(b) > speed(a)) ? b : a);
      if (list.length < 2 || !options.fresh && speed(best)) return {src: best, racing: null};
      return {src: best, racing: pick(source, options)};
    }

    /**
     * Looks for a better server while `source.src` plays and brings in `mbps`. Two others are
     * asked, so as not to take the line away from the picture. If hardly anything comes in, the
     * present server is asked too: often only the connection hangs, and a new one will do.
     * `leave` rules that out, once it has been tried. Null if it is best to stay.
     */
    async function better(source, {at = 0, mbps = 0, leave = false} = {}) {
      const here = source.src, order = src => (resting(src) ? -1 : known[host(src)]?.mbps || 0);
      const list = (source.srcs || []).filter(src => src !== here).sort((a, b) => order(b) - order(a)).slice(0, 2);
      if (mbps < .05 && !leave) list.push(here);
      if (!list.length) return null;
      const won = await race(list, place(source, at, DURING.bytes), DURING);
      if (!won || won.src !== here && won.mbps < mbps * GAIN) return null;
      // Kept for the next video, which should not begin on a server that could not keep up.
      if (won.src !== here) note(here, mbps);
      return won.src;
    }

    /** What is known of the server of an address: Mb/s, or 0, and whether it failed lately. */
    const about = src => ({mbps: known[host(src)]?.mbps || 0, failed: resting(src)});

    /** Asks each server by itself, one after another. `tell` hears whose turn it is, then ''. */
    async function measure(source, {at = 0, tell = () => {}} = {}) {
      for (const src of source.srcs || []) {
        tell(src);
        rests.delete(host(src));
        if (!await race([src], place(source, at, START.bytes), START)) failed(src);
      }
      tell('');
    }

    /** Leaves the server of an address alone for a while. */
    function failed(src) {
      rests.set(host(src), now() + REST_MS);
      delete known[host(src)];
      save();
    }
    return {pick, start, better, measure, about, failed};
  }

  const LOW = 8, SPAN = 5, SURE = 3;       // seconds of video left; seconds the rate is taken over
  const STOPPED = 2.5, FIRST = 4, RECOVER = .1;
  const AFTER_CHANGE = 10, AFTER_NONE = 15, LONGEST = 120;

  /**
   * Watches how a video fills up. step() answers 'stopped' once the picture has waited too
   * long, in one go or in many short stops, 'short' while it still plays but is running dry,
   * and '' if all is well or it is too soon to look for another server again.
   */
  function flowMeter() {
    let marks = [], waited = 0, started = false, place = 0, clock = 0, rest = 0, changes = 0, none = 0;
    const rate = () => {
      const first = marks[0], last = marks.at(-1);
      return marks.length > 1 ? (last.end - first.end) / (last.at - first.at) : 0;
    };
    return {
      /** `ahead`: seconds loaded past the picture; `loading`: the browser is still asking for more. */
      step({seconds, at, ahead, waiting, loading = true}) {
        clock += seconds;
        const end = at + ahead, moved = at - place;
        place = at;
        if (moved < -.5 || moved > seconds + 1.5 || marks.length && end < marks.at(-1).end - .5) marks = []; // Sent elsewhere.
        marks.push({at: clock, end});
        while (clock - marks[0].at > SPAN) marks.shift();
        if (!waiting) started = true;
        waited = Math.max(0, waited + (waiting ? seconds : -seconds * RECOVER));
        if (clock < rest) return '';
        if (waiting && waited >= (started ? STOPPED : FIRST)) return 'stopped';
        const sure = clock - marks[0].at >= SURE;
        return started && !waiting && loading && sure && ahead < LOW && rate() < 1 ? 'short' : '';
      },
      /** Seconds of video that came in per second lately; below 1 it cannot keep up. */
      get rate() { return rate(); },
      get waited() { return waited; },
      /** Another server was taken: give it time, more so each time. */
      changed() {
        rest = clock + Math.min(LONGEST, AFTER_CHANGE * 2 ** changes++);
        marks = []; waited = 0; started = false; none = 0;
      },
      /** No other server was better, so asking again soon is no use. */
      stayed() { rest = clock + Math.min(LONGEST, AFTER_NONE * 2 ** none++); },
      /** A new address was loaded for some other reason. */
      restart() { marks = []; waited = 0; started = false; },
      /** All has been well for a while. */
      forget() { changes = none = 0; },
    };
  }

  const api = {create, flowMeter, label};
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  let storage = null;
  try { storage = root.localStorage; } catch {}
  root.VideoRoutes = {...api, ...create({fetch: (...args) => root.fetch(...args), storage})};
})(typeof globalThis === 'object' ? globalThis : this);
