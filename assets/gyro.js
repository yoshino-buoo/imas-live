// Looking around by turning the phone. The picture turns by the same angle as the
// phone does, held upright or on its side, and nothing is added to it but a filter for
// the trembling of the sensor. simulator.js puts the two angles on top of any view.
(function (root) {
  'use strict';
  const RAD = Math.PI / 180, LIMIT = 1.25;

  // Heading and pitch of the direction the back of the phone points in, from the angles
  // the browser reports and how far the page is turned on the screen.
  function direction(alpha, beta, gamma, turned) {
    const a = alpha * RAD, b = beta * RAD, g = gamma * RAD, s = turned * RAD;
    const [ca, sa, cb, sb, cg, sg] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(g), Math.sin(g)];
    // The phone's own axes in the room: x east, y north, z up.
    const x = [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg], y = [-sa * cb, ca * cb, sb];
    const back = [-(ca * sg + sa * sb * cg), -(sa * sg - ca * sb * cg), -cb * cg];
    // Up on the page, whichever way it is turned.
    const up = y.map((v, i) => v * Math.cos(s) + x[i] * Math.sin(s));
    // Lying flat, the back points at the floor and says nothing about left and right. There
    // the upper edge of the page does. In between, each counts for its share.
    const east = back[0] - up[0] * back[2], north = back[1] - up[1] * back[2];
    return {yaw:Math.atan2(-east, north), pitch:Math.asin(Math.max(-1, Math.min(1, back[2])))};
  }

  const wrap = angle => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));

  function createGyro(screenAngle = () => 0) {
    let base = null, last = null, page = null, seen = false;
    const goal = {yaw:0, pitch:0}, kept = {yaw:0, pitch:0};
    const gyro = {
      on:false, yaw:0, pitch:0, strength:1,
      get seen() { return seen; },
      reading(alpha, beta, gamma) {
        if (!gyro.on || alpha == null || beta == null || gamma == null) return;
        seen = true;
        const turned = screenAngle(), now = direction(alpha, beta, gamma, turned);
        // Turning the page itself must not swing the view: go on from where it was.
        if (page !== turned) { page = turned; base = null; Object.assign(kept, goal); }
        if (!base) { base = now; last = {yaw:0}; }
        last.yaw += wrap(now.yaw - base.yaw - last.yaw);
        goal.yaw = kept.yaw + last.yaw * gyro.strength;
        goal.pitch = Math.max(-LIMIT, Math.min(LIMIT, kept.pitch + (now.pitch - base.pitch) * gyro.strength));
      },
      // Little movements are smoothed, larger ones pass almost at once.
      step(dt) {
        if (!gyro.on) return;
        const off = Math.hypot(goal.yaw - gyro.yaw, goal.pitch - gyro.pitch), share = 1 - Math.exp(-dt * (22 + 900 * off));
        gyro.yaw += (goal.yaw - gyro.yaw) * share;
        gyro.pitch += (goal.pitch - gyro.pitch) * share;
      },
      // Where the phone is now becomes straight ahead.
      reset() {
        base = null;
        for (const angles of [goal, kept, gyro]) angles.yaw = angles.pitch = 0;
      },
      start() { gyro.reset(); seen = false; page = null; gyro.on = true; },
      stop() { gyro.on = false; gyro.reset(); }
    };
    return gyro;
  }

  root.createGyro = createGyro;
  if (typeof module === 'object') module.exports = {createGyro, direction};
})(typeof window === 'object' ? window : globalThis);
