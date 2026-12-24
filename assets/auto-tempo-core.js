// Tempo and beat detection without a model or a library. TempoEnvelope reduces
// sound to 100 "how much louder did it just get" values a second; it runs on
// the audio thread when the browser offers one. TempoTracker looks for the
// spacing at which those values repeat, and for where the beats fall.
(() => {
  'use strict';
  const RATE = 100, HISTORY = 12 * RATE, MIN_BPM = 80, MAX_BPM = 220;
  const SLOWEST = 55; // Not found by itself, only by asking for half the speed.

  const EDGES = [150, 400, 1000, 2500, 6000]; // Hz between the six bands

  class TempoEnvelope {
    constructor(sampleRate) {
      const bands = EDGES.length + 1;
      this.hop = sampleRate / RATE;
      this.pass = EDGES.map(hz => 1 - Math.exp(-2 * Math.PI * Math.min(hz, sampleRate / 6) / sampleRate));
      this.first = new Float64Array(EDGES.length);
      this.second = new Float64Array(EDGES.length);
      this.sums = new Float64Array(bands);
      this.peaks = new Float64Array(bands).fill(1e-9);
      this.levels = new Float64Array(bands);
      this.count = 0;
      this.due = this.hop;
    }
    // Calls emit(bass rise, whole rise, loudness) once per hundredth of a second.
    push(samples, emit) {
      const {first, second, sums, pass} = this, edges = pass.length;
      for (let i = 0; i < samples.length; i++) {
        const x = samples[i];
        let below = 0;
        for (let k = 0; k < edges; k++) {
          first[k] += pass[k] * (x - first[k]);
          second[k] += pass[k] * (first[k] - second[k]);
          const part = second[k] - below;
          below = second[k];
          sums[k] += part * part;
        }
        sums[edges] += (x - below) * (x - below);
        if (++this.count >= this.due) {
          this.due += this.hop;
          this.frame(emit);
        }
      }
    }
    frame(emit) {
      const {sums, peaks, levels} = this;
      let loudness = 0, bass = 0, whole = 0;
      for (let band = 0; band < sums.length; band++) {
        const energy = sums[band] / this.hop;
        loudness += energy;
        // The floor follows the music's own loudness, so volume does not matter.
        peaks[band] = Math.max(energy, peaks[band] * .9985, 1e-9);
        const level = Math.log(energy / peaks[band] + 1e-2), rise = Math.max(0, level - levels[band]);
        levels[band] = level;
        sums[band] = 0;
        whole += rise;
        if (!band) bass = rise;
      }
      emit(bass, whole, loudness);
    }
  }

  const PILES = 32, SHAPE = [1, .6, .15], NOISE = (1 + 2 * .36 + 2 * .0225) / PILES * .67;
  const close = (a, b, tolerance = .02) => Math.abs(a / b - 1) < tolerance;

  class TempoTracker {
    constructor() {
      this.bass = new Float32Array(HISTORY);
      this.all = new Float32Array(HISTORY);
      this.total = 0;
      this.forget();
    }
    // Drops everything heard, for another song.
    forget() {
      this.bpm = 0;
      this.flipped = null; // a tempo the listener asked to count at another speed
      this.restart();
    }
    // Drops the sound but keeps the tempo, for a pause or a seek.
    restart() {
      this.length = 0;
      this.quiet = 0;
      this.vote = 0;
      this.votes = 0;
      this.memory = null;
      this.settle();
    }
    push(bass, whole, loudness) {
      this.quiet = loudness < 1e-8 ? this.quiet + 1 : 0;
      if (this.quiet > RATE / 2) { if (this.length) this.restart(); this.total++; return; }
      const slot = this.total++ % HISTORY;
      this.bass[slot] = bass;
      this.all[slot] = whole;
      this.length = Math.min(HISTORY, this.length + 1);
    }
    recent(source, length) {
      const values = new Float32Array(length);
      let mean = 0;
      for (let i = 0; i < length; i++) mean += values[i] = source[(this.total - length + i) % HISTORY];
      mean /= length;
      for (let i = 0; i < length; i++) values[i] -= mean;
      return values;
    }
    // How well the sound repeats after each delay, averaged over recent calls.
    listen() {
      const x = this.recent(this.all, this.length), n = x.length;
      const longest = Math.min(n - RATE, 8 * 60 * RATE / SLOWEST) + 1, fresh = new Float32Array(longest + 1);
      let power = 0;
      for (let i = 0; i < n; i++) power += x[i] * x[i];
      if (!(power > 0)) return;
      for (let lag = 1; lag <= longest; lag++) {
        let sum = 0;
        for (let i = lag; i < n; i++) sum += x[i] * x[i - lag];
        fresh[lag] = sum / (n - lag) * n / power;
      }
      if (this.memory) for (let lag = 1; lag < this.memory.length; lag++) fresh[lag] += TempoTracker.MEMORY * (this.memory[lag] - fresh[lag]);
      this.memory = fresh;
    }
    repeats(lag) {
      const low = Math.floor(lag), part = lag - low;
      return low + 1 < this.memory.length ? this.memory[low] * (1 - part) + this.memory[low + 1] * part : 0;
    }
    candidate() {
      if (!this.memory) return null;
      let best = null;
      for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm += .5) {
        const lag = 60 * RATE / bpm, one = this.repeats(lag), two = this.repeats(2 * lag), four = this.repeats(4 * lag);
        const score = (one + .6 * two + .4 * four) * Math.exp(-.5 * (Math.log2(bpm / 145) / .7) ** 2);
        if (!best || score > best.score) best = {bpm, score, strength: (one + two + four) / 3};
      }
      if (this.flipped && close(best.bpm, this.flipped.from, .03)) best.bpm = this.flipped.to;
      return best;
    }
    // Several beats apart, a small difference in tempo becomes easy to see.
    refine(near) {
      let best = near, top = -Infinity;
      for (let i = -20; i <= 20; i++) {
        const bpm = near * (1 + i * .001), lag = 60 * RATE / bpm;
        const score = this.repeats(2 * lag) + this.repeats(4 * lag) + this.repeats(8 * lag);
        if (score > top) { top = score; best = bpm; }
      }
      return best;
    }
    // A clock counts beats at the known tempo. The rises in loudness of about
    // the last twenty seconds are added up by where they fell within its beat.
    // The tallest pile is the beat. Returns how far it stands out from noise.
    follow(count) {
      const bass = this.recent(this.bass, count), all = this.recent(this.all, count);
      const turn = this.bpm / 60 / RATE, keep = TempoTracker.KEEP ** (count / RATE), {piles} = this;
      for (let k = 0; k < PILES; k++) piles[k] *= keep;
      this.power *= keep;
      for (let i = 0; i < count; i++) {
        const x = all[i] + TempoTracker.BASS * bass[i], at = (this.clock + (i + 1) * turn) % 1 * PILES;
        const low = Math.floor(at), part = at - low;
        piles[low % PILES] += x * (1 - part);
        piles[(low + 1) % PILES] += x * part;
        this.power += x * x;
      }
      this.clock = (this.clock + count * turn) % 1;
      const height = k => {
        let sum = 0;
        for (let d = -2; d <= 2; d++) sum += SHAPE[Math.abs(d)] * piles[(k + d + PILES) % PILES];
        return sum;
      };
      const heights = Array.from(piles, (_, k) => height(k));
      let top = heights.indexOf(Math.max(...heights));
      if (this.settled) {
        // Stay with the present beat unless another place is clearly better.
        const now = Math.round(this.beat * PILES);
        let near = now;
        for (let d = -2; d <= 2; d++) if (heights[(now + d + PILES) % PILES] > heights[(near + PILES) % PILES]) near = now + d;
        near = (near + PILES) % PILES;
        if (heights[top] < TempoTracker.SWITCH * heights[near]) top = near;
      }
      // A parabola through the top and its neighbours, for less than one step.
      const a = heights[(top + PILES - 1) % PILES], b = heights[top], c = heights[(top + 1) % PILES];
      const bend = a - 2 * b + c, target = (top + (bend < 0 ? Math.max(-.5, Math.min(.5, .5 * (a - c) / bend)) : 0)) / PILES;
      const away = ((target - this.beat) % 1 + 1.5) % 1 - .5;
      this.beat = ((this.beat + (this.settled && Math.abs(away) < .1 ? .4 * away : away)) % 1 + 1) % 1;
      this.settled = true;
      return b / Math.sqrt(this.power * NOISE || 1);
    }
    // Starts the clock again and shows it everything still remembered.
    settle() {
      this.piles = new Float64Array(PILES);
      this.clock = this.beat = this.power = 0;
      this.settled = false;
      this.followed = this.total - this.length;
    }
    // Call about once a second. Returns {bpm, ago, changed} when the beat is
    // known; `ago` is how many seconds before the newest value a beat fell, and
    // `sure` whether that is clear enough to use.
    step() {
      if (this.length < (this.bpm ? 5 : 6) * RATE) return null;
      this.listen();
      const found = this.candidate();
      const heard = found && found.strength > TempoTracker.STRENGTH ? found.bpm : 0;
      if (!heard) this.votes = 0;
      else if (close(heard, this.vote)) { this.votes++; this.vote = heard; }
      else { this.vote = heard; this.votes = 1; }
      let changed = false;
      if (this.votes >= (this.bpm ? 7 : 4) && !(this.bpm && close(heard, this.bpm, .03))) {
        this.bpm = this.refine(heard);
        this.settle();
        changed = true;
      } else if (this.bpm && heard && close(heard, this.bpm, .03)) {
        this.bpm += .2 * (this.refine(this.bpm) - this.bpm);
      }
      if (!this.bpm) return null;
      const clarity = this.follow(Math.min(this.length, this.total - this.followed));
      this.followed = this.total;
      const sure = clarity >= TempoTracker.CLARITY;
      if (!changed && !sure) return null;
      return {bpm: this.bpm, ago: ((this.clock - this.beat) % 1 + 1) % 1 * 60 / this.bpm, clarity, sure, changed};
    }
    // The same beat can be counted at half or double speed.
    get other() {
      return this.bpm && this.bpm * 2 <= MAX_BPM ? 2 : this.bpm / 2 >= SLOWEST ? .5 : 0;
    }
    flip() {
      const factor = this.other;
      if (!factor) return;
      const from = this.bpm;
      this.bpm *= factor;
      this.flipped = this.flipped && close(this.bpm, this.flipped.from, .03) ? null : {from, to: this.bpm};
      this.vote = this.votes = 0;
      this.settle();
    }
  }
  TempoTracker.STRENGTH = .1;
  TempoTracker.CLARITY = 5;
  TempoTracker.MEMORY = .7;
  TempoTracker.BASS = 1;
  TempoTracker.KEEP = .95;
  TempoTracker.SWITCH = 1.2;
  TempoTracker.RATE = RATE;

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
        if (this.values.length >= 30) {
          this.port.postMessage({values: this.values, time: currentTime + samples.length / sampleRate});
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
