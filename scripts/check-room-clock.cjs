'use strict';
// Deterministic four-timestamp tests, no browser.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const window = {};
let time = 0, localEpoch = 2000000;
const context = {window, performance: {now: () => time}, Date: {now: () => localEpoch + time}};
for (const name of ['room-clock.js']) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../assets', name), 'utf8'), context);
}
const clock = window.RoomClock;
const server = 1700000000000;
function exchange(out, processing, back, epoch = server) {
  const sent = time, received = epoch + sent + out;
  time += out + processing + back;
  return clock.sample(sent, {received, sent: received + processing}, time);
}

assert.equal(clock.now(), localEpoch);
assert(exchange(40, 100, 40));
assert.equal(clock.now(), server + time);
assert.equal(clock.stats().rttMs, 80);
localEpoch += 3600000;
exchange(40, 0, 40);
exchange(15, 0, 230);
exchange(95, 0, 20);
exchange(40, 0, 40);
time += 160;
clock.bootstrap(server + time - 160);
assert.equal(clock.now(), server + time, 'snapshot delayed by 120 ms cannot move the clock');
assert(!exchange(0, 0, 5000));
assert(!clock.sample(time, {received:server, sent:server-1}, time));
assert(!clock.sample(time, {}, time));
assert.equal(clock.stats().samples, 5);

clock.refresh();
const behind = server - 100;
exchange(10, 5, 10, behind);
assert.equal(clock.now(), server + time, 'no immediate negative step');
let previous = clock.now();
for (let i = 0; i < 200; i++) {
  time += 10;
  assert(clock.now() > previous);
  previous = clock.now();
}
assert.equal(clock.now(), behind + time);
clock.refresh();
exchange(10, 5, 10, server + 60000);
assert.equal(clock.now(), behind + time);
exchange(10, 5, 10, server + 60000);
assert.equal(clock.now(), server + time + 60000, 'resume after suspended monotonic clock');
const beforeReconnect = clock.now();
clock.join(time - 400, {received: beforeReconnect-350, sent: beforeReconnect-350}, time);
assert.equal(clock.now(), beforeReconnect, 'asymmetric reconnect cannot rewind playback');
assert.equal(clock.stats().samples, 1);
clock.reset();
clock.join(time - 80, null, time);
assert(!clock.synced);
clock.bootstrap(server + time - 40);
assert.equal(clock.now(), server + time, 'legacy relay fallback');
clock.reset();
assert.equal(clock.now(), localEpoch + time);

console.log('Clock sampling, jitter rejection, slew, resume and legacy sync passed');
