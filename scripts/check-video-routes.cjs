'use strict';
// Choosing among Bilibili's file servers, with made-up servers and no network.
const assert = require('node:assert/strict');
const {create, flowMeter, label} = require('../assets/video-routes.js');

const at = name => `https://upos-sz-${name}.bilivideo.com/upgcxcode/1/2/3.mp4?upsig=a%2Bb`;
const [near, far, slow] = ['mirrorcosov', 'mirrorcos', 'mirrorali'].map(at);
const source = {src: far, srcs: [far, near, slow], size: 100e6, duration: 200};

/** Servers by address: how long each takes, or that it refuses, breaks off or never answers. */
function world(servers) {
  const asked = [], kept = new Map(), clock = {ms: 1e12};
  const fetch = (src, {headers, signal}) => {
    asked.push({src, range: headers.Range});
    const server = servers[src];
    if (server.refuses) return Promise.resolve({status: 403});
    const bytes = 384 * 1024, parts = server.parts || 1;
    let sent = 0;
    const read = () => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')));
      if (sent === parts) return resolve({done: true});
      if (server.breaks && sent) return reject(new Error('cut'));
      if (server.hangs && sent >= server.hangs) return;
      setTimeout(() => { sent++; resolve({done: false, value: {length: bytes / parts}}); }, server.ms || 0);
    });
    return Promise.resolve({status: 206, body: {getReader: () => ({read})}});
  };
  const storage = {getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value)};
  const begun = Date.now();
  const open = () => create({fetch, storage, now: () => clock.ms + Date.now() - begun});
  return {asked, clock, open, routes: open()};
}

