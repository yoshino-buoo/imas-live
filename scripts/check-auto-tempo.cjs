'use strict';
// Automatic BPM against generated sound whose tempo and beats are known.
const assert = require('node:assert/strict');
require('../assets/auto-tempo-core.js');
const {TempoEnvelope, TempoTracker} = globalThis;
const RATE = 22050;

let seed = 7;
const noise = () => (seed = seed * 16807 % 2147483647) / 1073741823.5 - 1;

function song(bpm, seconds, {first = .37, volume = 1} = {}) {
  const sound = new Float32Array(RATE * seconds), beat = 60 / bpm;
  const add = (at, length, tone) => {
    const start = Math.round(at * RATE);
    for (let i = 0; i < length && start + i < sound.length; i++) sound[start + i] += volume * tone(i);
  };
  add(0, sound.length, () => .01 * noise());
  for (let k = 0; first + k * beat < seconds; k++) {
    add(first + k * beat, 2500, i => .6 * Math.sin(2 * Math.PI * 70 * i / RATE) * Math.exp(-i / 700));
    if (k % 2) add(first + k * beat, 2500, i => .15 * noise() * Math.exp(-i / 500));
    add(first + (k + .5) * beat, 600, i => .07 * noise() * Math.exp(-i / 150));
  }
  return sound;
}

function listener() {
  const envelope = new TempoEnvelope(RATE), tracker = new TempoTracker();
  let frames = 0;
  return {tracker, hear(sound) {
    const start = frames / TempoTracker.RATE, found = [];
    envelope.push(sound, (...frame) => {
      tracker.push(...frame);
      if (++frames % TempoTracker.RATE) return;
      const result = tracker.step(), at = frames / TempoTracker.RATE - start;
      if (result) found.push({...result, at, beat: at - result.ago});
    });
    return found;
  }};
}

for (const bpm of [113.3, 128, 150.4, 175, 190]) {
  for (const volume of [1, .02]) {
    const found = listener().hear(song(bpm, 30, {volume})), last = found.at(-1);
    assert(last, `${bpm} BPM was not found`);
    assert(found[0].at <= 12, `${bpm} BPM took ${found[0].at} s`);
    assert(Math.abs(last.bpm - bpm) < .6, `${bpm} BPM was heard as ${last.bpm}`);
    const off = ((last.beat - .37) * bpm / 60 % 1 + 1.5) % 1 - .5;
    assert(last.sure && Math.abs(off) < .06, `${bpm} BPM: beat off by ${off}`);
  }
}

// A slow song may be counted at double speed. Asked for half of it, it stays there.
{
  const {tracker, hear} = listener();
  hear(song(92, 20));
  assert([92, 184].some(bpm => Math.abs(tracker.bpm - bpm) < .6), '92 BPM was heard as ' + tracker.bpm);
  if (tracker.bpm > 100) tracker.flip();
  hear(song(92, 30));
  assert(Math.abs(tracker.bpm - 92) < .3, '92 BPM was lost: ' + tracker.bpm);
}

// In a hall with a loud crowd, and through a break without drums, the tempo is
// found, does not wander, and is never taken for another.
for (const bpm of [128, 165, 190]) {
  const {tracker, hear} = listener(), sound = song(bpm, 60), hall = new Float32Array(sound.length);
  const echo = Math.round(.043 * RATE);
  for (let i = 0; i < hall.length; i++) hall[i] = sound[i] + (i >= echo ? .7 * hall[i - echo] : 0);
  for (let i = 0; i < hall.length; i++) {
    const at = i / RATE, playing = at < 30 || at > 38;
    hall[i] = (playing ? .5 * hall[i] : 0) + (.06 + .03 * Math.sin(at)) * noise();
  }
  const found = hear(hall);
  assert(found[0]?.at <= 12, `${bpm} BPM was not found among the crowd`);
  assert.equal(found.filter(result => result.changed).length, 1, `${bpm} BPM was given up`);
  for (const result of found) if (result.at > 15) assert(Math.abs(result.bpm - bpm) < .3, `${bpm} BPM wandered to ${result.bpm}`);
}

// Another song is followed; talking, noise and silence do not change the tempo.
const {tracker, hear} = listener();
hear(song(128, 25));
assert(Math.abs(tracker.bpm - 128) < .6);
const hiss = Float32Array.from({length: RATE * 20}, () => .1 * noise());
assert(!hear(hiss).some(result => result.changed));
assert(!hear(new Float32Array(RATE * 10)).length);
assert(Math.abs(tracker.bpm - 128) < 1);
hear(song(170, 25));
assert(Math.abs(tracker.bpm - 170) < .6, 'did not follow the next song: ' + tracker.bpm);
assert(!listener().hear(hiss).length);

// A corrected speed holds, and can be undone.
assert.equal(tracker.other, .5);
tracker.flip();
hear(song(170, 20));
assert(Math.abs(tracker.bpm - 85) < .5, 'the correction was lost: ' + tracker.bpm);
tracker.flip();
hear(song(170, 20));
assert(Math.abs(tracker.bpm - 170) < .6);

// Every tempo that can be found can be doubled or halved, down to 55.
for (let bpm = 80; bpm <= 220; bpm++) {
  tracker.bpm = bpm;
  assert(tracker.other, `${bpm} BPM cannot be changed`);
}
const slow = listener();
slow.hear(song(140, 20));
assert.equal(slow.tracker.other, .5);
slow.tracker.flip();
const half = slow.hear(song(140, 30, {first: .37 + 60 / 140 * Math.ceil(20 * 140 / 60) - 20})).at(-1);
assert(half.sure && Math.abs(slow.tracker.bpm - 70) < .3, 'half speed was lost: ' + slow.tracker.bpm);
assert.equal(slow.tracker.other, 2);
slow.tracker.flip();
slow.hear(song(140, 20));
assert(Math.abs(slow.tracker.bpm - 140) < .6);
console.log('Automatic BPM checks passed');
