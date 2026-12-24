(() => {
  'use strict';
  // Soft glow pictures, worked out as numbers. Safari on phones and Macs adds
  // noise to anything read back from a 2D canvas, uploads to WebGL included,
  // and additive blending turned that into grain around UOs and the peacock.
  const T = window.THREE;

  /** Colour along [position, r, g, b, alpha] stops. Straight runs between them,
      as a canvas draws, leave a visible ring at every stop, so the slope carries
      on through each one and never overshoots. */
  function curve(stops) {
    const n = stops.length, slopes = stops.map(() => [0, 0, 0, 0]);
    const rise = (i, k) => (stops[i + 1][k + 1] - stops[i][k + 1]) / (stops[i + 1][0] - stops[i][0]);
    for (let i = 1; i < n - 1; i++) for (let k = 0; k < 4; k++) {
      const a = rise(i - 1, k), b = rise(i, k);
      if (a * b > 0) slopes[i][k] = 2 * a * b / (a + b);
    }
    return (t, out) => {
      t = Math.min(stops[n - 1][0], Math.max(stops[0][0], t));
      let i = 0;
      while (i < n - 2 && t > stops[i + 1][0]) i++;
      const a = stops[i], b = stops[i + 1], width = b[0] - a[0], f = (t - a[0]) / width;
      const s = f * f * (3 - 2 * f), u = f * (1 - f) * (1 - f) * width, v = f * f * (f - 1) * width;
      for (let k = 0; k < 4; k++) out[k] = a[k + 1] + (b[k + 1] - a[k + 1]) * s + slopes[i][k] * u + slopes[i + 1][k] * v;
      return out;
    };
  }

  /** paint(x, y, out) gives r, g, b (0-255) and alpha (0-1), with y pointing down. */
  function texture(width, height, paint) {
    const data = new Uint8Array(width * height * 4), out = [0, 0, 0, 0];
    for (let y = 0, i = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i += 4) {
        paint(x + .5, height - y - .5, out); // Rows go up in WebGL.
        for (let k = 0; k < 3; k++) data[i + k] = Math.round(out[k]);
        data[i + 3] = Math.round(out[3] * 255);
      }
    }
    const map = new T.DataTexture(data, width, height, T.RGBAFormat);
    map.minFilter = map.magFilter = T.LinearFilter;
    map.needsUpdate = true;
    return map;
  }

  /** Round glow that fills the picture; a flat one is squeezed by `squash`. */
  function radial(width, height, stops, squash = 1) {
    const colour = curve(stops);
    return texture(width, height, (x, y, out) =>
      colour(Math.hypot(x - width / 2, (y - height / 2) / squash) / (width / 2), out));
  }

  function vertical(width, height, stops) {
    const colour = curve(stops);
    return texture(width, height, (x, y, out) => colour(y / height, out));
  }

  const white = (...stops) => stops.map(([at, alpha]) => [at, 255, 255, 255, alpha]);

  /** The peacock's twelve lit feathers over a half disc. */
  function fan() {
    const cx = 128, cy = 146, colour = [0, 0, 0, 0];
    const disc = curve(white([0, 1], [.38, .92], [.68, .52], [.88, .18], [1, 0]));
    const feather = curve(white([0, .95], [.55, 1], [.86, .72], [1, 0]));
    const turns = Array.from({length: 12}, (_, k) => (k - 5.5) * Math.PI / 12).map(a => [Math.cos(a), Math.sin(a)]);
    const edge = (14 - 126 * Math.sin(Math.PI * 1.02)) / (126 * Math.cos(Math.PI * .02));
    const alphaAt = (x, y) => {
      let clear = 1;
      const far = Math.hypot(x, y);
      if (far < 126 && y < 14 - edge * Math.abs(x)) clear = 1 - disc((far - 6) / 120, colour)[3];
      for (const [cos, sin] of turns) {
        const across = (x * cos + y * sin) / 15.5, along = y * cos - x * sin;
        if (across * across + ((along + 68) / 56) ** 2 < 1) clear *= 1 - feather((-14 - along) / 108, colour)[3];
      }
      return 1 - clear;
    };
    return texture(256, 256, (x, y, out) => {
      let alpha = 0;
      for (const dx of [-.25, .25]) for (const dy of [-.25, .25]) alpha += alphaAt(x + dx - cx, y + dy - cy) / 4;
      out[0] = out[1] = out[2] = 255;
      out[3] = alpha;
    });
  }

  /** Light a stick throws on the floor it lies on: tight along the tube, wide around it.
      The picture covers 1.1 by 1.3 metres, with the tube upright in the middle. */
  function pool() {
    const half = .105, reach = .54;
    return texture(110, 130, (x, y, out) => {
      const across = (x - 55) / 100, along = Math.max(0, Math.abs(y - 65) / 100 - half);
      const far = Math.hypot(across, along), edge = Math.max(0, 1 - (far / reach) ** 2) ** 2;
      const near = Math.exp(-((far / .05) ** 2)), wide = Math.exp(-((far / .2) ** 1.4));
      out[0] = 255;
      out[1] = 84 + 106 * near;
      out[2] = 10 + 72 * near;
      out[3] = Math.min(1, .5 * near + .6 * wide) * edge;
    });
  }

  window.__glowTextures = {radial, vertical, white, fan, pool};
})();