(async () => {
  // The quickest wins, measured where playback starts, and is then used without asking again.
  let here = world({[far]: {ms: 80}, [near]: {ms: 10}, [slow]: {ms: 120}});
  assert.equal(await here.routes.pick(source, {at: 100}), near);
  assert.deepEqual(here.asked.map(entry => entry.range), Array(3).fill('bytes=50000000-50393215'));
  assert.equal(await here.routes.pick(source), near);
  assert.equal(await here.open().pick(source), near, 'A later visit should remember');
  assert.equal(here.asked.length, 3);
  here.clock.ms += 5 * 60 * 60 * 1000;
  await here.routes.pick(source);
  assert.equal(here.asked.length, 6, 'An old result should be measured again');
  await here.routes.pick(source, {fresh: true});
  assert.equal(here.asked.length, 9);
  // The end of a file is asked for in full, not past its end.
  await here.routes.pick(source, {at: 9999, fresh: true});
  assert.equal(here.asked.at(-1).range, 'bytes=95000000-95393215');

  // Playing need not wait for the race, which only says later who was quicker.
  here = world({[far]: {ms: 80}, [near]: {ms: 10}, [slow]: {ms: 120}});
  let begin = here.routes.start(source, {at: 100});
  assert.equal(begin.src, far);
  assert.equal(await begin.racing, near);
  begin = here.routes.start(source);
  assert.deepEqual([begin.src, begin.racing, here.asked.length], [near, null, 3]);
  here.routes.failed(near);
  assert.notEqual(here.routes.start(source).src, near);

  // The other way round for a viewer in China.
  here = world({[far]: {ms: 10}, [near]: {ms: 80}, [slow]: {ms: 40}});
  assert.equal(await here.routes.pick(source), far);

  // A server that refuses or breaks off never wins, and is left alone for a while.
  here = world({[far]: {refuses: true}, [near]: {breaks: true, parts: 4}, [slow]: {ms: 30}});
  assert.equal(await here.routes.pick(source), slow);
  assert.equal(await here.routes.pick(source, {fresh: true}), slow);
  assert.equal(here.asked.length, 3);

  // One that failed in playback is not chosen again, though it was the quickest.
  here = world({[far]: {ms: 40}, [near]: {ms: 5}, [slow]: {ms: 80}});
  assert.equal(await here.routes.pick(source), near);
  here.routes.failed(near);
  assert.equal(await here.routes.pick(source), far);
  assert.equal(await here.routes.pick(source, {avoid: new Set(source.srcs)}), null);

  // With every server silent or refusing, the start is not held up for long.
  here = world({[far]: {hangs: 1, parts: 4}, [near]: {hangs: 3, parts: 4}, [slow]: {hangs: 1, parts: 4}});
  const begun = Date.now();
  assert.equal(await here.routes.pick(source), near, 'The one that got furthest');
  assert(Date.now() - begun < 3200);
  here = world({[far]: {refuses: true}, [near]: {refuses: true}, [slow]: {refuses: true}});
  assert.equal(await here.routes.pick(source), far);
  assert.equal(await here.routes.pick(source), far, 'All at rest: ask them all again');

  // Addresses without a choice are used as they are.
  assert.equal(await here.routes.pick({src: near}), near);

  // While playing: another server has to be clearly quicker than what comes in.
  here = world({[far]: {ms: 60}, [near]: {ms: 10}, [slow]: {ms: 60}});
  assert.equal(await here.routes.better(source, {at: 100, mbps: 2}), near);
  assert.equal(here.asked.length, 2, 'The line is left to the picture');
  assert.equal(here.asked[0].range, 'bytes=50000000-50786431');
  assert.equal(await here.routes.pick(source), near);
  assert.equal(await here.routes.better({...source, src: slow}, {mbps: 5000}), null);
  // If nothing comes in, a new connection to the same server may be all it takes.
  here = world({[far]: {ms: 5}, [near]: {ms: 60}, [slow]: {ms: 60}});
  assert.equal(await here.routes.better(source, {mbps: 0}), far);
  assert.notEqual(await here.routes.better(source, {mbps: 0, leave: true}), far, 'Only once');
  assert.equal(await here.routes.better({src: near, srcs: [near]}, {mbps: 1}), null);

  // Every server by itself, for those who want to see.
  here = world({[far]: {ms: 40}, [near]: {ms: 5}, [slow]: {refuses: true}});
  const told = [];
  await here.routes.measure(source, {tell: src => told.push(src)});
  assert.deepEqual(told, [far, near, slow, '']);
  assert(here.routes.about(near).mbps > here.routes.about(far).mbps && here.routes.about(far).mbps > 0);
  assert.deepEqual(here.routes.about(slow), {mbps: 0, failed: true});

  // A video being filled: how much of it comes in per second, and how long that goes on.
  const play = (meter, {rate, seconds, ahead = 0, at = 0}) => {
    let t = 0;
    while (t < seconds) {
      t += .5;
      const go = ahead + rate * .5 >= .5 ? .5 : 0;
      at += go;
      ahead += rate * .5 - go;
      const said = meter.step({seconds: .5, at, ahead, waiting: !go});
      if (said) return {said, t, at, ahead};
    }
    return {said: '', t, at, ahead};
  };
  assert.equal(play(flowMeter(), {rate: 4, seconds: 300}).said, '');
  assert.equal(play(flowMeter(), {rate: 1.1, seconds: 300}).said, '', 'Just enough is enough');
  const first = play(flowMeter(), {rate: 0, seconds: 30});
  assert.deepEqual([first.said, first.t], ['stopped', 4]);
  // It is noticed before the picture stops, and the rate is known.
  const meter = flowMeter(), dry = play(meter, {rate: .5, seconds: 60, ahead: 12});
  assert.equal(dry.said, 'short');
  assert(dry.ahead > 6 && Math.abs(meter.rate - .5) < .01);
  // Left in peace for 15 s, then 30 s, when nothing better was found; 10 s, then 20 s, after a change.
  meter.stayed();
  assert.equal(play(meter, {rate: 0, seconds: 90}).t, 15);
  meter.stayed();
  assert.equal(play(meter, {rate: 0, seconds: 90}).t, 30);
  meter.changed();
  assert.equal(play(meter, {rate: 0, seconds: 90}).t, 10);
  meter.changed();
  assert.equal(play(meter, {rate: 0, seconds: 90}).t, 20);
  meter.changed(); meter.forget(); meter.changed();
  assert.equal(play(meter, {rate: 0, seconds: 90}).t, 10);
  // A jump to another place is not taken for speed.
  const jump = flowMeter();
  play(jump, {rate: 1, seconds: 10, ahead: 3});
  jump.step({seconds: .5, at: 100, ahead: 0, waiting: true});
  assert.equal(jump.rate, 0);

  assert.equal(label(near), 'mirrorcosov');
  assert.equal(label('https://upos-hz-mirrorakam.akamaized.net/x.mp4'), 'mirrorakam');
  console.log('Video routes passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
