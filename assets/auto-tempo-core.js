// Tempo and beat detection without a model or a library. TempoEnvelope reduces
// sound to 100 frames a second, each saying how much louder eight parts of the
// spectrum just got; it runs on the audio thread when the browser offers one.
// TempoTracker looks for the spacing at which those values repeat, and for
// where the beats fall.
(() => {
  'use strict';
  const RATE = 100, GROUPS = 8, WIDTH = GROUPS + 1; // a frame: the groups, then the loudness
  const MIN_BPM = 80, MAX_BPM = 220;
  const SLOWEST = 55; // Not found by itself, only by asking for half the speed.
  const LOWEST = 40, HIGHEST = 11000, BANDS = 32; // Hz

  class TempoEnvelope {
    constructor(sampleRate) {
      // About 24000 values a second are enough, and save half of the work.
      this.skip = Math.max(1, Math.round(sampleRate / 24000));
      this.part = this.parts = 0;
      sampleRate /= this.skip;
      this.hop = sampleRate / RATE;
      const size = this.size = 2 ** Math.round(Math.log2(sampleRate * .046)), bits = Math.log2(size);
      this.ring = new Float32Array(size);
      this.re = new Float32Array(size);
      this.im = new Float32Array(size);
      this.window = Float32Array.from({length: size}, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * (i + .5) / size));
      this.cos = Float32Array.from({length: size / 2}, (_, i) => Math.cos(2 * Math.PI * i / size));
      this.sin = Float32Array.from({length: size / 2}, (_, i) => -Math.sin(2 * Math.PI * i / size));
      this.order = Uint16Array.from({length: size}, (_, i) => {
        let turned = 0;
        for (let bit = 0; bit < bits; bit++) turned |= (i >> bit & 1) << bits - 1 - bit;
        return turned;
      });
      const bin = hz => Math.round(hz * size / sampleRate), top = Math.min(HIGHEST, sampleRate * .45);
      this.edges = [Math.max(1, bin(LOWEST))];
      for (let k = 1; k <= BANDS; k++) this.edges.push(Math.max(this.edges[k - 1] + 1, bin(LOWEST * (top / LOWEST) ** (k / BANDS))));
      this.mean = new Float64Array(BANDS);
      this.last = [new Float64Array(BANDS), new Float64Array(BANDS)];
      this.at = this.count = this.frames = 0;
      this.due = this.hop;
    }
    // Seconds of sound that came after the newest frame.
    get since() { return (this.hop - this.due + this.count) / this.hop / RATE; }
    // Calls emit(...frame) once per hundredth of a second.
    push(samples, emit) {
      const {ring, size, skip} = this;
      for (let i = 0; i < samples.length; i++) {
        this.part += samples[i];
        if (++this.parts < skip) continue;
        ring[this.at] = this.part / skip;
        this.part = this.parts = 0;
        this.at = this.at + 1 & size - 1;
        if (++this.count >= this.due) {
          this.due += this.hop;
          this.frame(emit);
        }
      }
    }
    // The spectrum of the newest sound: a plain Fourier transform.
    transform() {
      const {ring, size, window, re, im, order, cos, sin} = this;
      for (let i = 0; i < size; i++) {
        re[order[i]] = ring[this.at + i & size - 1] * window[i];
        im[i] = 0;
      }
      for (let half = 1; half < size; half *= 2) {
        const step = size / 2 / half;
        for (let from = 0; from < size; from += 2 * half) {
          for (let k = 0, turn = 0; k < half; k++, turn += step) {
            const a = from + k, b = a + half;
            const x = re[b] * cos[turn] - im[b] * sin[turn], y = re[b] * sin[turn] + im[b] * cos[turn];
            re[b] = re[a] - x; im[b] = im[a] - y;
            re[a] += x; im[a] += y;
          }
        }
      }
    }
    frame(emit) {
      this.transform();
      const {size, re, im, edges, mean} = this, last = this.last[this.frames & 1];
      const learn = Math.max(1 / 300, 1 / ++this.frames), frame = new Array(WIDTH).fill(0);
      for (let band = 0; band < BANDS; band++) {
        let energy = 0;
        for (let k = edges[band]; k < edges[band + 1] && k < size / 2; k++) energy += re[k] * re[k] + im[k] * im[k];
        energy /= size * size * .1;
        frame[GROUPS] += energy;
        // Measured by the band's own usual strength, so neither volume nor a
        // steady noise such as a cheering crowd matters much.
        const strength = Math.sqrt(energy);
        mean[band] += learn * (strength - mean[band]);
        const level = Math.log(1 + 5 * strength / (mean[band] + 1e-7));
        // Against the frame before the last: a sound may start between two.
        if (this.frames > 2) frame[Math.floor(band * GROUPS / BANDS)] += Math.max(0, level - last[band]);
        last[band] = level;
      }
      emit(...frame);
    }
  }

  const BEAT = 32, PILES = 2 * BEAT, NEAR = [1, .7, .25]; // piles to a beat, and to the two beats they cover
  const HISTORY = 24 * RATE, LONGEST = Math.floor(8 * 60 * RATE / MIN_BPM) + 8;
  const PARTS = [...Array.from({length: 16}, (_, i) => (i + 1) / 4), 5, 6, 7, 8]; // beats
  const TEMPI = [];
  for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm *= 1.004) TEMPI.push(bpm);
  const close = (a, b, tolerance = .03) => Math.abs(a / b - 1) < tolerance;
  // The same music counted at half or double speed.
  const kin = (a, b, tolerance = .03) => [.5, 1, 2].some(factor => close(a * factor, b, tolerance));
  const wrap = x => (x % 1 + 1) % 1;
  const lists = length => Array.from({length: GROUPS}, () => new Float64Array(length));

  class TempoTracker {
    constructor() {
      this.sound = lists(HISTORY);
      this.total = 0;
      this.forget();
    }
    // Drops everything heard, for another song.
    forget() {
      this.bpm = 0;
      this.asked = 0; // the speed a listener asked for
      this.age = this.haste = this.said = this.saying = this.fast = 0;
      this.restart();
    }
    // Drops the sound but keeps the tempo, for a pause or a seek.
    restart() {
      this.length = this.quiet = this.vote = this.votes = 0;
      this.heard = this.total;
      this.usual = new Float64Array(GROUPS);
      this.lively = new Float64Array(GROUPS); // the same over a longer time
      this.listened = 0;
      this.spread = new Float64Array(GROUPS).fill(1e-3);
      // How well each group repeats after each delay: over long, and lately.
      this.long = lists(LONGEST + 1);
      this.lately = lists(LONGEST + 1);
      this.settle();
    }
    push(...frame) {
      this.quiet = frame[GROUPS] < 1e-9 ? this.quiet + 1 : 0;
      if (this.quiet > RATE / 2) { if (this.length) this.restart(); this.heard = this.followed = ++this.total; return; }
      const slot = this.total++ % HISTORY;
      this.length = Math.min(HISTORY, this.length + 1);
      const learn = Math.max(1 / 400, 1 / (this.length + 1)), slowly = Math.max(1 / 2000, 1 / ++this.listened);
      for (let g = 0; g < GROUPS; g++) {
        const away = frame[g] - this.usual[g];
        this.usual[g] += learn * away;
        this.lively[g] += slowly * (frame[g] - this.lively[g]);
        this.spread[g] += learn * (away * away - this.spread[g]);
        // One bang must not outweigh everything else.
        this.sound[g][slot] = Math.max(-1.5, Math.min(4, away / Math.sqrt(this.spread[g] + 1e-6)));
      }
    }
    // Adds the newest values to what is known about repeats, and lets old ones fade.
    listen(count) {
      const fade = seconds => Math.exp(-count / RATE / seconds), lately = fade(TempoTracker.LATELY), long = fade(TempoTracker.LONG);
      for (let g = 0; g < GROUPS; g++) {
        const x = this.sound[g];
        for (let lag = 0; lag <= LONGEST; lag++) {
          let sum = 0;
          for (let at = this.total - Math.min(count, this.length - lag); at < this.total; at++) sum += x[at % HISTORY] * x[(at - lag) % HISTORY];
          this.lately[g][lag] = this.lately[g][lag] * lately + sum;
          this.long[g][lag] = this.long[g][lag] * long + sum;
        }
      }
    }
    // One curve for all groups, less its own average around each delay: a slow
    // swell of loudness is no beat.
    static blend(memory) {
      const REACH = 40, sums = new Float64Array(LONGEST + 2), curve = new Float64Array(LONGEST + 1);
      for (const own of memory) for (let lag = 1; lag <= LONGEST; lag++) curve[lag] += own[lag] / (own[0] || 1) / GROUPS;
      for (let lag = 0; lag <= LONGEST; lag++) sums[lag + 1] = sums[lag] + curve[lag];
      return curve.map((value, lag) => {
        const from = Math.max(1, lag - REACH), to = Math.min(LONGEST, lag + REACH - 1);
        return lag ? value - (sums[to + 1] - sums[from]) / (to + 1 - from) : 0;
      });
    }
    // How well a tempo explains such a curve.
    score(curve, bpm) {
      const beat = 60 * RATE / bpm, end = Math.min(LONGEST, this.length * .75);
      let sum = 0, total = 0;
      for (const [beats, weight] of TempoTracker.COMB) {
        const lag = beats * beat, low = Math.floor(lag), part = lag - low;
        if (lag >= end) continue;
        sum += weight * (curve[low] * (1 - part) + curve[low + 1] * part);
        total += weight;
      }
      return total ? sum / total : 0;
    }
    // The best tempo, and how good the best one of another kind is.
    survey(curve) {
      const scores = TEMPI.map(bpm => this.score(curve, bpm) * Math.exp(-.5 * (Math.log2(bpm / TempoTracker.USUAL) / TempoTracker.PRIOR) ** 2));
      const score = Math.max(...scores), top = TEMPI[scores.indexOf(score)];
      let rival = 0;
      scores.forEach((other, i) => { if (!kin(TEMPI[i], top, .04)) rival = Math.max(rival, other); });
      return {bpm: top, score, rival, sure: score > TempoTracker.STRENGTH && score > TempoTracker.MARGIN * rival};
    }
    // The exact tempo near a rough one, from how well beats at that tempo stay
    // in step with everything remembered.
    refine(near) {
      const n = this.length, mix = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let g = 0; g < GROUPS; g++) sum += this.sound[g][(this.total - n + i) % HISTORY];
        mix[i] = Math.max(0, sum);
      }
      const fit = bpm => {
        let sum = 0;
        for (const parts of [1, 2, 4]) {
          // A pointer turned a little for each value, instead of a sine for each.
          const turn = 2 * Math.PI * bpm * parts / 60 / RATE, dc = Math.cos(turn), ds = Math.sin(turn);
          let re = 0, im = 0, c = 1, s = 0;
          for (let i = 0; i < n; i++) {
            re += mix[i] * c;
            im += mix[i] * s;
            [c, s] = [c * dc - s * ds, c * ds + s * dc];
          }
          sum += Math.hypot(re, im);
        }
        return sum;
      };
      const fine = Math.min(.004, .12 * 60 / near / (n / RATE)), steps = Math.ceil(.012 / fine);
      let best = near, top = -1;
      for (let i = -steps; i <= steps; i++) {
        const bpm = near * (1 + fine * i), value = fit(bpm) * (1 - .15 * (i / steps) ** 2);
        if (value > top) { top = value; best = bpm; }
      }
      top = fit(best);
      // Nearly all songs are made at a whole number.
      const whole = Math.round(best);
      if (Math.abs(whole - best) < .3 && fit(whole) > .97 * top) { best = whole; top = fit(whole); }
      // The present tempo stays unless the new one is really better.
      return this.bpm && close(this.bpm, best) && fit(this.bpm) > (Number.isInteger(this.bpm) ? TempoTracker.STAY : .985) * top ? this.bpm : best;
    }
    // Starts the beat clock again; follow() then shows it all that is remembered.
    settle() {
      this.piles = lists(PILES);
      this.clock = this.beat = this.lean = this.weight = 0; // the clock turns once in two beats
      this.settled = false;
      this.followed = this.total - this.length;
    }
    // A slightly different tempo: everything is counted again, the beat stays.
    retune(bpm) {
      const {lean} = this, ago = wrap(2 * this.clock - this.beat) / this.bpm;
      this.bpm = bpm;
      this.settle();
      this.beat = wrap(this.length * bpm / 60 / RATE - ago * bpm);
      this.settled = true;
      this.lean = lean;
    }
    // A clock counts pairs of beats at the known tempo. Every group's rises are
    // added up by where they fell within the pair. The beat is where most of
    // them pile up, or half way between, whichever sounds more like a beat.
    // Returns how far the pile stands out from noise.
    follow(count) {
      const turn = this.bpm / 120 / RATE, keep = Math.exp(-count / RATE / TempoTracker.KEEP);
      this.weight = this.weight * keep + count;
      for (let g = 0; g < GROUPS; g++) {
        const piles = this.piles[g], x = this.sound[g];
        for (let k = 0; k < PILES; k++) piles[k] *= keep;
        for (let i = 0; i < count; i++) {
          const value = x[(this.total - count + i) % HISTORY], at = (this.clock + (i + 1) * turn) % 1 * PILES;
          const low = Math.floor(at), part = at - low;
          piles[low % PILES] += value * (1 - part);
          piles[(low + 1) % PILES] += value * part;
        }
      }
      this.clock = (this.clock + count * turn) % 1;
      const {TRUST, SWITCH, LEAN} = TempoTracker, last = BEAT - 1;
      const heights = Float64Array.from({length: BEAT}, (_, k) => TRUST.reduce((sum, trust, g) => sum + trust * (this.pile(g, k) + this.pile(g, k + BEAT)), 0));
      let top = heights.indexOf(Math.max(...heights));
      if (this.settled) {
        const now = Math.round(this.beat * BEAT);
        let near = now % BEAT;
        for (let d = -2; d <= 2; d++) if (heights[(now + d + BEAT) % BEAT] > heights[near]) near = (now + d + BEAT) % BEAT;
        // Another place has to stay better for a while before the beat jumps there.
        const half = Math.abs(wrap((top - near) / BEAT + .5) - .5) > .4, other = half ? top : heights[top] > 1.15 * heights[near] ? top : (near + BEAT / 2) % BEAT;
        const better = other === top && !half ? 1 : this.favour(other) > SWITCH ? 1 : -2;
        this.lean = Math.max(0, this.lean + better * count / RATE);
        if (this.lean < LEAN) top = near;
        else { top = other; this.lean = 0; this.settled = false; }
      } else if (this.favour(top) < 0) {
        const from = top + BEAT / 2;
        top = from % BEAT;
        for (let d = -2; d <= 2; d++) if (heights[(from + d) % BEAT] > heights[top]) top = (from + d) % BEAT;
      }
      // A parabola through the top and its neighbours, for less than one step.
      const a = heights[(top + last) % BEAT], b = heights[top], c = heights[(top + 1) % BEAT], bend = a - 2 * b + c;
      const target = (top + (bend < 0 ? Math.max(-.5, Math.min(.5, .5 * (a - c) / bend)) : 0)) / BEAT;
      const away = wrap(target - this.beat + .5) - .5;
      this.beat = wrap(this.beat + (this.settled ? .35 * away : away));
      this.settled = true;
      return Math.max(...heights) / Math.sqrt(TRUST.reduce((sum, trust) => sum + trust * trust, 0) * 4.2 * this.weight / PILES || 1);
    }
    pile(g, k) {
      const piles = this.piles[g];
      let sum = 0;
      for (let d = -2; d <= 2; d++) sum += NEAR[Math.abs(d)] * piles[(k + d + PILES) % PILES];
      return sum;
    }
    // What tells a beat from the place half way between two: in each group, how
    // much starts there, how much every other one differs, and how much starts a
    // quarter of a beat earlier.
    signs(k) {
      const found = [], unit = PILES / (this.weight * 2.9 || 1), quarter = BEAT / 4;
      for (const part of [0, 1, 2]) {
        for (let g = 0; g < GROUPS; g++) {
          const from = part === 2 ? k + PILES - quarter : k, a = this.pile(g, from), b = this.pile(g, from + BEAT);
          found.push(unit * (part === 1 ? Math.abs(a - b) : a + b));
        }
      }
      return found;
    }
    // Above nothing if a place is more likely the beat than the one half way on.
    favour(k) {
      const other = this.signs(k + BEAT / 2);
      return this.signs(k).reduce((sum, value, i) => sum + TempoTracker.BEATS[i] * (value - other[i]), 0);
    }
    // What tells a fast song from a slow one counted twice: how strongly the
    // sounds of each height repeat after parts of a beat and after several, and
    // how much there is to hear at all: slow songs are calmer.
    pace(bpm) {
      const speed = Math.log2(bpm / 160), beat = 60 * RATE / bpm, found = [1, speed, speed * speed, ...this.lively];
      for (let g = 0; g < GROUPS; g += 2) {
        const low = this.long[g], high = this.long[g + 1], unit = low[0] + high[0] || 1;
        for (const beats of PARTS) {
          const lag = Math.round(beats * beat);
          found.push(Math.max(low[lag - 1] + high[lag - 1], low[lag] + high[lag], low[lag + 1] + high[lag + 1]) / unit);
        }
      }
      return found;
    }
    // The same tempo at the speed at which it is most likely counted.
    paced(bpm) {
      if (this.asked && kin(bpm, this.asked)) return [.5, 1, 2].map(factor => bpm * factor).find(value => close(value, this.asked));
      const quick = bpm < TempoTracker.QUICK ? 2 * bpm : bpm;
      return quick > MAX_BPM || this.fast < 0 ? quick / 2 : quick;
    }
    // Above nothing if a tempo is more likely right than half of it. A song has
    // quiet and busy parts, so what it said before still counts.
    weigh(bpm) {
      const quick = bpm < TempoTracker.QUICK ? 2 * bpm : bpm, keep = .5 ** (1 / TempoTracker.GATHER);
      const now = this.pace(quick).reduce((sum, value, i) => sum + TempoTracker.PACE[i] * value, 0);
      this.said = this.said * keep + now;
      this.saying = this.saying * keep + 1;
      this.fast = this.said / this.saying;
    }
    // Decides which tempo to believe. Returns whether it is a new one.
    decide() {
      const long = TempoTracker.blend(this.long);
      if (!this.bpm) {
        this.age = this.haste = this.said = this.saying = 0;
        const found = this.survey(long), lead = found.score / Math.max(found.rival, 1e-3);
        this.votes = !found.sure ? 0 : close(found.bpm, this.vote) ? this.votes + 1 : 1;
        this.vote = found.bpm;
        // The clearer the lead, the sooner it is believed.
        if (this.votes < (lead > 1.6 ? 2 : lead > 1.3 ? 3 : 4)) return false;
        this.weigh(found.bpm);
        this.adopt(this.paced(found.bpm));
        return true;
      }
      const lately = TempoTracker.blend(this.lately), found = this.survey(lately);
      this.age++;
      if (kin(found.bpm, this.bpm)) {
        this.votes = Math.max(0, this.votes - 2);
        // Look around what the sound says, not around the last answer: small
        // errors would otherwise add up, and the tempo would wander off.
        let near = 0, top = -Infinity;
        for (let i = -12; i <= 12; i++) {
          const bpm = this.bpm * (1 + .0025 * i), score = this.score(long, bpm);
          if (score > top) { top = score; near = bpm; }
        }
        const exact = this.refine(near);
        if (Math.abs(exact - this.bpm) > .02) this.retune(exact);
        // Early on, the speed at which it is counted may turn out wrong.
        this.weigh(this.bpm);
        const likely = this.paced(this.bpm);
        this.haste = !close(likely, this.bpm) && Math.abs(this.fast) > TempoTracker.PACED ? this.haste + 1 : 0;
        if (this.asked || this.age > TempoTracker.UNTIL || this.haste < TempoTracker.HASTE) return false;
        this.adopt(likely);
        return true;
      }
      // A break or a fill is no new song: another tempo has to stay clearly
      // better, unless the present one was only found a moment ago.
      const early = this.age <= TempoTracker.SETTLED, now = this.score(lately, this.bpm);
      if (early ? found.score < TempoTracker.STRENGTH || this.score(lately, found.bpm) < TempoTracker.EARLY * now : !found.sure || found.score < TempoTracker.TAKEOVER * now) {
        this.votes = Math.max(0, this.votes - 1);
        return false;
      }
      this.votes = close(found.bpm, this.vote) ? this.votes + 1 : 1;
      this.vote = found.bpm;
      if (this.votes < (this.length < 16 * RATE ? 3 : TempoTracker.PATIENCE)) return false;
      this.age = this.said = this.saying = 0;
      // Most of what is remembered belongs to the song before.
      this.length = Math.min(this.length, (this.votes + 4) * RATE);
      this.long = this.lately.map(own => own.slice());
      this.lively = this.usual.slice();
      this.listened = 400;
      this.asked = 0;
      this.weigh(found.bpm);
      this.adopt(this.paced(found.bpm));
      return true;
    }
    adopt(bpm) {
      this.bpm = 0;
      this.bpm = this.refine(bpm);
      this.votes = this.haste = 0;
      this.settle();
    }
    // Call about once a second. Returns {bpm, ago, changed} when the beat is
    // known; `ago` is how many seconds before the newest value a beat fell, and
    // `sure` whether that is clear enough to use.
    step() {
      const count = Math.min(this.length, this.total - this.heard);
      this.heard = this.total;
      if (!count) return null;
      this.listen(count);
      if (this.length < 4 * RATE) return null;
      const changed = this.decide();
      if (!this.bpm) return null;
      const clarity = this.follow(Math.min(this.length, this.total - this.followed)), sure = clarity >= TempoTracker.CLARITY;
      this.followed = this.total;
      if (!changed && !sure) return null;
      return {bpm: this.bpm, ago: wrap(2 * this.clock - this.beat) * 60 / this.bpm + TempoTracker.LATE, clarity, sure, changed};
    }
    // The same beat can be counted at half or double speed.
    get other() {
      return this.bpm && this.bpm * 2 <= MAX_BPM ? 2 : this.bpm / 2 >= SLOWEST ? .5 : 0;
    }
    flip() {
      const factor = this.other;
      if (!factor) return;
      this.bpm *= factor;
      this.asked = this.bpm;
      this.vote = this.votes = 0;
      this.settle();
    }
  }
  Object.assign(TempoTracker, {
    RATE, WIDTH,
    LATELY: 7, LONG: 20, KEEP: 30, // seconds after which what was heard has faded
    USUAL: 160, PRIOR: .7, // the most likely tempo, and how many octaves around it are
    COMB: [[1, 1], [2, 1], [3, .5], [4, 1], [6, .4], [8, .6]], // beats apart, and their weight
    STAY: .95, // how much worse a whole number may fit before it is given up
    STRENGTH: .045, // talking and cheering stay below .035, songs above .07
    MARGIN: 1.05, PATIENCE: 6,
    SETTLED: 30, EARLY: 1, TAKEOVER: 1.2, // how much better another tempo has to be, before and after this many seconds
    // Drums and bass mark the beat. The highest sounds are mostly cymbals, which
    // like to fall half way between two beats.
    TRUST: [1.4, 1.6, 1.4, 1, 1, 1, 1, 0],
    CLARITY: 5, SWITCH: .2, LEAN: 3,
    // Learned from about two hundred idol songs whose tempo and beats are known,
    // each also with the echo of a hall and a crowd. One value for each group.
    BEATS: [
      0.2, 0.29, 0.38, 0.29, 0.2, 0.26, 0.26, 0.17, // starts on the beat
      0.29, 0.31, 0.51, 0.35, 0.01, 0.15, 0.05, 0.53, // differs from one beat to the next
      -0.23, 0.07, 0.15, 0.4, 0.41, 0.33, 0.74, 0.58, // starts a quarter of a beat early
    ],
    // The same for fast against slow songs, from 460 songs, in the order in which
    // pace() lists them: speed, liveliness, then the repeats at four heights. It
    // leans to fast a little, as most of these songs are.
    PACE: [
      -1.09, -5.61, -6.32,
      3.19, -1.69, 1.67, 14.78, -4.05, -7.28, 2.18, -7.64,
      -9.01, -3.44, -3.35, 4.1, 0.94, 0.66, -0.97, -2.26, 4.37, 2.86,
      4.9, 0.15, 4.86, 1.5, 2.55, 3.63, -1.86, 1.75, 0.74, -4.16,
      2.4, -4.43, -2.95, -4.05, 1.72, 0.54, -0.41, 4.58, -2.18, -0.11,
      3.4, -0.06, 2.5, -1.28, 1.45, 0.41, 1.09, 6.13, -2.88, -1.41,
      -1.91, -0.43, 1.1, 0.25, -1.98, 0.69, -5.85, -0.97, -0.75, 2.12,
      -2.63, 4.1, -0.46, 2.1, 3.17, -2.13, -0.98, 0.46, 1.17, 0.98,
      0.5, -0.05, 3.65, 7.81, 1.79, -0.29, 0.63, -0.82, 3.56, -0.45,
      2.07, 0.1, 1.83, 3.57, -1.98, 0.75, -1.95, 2.22, 0.08, -5.08,
    ],
    QUICK: 110, // a slower one may be a fast song counted at half its speed
    GATHER: 30, // seconds after which what was said about it counts half
    PACED: .4, HASTE: 3, UNTIL: 40, // how sure, for how long, and until when it may still change
    LATE: .03, // A sound shows in the spectrum only once it fills enough of the window.
  });

  if (typeof registerProcessor === 'function') {
    registerProcessor('tempo-envelope', class extends AudioWorkletProcessor {
      constructor() {
        super();
        this.envelope = new TempoEnvelope(sampleRate);
        this.values = [];
      }
      process([input]) {
        const left = input[0], right = input[1];
        // Nothing arrives while a player is paused or a stream has ended.
        const samples = left ? right ? left.map((x, i) => (x + right[i]) / 2) : left : new Float32Array(128);
        this.envelope.push(samples, (...frame) => this.values.push(...frame));
        if (this.values.length >= 10 * WIDTH) {
          this.port.postMessage({values: this.values, time: currentTime + samples.length / sampleRate - this.envelope.since});
          this.values = [];
        }
        return true;
      }
    });
  } else {
    globalThis.TempoEnvelope = TempoEnvelope;
    globalThis.TempoTracker = TempoTracker;
  }
})();
