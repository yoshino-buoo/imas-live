// The view turns with the phone: same angle, right axis, hardly any delay.
const assert = require('node:assert/strict');
const {createGyro} = require('../assets/gyro.js');
const RAD = Math.PI / 180, near = (a, b, by, what) => assert.ok(Math.abs(a - b) < by, `${what}: ${a.toFixed(3)} instead of ${b.toFixed(3)}`);

// Alpha, beta and gamma of a phone: turned about the vertical, leant back from upright,
// and lying on one side by `turned` as a page in landscape is.
function pose(heading, lean, turned) {
  const mul = (a, b) => a.map(row => b[0].map((_, j) => row.reduce((sum, v, k) => sum + v * b[k][j], 0)));
  const z = d => { const [c, s] = [Math.cos(d * RAD), Math.sin(d * RAD)]; return [[c, -s, 0], [s, c, 0], [0, 0, 1]]; };
  const x = d => { const [c, s] = [Math.cos(d * RAD), Math.sin(d * RAD)]; return [[1, 0, 0], [0, c, -s], [0, s, c]]; };
  const m = mul(mul(z(heading), x(90 - lean)), z(turned)), gamma0 = m[2][2] < 0 ? -1 : 1;
  // The browser's order is Z, X', Y'' with gamma between -90 and 90.
  const beta = Math.atan2(m[2][1], gamma0 * Math.hypot(m[2][0], m[2][2]));
  return [Math.atan2(-m[0][1] * gamma0, m[1][1] * gamma0) / RAD, beta / RAD, Math.atan2(-m[2][0] * gamma0, m[2][2] * gamma0) / RAD];
}

for (const turned of [0, 90, -90]) for (const lean of [0, 35, 60, 80]) {
  const gyro = createGyro(() => turned), settle = () => { for (let i = 0; i < 60; i++) gyro.step(1 / 60); };
  const hold = (heading, extra = 0) => gyro.reading(...pose(heading, lean + extra, turned));
  const at = `page ${turned}, leant ${lean}`;
  gyro.start();
  hold(170);
  for (let h = 170; h <= 200; h += 2) hold(h);
  settle();
  near(gyro.yaw / RAD, 30, .1, at + ', turned left past north');
  near(gyro.pitch / RAD, 0, .1, at + ', level meanwhile');
  hold(170);
  settle();
  near(gyro.yaw / RAD, 0, .1, at + ', back again');
  hold(170, 8);
  settle();
  near(gyro.pitch / RAD, -8, .1, at + ', leant further looks down');
  near(gyro.yaw / RAD, 0, .1, at + ', and not aside');
  gyro.reset();
  hold(170, 8);
  settle();
  near(Math.hypot(gyro.yaw, gyro.pitch), 0, .001, at + ', straight ahead after a reset');
}

// Following a steady turn: the delay in milliseconds, alike at 60 and 120 pictures a second.
for (const rate of [60, 120]) {
  const gyro = createGyro(), speed = 90;
  gyro.start();
  for (let i = 0; i <= rate / 2; i++) { gyro.reading(...pose(speed * i / rate, 40, 0)); gyro.step(1 / rate); }
  const late = (speed / 2 - gyro.yaw / RAD) / speed * 1000;
  assert.ok(late >= 0 && late < 30, `${rate} Hz: ${late.toFixed(1)} ms late`);
}

// A trembling hand hardly shows.
const calm = createGyro();
calm.start();
let widest = 0;
for (let i = 0; i < 240; i++) {
  calm.reading(...pose(.06 * (i % 2 ? 1 : -1), 40, 0));
  calm.step(1 / 60);
  if (i > 60) widest = Math.max(widest, Math.abs(calm.yaw / RAD));
}
assert.ok(widest < .1, 'trembling: ' + widest);

// Turning the page keeps the view.
let page = 0;
const turning = createGyro(() => page);
turning.start();
turning.reading(...pose(0, 40, 0));
turning.reading(...pose(25, 40, 0));
page = 90;
turning.reading(...pose(25, 40, 90));
for (let i = 0; i < 60; i++) turning.step(1 / 60);
near(turning.yaw / RAD, 25, .1, 'after the page turned');
console.log('Gyroscope: turns by the same angle on every axis, without lag.');
