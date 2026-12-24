'use strict';
// Glows must come from numbers: Safari adds noise to pictures taken from a 2D canvas.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {runInNewContext} = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '../assets', file), 'utf8');

const window = {THREE: {DataTexture: class { constructor(data, width, height) { this.image = {data, width, height}; } }}};
runInNewContext(read('glow-textures.js'), {window, Math, Array, Uint8Array});
const {radial, vertical, white, fan, pool} = window.__glowTextures;
const at = (map, x, y) => [...map.image.data.slice((y * map.image.width + x) * 4, (y * map.image.width + x) * 4 + 4)];

const glow = radial(128, 128, [[0, 255, 255, 248, 1], [.5, 255, 74, 4, .22], [1, 0, 0, 0, 0]]);
for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
  for (const [u, v] of [[127 - x, y], [x, 127 - y], [y, x]]) assert.deepEqual(at(glow, x, y), at(glow, u, v));
  if (x) assert(at(glow, x, y)[3] >= at(glow, x - 1, y)[3], 'a glow only brightens towards its middle');
}
assert.equal(at(glow, 0, 0)[3], 0);
assert(at(glow, 64, 64)[3] > 245);

// The first row is the bottom one, as in WebGL.
const bar = vertical(4, 64, [[0, 0, 0, 0, 0], [1, 255, 255, 255, 1]]);
assert(at(bar, 0, 0)[3] > 250 && at(bar, 0, 63)[3] < 5);
const feathers = fan();
assert(at(feathers, 128, 180)[3] > 200, 'feathers point up');
assert.equal(at(feathers, 128, 20)[3], 0);
for (let y = 0; y < 256; y++) for (let x = 0; x < 128; x++) assert(Math.abs(at(feathers, x, y)[3] - at(feathers, 255 - x, y)[3]) <= 1);
assert.deepEqual(JSON.parse(JSON.stringify(white([0, 1]))), [[0, 255, 255, 255, 1]]);

// Light on the floor dies out before the picture ends, or its square would show.
const spill = pool();
for (let x = 0; x < 110; x++) for (const y of [0, 129]) assert(at(spill, x, y)[3] <= 2);
for (let y = 0; y < 130; y++) for (const x of [0, 109]) assert(at(spill, x, y)[3] <= 2);
assert(at(spill, 55, 65)[3] > 250);

// The lamps of the hall too: their halo and lens are added to the picture as light.
const venue = read('venue.js');
for (const name of ['flare', 'lens']) {
  const body = venue.slice(venue.indexOf(`function ${name}(`)).split('\n  }\n')[0];
  assert(body.includes('radial(') && !/canvas'|CanvasTexture/.test(body), `${name} must not come from a canvas`);
}

const simulator = read('simulator.js');
// Full light, an even fade of the light itself, then out at 90 seconds but for an ember.
const from = simulator.indexOf('const _UO_BURN='), burn = runInNewContext(
  simulator.slice(from, simulator.indexOf('function _uoCoreRGB(', from)) + ';Object.assign(_calcUoBri, {left: _uoLeft})', {Math, Object});
for (const [type, full, hold] of [['ex', 600, 20], ['std', 400, 30]]) {
  const light = age => (burn(type, age) / full) ** 2.2;
  assert.equal(burn(type, hold), full);
  // The number on the button: 100 while the light is full, then an even countdown.
  assert.equal(burn.left(type, hold), 1);
  assert(Math.abs(burn.left(type, (hold + 90) / 2) - .5) < 1e-9);
  assert.equal(burn.left(type, 90), 0);
  for (let age = hold; age < 88; age++) assert(Math.abs(light(age) - light(age + 1) - (light(age + 1) - light(age + 2))) < 1e-9);
  assert(burn(type, 74) > full * .5, `${type} looks more than half bright for most of its life`);
  assert(burn(type, 90) > 100 && burn(type, 90) < full * .35 && burn(type, 90) === burn(type, 900), `${type} keeps an ember`);
}
console.log('Glow textures: smooth, symmetric and free of canvas pictures.');
