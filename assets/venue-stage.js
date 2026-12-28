// The stage in the refined scene: deck, rigging, loudspeakers, lamps, light tubes, screen
// frame. Every piece is worn by the plain box of the old scene, which keeps its place, its
// scale and its being shown or hidden, so both scenes follow the same rules.
(() => {
  'use strict';
  const T = window.THREE, venue = window.__venue;
  if (!T || !venue) return;
  const {lit, join, box, worn} = venue;
  const ALLOY = [.34, .37, .44], DARK = [.055, .062, .082], PAINT = [.052, .066, .102], INSET = [.034, .044, .070];
  const UP = new T.Vector3(0, 1, 0);

  // ---- Shapes ------------------------------------------------------------------------
  function rod(from, to, radius, colour, sides = 6) {
    const a = new T.Vector3(...from), b = new T.Vector3(...to), way = b.clone().sub(a);
    const g = new T.CylinderGeometry(radius, radius, way.length(), sides, 1, sides < 7);
    g.applyMatrix4(new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(UP, way.normalize())));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    return {geometry:g, colour};
  }
  // A box whose edges are broken, so that they catch the light.
  function block(w, h, d, bevel, x, y, z, colour) {
    const a = w / 2 - bevel, b = h / 2 - bevel, shape = new T.Shape([[-a, -b], [a, -b], [a, b], [-a, b]].map(p => new T.Vector2(...p)));
    const g = new T.ExtrudeGeometry(shape, {depth:d - 2 * bevel, bevelEnabled:true, bevelThickness:bevel, bevelSize:bevel, bevelSegments:2, curveSegments:1});
    g.translate(x, y, z - d / 2 + bevel);
    return {geometry:g, colour};
  }
  const turned = (points, sides, colour) => ({geometry:new T.LatheGeometry(points.map(([r, y]) => new T.Vector2(r, y)), sides), colour});

  // Four tubes laced together, along x.
  function truss(length) {
    const parts = [], HALF = .118, bays = Math.round(length / .34), step = length / bays;
    for (const y of [-HALF, HALF]) for (const z of [-HALF, HALF]) {
      parts.push(rod([-length / 2, y, z], [length / 2, y, z], .024, ALLOY, 8));
      // Sleeves where two lengths are joined.
      for (let x = -length / 2 + .05; x <= length / 2; x += (length - .1) / Math.max(1, Math.round(length / 2.6))) parts.push(rod([x - .055, y, z], [x + .055, y, z], .034, [.24, .26, .31], 8));
    }
    for (let i = 0, side = HALF; i < bays; i++, side = -side) {
      const x = -length / 2 + i * step;
      for (const at of [-HALF, HALF]) parts.push(rod([x, at, side], [x + step, at, -side], .011, ALLOY), rod([x, side, at], [x + step, -side, at], .011, ALLOY));
    }
    return parts;
  }

  // ---- Surfaces ----------------------------------------------------------------------
  // Two by two sheets of painted ply, screwed down, scuffed by shoes and flight cases.
  const plyMap = () => worn(1024, '#8b8f98', (g, random) => {
    for (let i = 0; i < 2600; i++) {
      const tone = 95 + random() * 95 | 0;
      g.fillStyle = `rgba(${tone},${tone},${tone + 8},.10)`;
      g.fillRect(random() * 1024, random() * 1024, 2 + random() * 60, 1 + random() * 2);
    }
    for (let i = 0; i < 70; i++) {
      g.strokeStyle = `rgba(${random() < .55 ? '30,32,38' : '214,218,228'},${.08 + random() * .16})`;
      g.lineWidth = .8 + random() * 2.4;
      const x = random() * 1024, y = random() * 1024, a = random() * 6.3, l = 14 + random() * 90;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * .6, y + Math.sin(a) * l * .4, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    for (const x of [0, 512]) for (const y of [0, 512]) {
      g.strokeStyle = 'rgba(14,15,20,.95)'; g.lineWidth = 5; g.strokeRect(x, y, 512, 512);
      g.strokeStyle = 'rgba(200,206,220,.16)'; g.lineWidth = 1.5; g.strokeRect(x + 5, y + 5, 502, 502);
      g.fillStyle = 'rgba(18,20,26,.9)';
      for (const u of [26, 256, 486]) for (const v of [26, 486]) { g.beginPath(); g.arc(x + u, y + v, 4.5, 0, 7); g.fill(); }
    }
  });
  // A punched steel grille with the drivers just showing through.
  function grille(w, h, drivers, horn) {
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d'), unit = 512 / w;
    canvas.width = 512;
    canvas.height = Math.round(h * unit);
    g.fillStyle = '#17191f';
    g.fillRect(0, 0, 512, canvas.height);
    for (const [x, y, radius] of drivers) {
      const X = (x + .5) * 512, Y = y * canvas.height, R = radius * unit, cone = g.createRadialGradient(X, Y, 0, X, Y, R);
      for (const [at, tone] of [[0, '#4b505c'], [.26, '#3a3f4a'], [.3, '#15171c'], [.8, '#343843'], [.86, '#5b616e'], [.94, '#23262e'], [1, '#454a55']]) cone.addColorStop(at, tone);
      g.fillStyle = cone;
      g.beginPath(); g.arc(X, Y, R, 0, 7); g.fill();
    }
    if (horn) {
      const [y, wide, high] = horn, X = 256, Y = y * canvas.height, W = wide * unit / 2, H = high * unit / 2, throat = g.createRadialGradient(X, Y, 0, X, Y, W);
      throat.addColorStop(0, '#050608'); throat.addColorStop(.35, '#20232b'); throat.addColorStop(1, '#565c69');
      g.fillStyle = throat;
      g.fillRect(X - W, Y - H, W * 2, H * 2);
    }
    // The holes: rows set off by half a step.
    const cell = document.createElement('canvas'), c = cell.getContext('2d');
    cell.width = 8; cell.height = 14;
    c.fillStyle = 'rgba(104,111,128,.6)';
    c.fillRect(0, 0, 8, 14);
    c.globalCompositeOperation = 'destination-out';
    for (const [x, y] of [[4, 3.5], [0, 10.5], [8, 10.5]]) { c.beginPath(); c.arc(x, y, 2.9, 0, 7); c.fill(); }
    g.fillStyle = g.createPattern(cell, 'repeat');
    g.fillRect(0, 0, 512, canvas.height);
    const map = new T.CanvasTexture(canvas);
    map.anisotropy = 8;
    return map;
  }

  venue.dress = ({deck, top, strip, wall, frame, rear, posts, cabinets, tubes, lamps, screen, filmed, colours}) => {
    const swaps = [], extras = [], builds = [], glows = [];
    const steel = lit(new T.MeshPhongMaterial({color:0xffffff, vertexColors:true, specular:0x39414f, shininess:34}), .55, .5);
    const paint = lit(new T.MeshPhongMaterial({color:0xffffff, vertexColors:true, specular:0x10141c, shininess:16}), .6, .35);
    const wear = (mesh, geometry, material) => { const s = {mesh, old:[mesh.geometry, mesh.material], fine:[geometry, material || mesh.material]}; swaps.push(s); return s; };
    const add = (mesh, geometry, material) => { const m = new T.Mesh(geometry, material); mesh.add(m); extras.push([m, material]); return m; };
    // The two stages have decks of different depth. Built to size, then undone by the scale.
    const fitted = (mesh, make) => builds.push(() => {
      const s = mesh.scale, g = make(s);
      return g.scale(1 / s.x, 1 / s.y, 1 / s.z);
    });

    // ---- Deck: framed panels, some with louvres, under an alloy edge -----------------
    const WIDTH = 12.4, body = wear(deck, deck.geometry, paint), boards = new T.MeshPhongMaterial({color:0x2b3a57, map:plyMap(), specular:0x0c1018, shininess:20});
    const floor = wear(top, top.geometry, lit(boards, .4, .15)), marks = add(top, new T.BufferGeometry(), paint);
    fitted(deck, scale => {
      const h = scale.y, d = 6 * scale.z, parts = [box(WIDTH - .06, h - .02, d - .06, 0, 0, 0, [.018, .022, .034])];
      const face = (length, place) => {
        const count = Math.max(1, Math.round(length / 1.24)), step = length / count;
        for (let i = 0; i < count; i++) {
          const x = -length / 2 + (i + .5) * step, w = step - .014, high = h - .17, y = -.045;
          place(box(w, high, .02, x, y, -.02, INSET));
          for (const s of [-1, 1]) place(box(.055, high, .035, x + s * (w / 2 - .0275), y, -.0125, PAINT), box(w, .055, .035, x, y + s * (high / 2 - .0275), -.0125, PAINT));
          if (i % 3 === 1) for (let k = 0; k < 7; k++) place(box(w - .2, .035, .012, x, y + (k - 3) * (high - .26) / 7, -.004, [.062, .078, .118], [.65, 0, 0]));
          else for (const s of [-1, 1]) place(box(.03, .03, .012, x + s * (w / 2 - .13), y, -.006, ALLOY));
        }
        place(box(length, .05, .03, 0, -h / 2 + .03, -.005, [.022, .026, .036]));
        place(box(length, .022, .045, 0, h / 2 - .115, .002, ALLOY));
      };
      const at = (turn, x, z) => (...list) => { for (const p of list) { p.geometry.rotateY(turn); p.geometry.translate(x, 0, z); parts.push(p); } };
      face(WIDTH, at(0, 0, d / 2));
      for (const s of [-1, 1]) face(d, at(s * Math.PI / 2, s * WIDTH / 2, 0));
      return join(parts);
    });
    fitted(top, scale => {
      const g = new T.BoxGeometry(WIDTH, .04, 6 * scale.z, 10, 1, 5), p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 2.48, (p.getZ(i) - 3 * scale.z) / 2.48);
      return g;
    });
    // Tape on the boards, where performers are to stand. The rim of the deck is alloy.
    fitted(top, scale => {
      const front = 3 * scale.z, parts = [box(WIDTH + .03, .05, .035, 0, -.002, front + .003, ALLOY)];
      for (const s of [-1, 1]) parts.push(box(.035, .05, 6 * scale.z, s * (WIDTH / 2 + .003), -.002, 0, ALLOY));
      for (const [x, colour, size] of [[0, [.62, .64, .70], .2], [-1.7, [.50, .22, .34], .15], [1.7, [.50, .22, .34], .15], [-3.4, [.20, .38, .50], .15], [3.4, [.20, .38, .50], .15]]) {
        parts.push(box(size, .003, .028, x, .0215, front - .42, colour), box(.028, .003, size, x, .0225, front - .42, colour));
      }
      return join(parts);
    });
    // The line of light along the edge lies in a channel, behind a round diffuser.
    wear(strip, new T.CylinderGeometry(.022, .022, WIDTH - .1, 10).rotateZ(Math.PI / 2).translate(0, .012, .02));
    add(strip, join([box(WIDTH, .014, .055, 0, .043, .012, ALLOY), box(WIDTH, .014, .055, 0, -.019, .012, ALLOY)]), steel);
    glows.push(add(strip, new T.PlaneGeometry(WIDTH + .3, .5).translate(0, .012, .045), venue.glow(strip.material, .30, 'y')));

    // ---- Back wall: dark panels in a steel grid ----------------------------------------
    const back = [box(22, 9, .3, 0, 0, 0, [.018, .024, .040])];
    for (let i = 0; i < 18; i++) for (let k = 0; k < 6; k++) back.push(box(1.2, 1.46, .02, -10.4 + i * 1.224, -3.72 + k * 1.488, .15, (i + k) % 2 ? [.026, .034, .056] : [.022, .029, .048]));
    for (let i = 0; i < 10; i++) back.push(box(.05, 9, .05, -11.02 + i * 2.448, 0, .165, [.050, .058, .080]));
    wear(wall, join(back), paint);
    // Behind a video the wall stays dark and still: no stage light falls on it.
    const still = new T.MeshBasicMaterial({color:0x3e3e3e, vertexColors:true});

    // ---- Rigging ------------------------------------------------------------------------
    // It hangs a little higher than the old beam, which leaves room for whole lamps.
    const LIFT = .33, hanger = x => rod([x, LIFT + .12, 0], [x, 3.7, 0], .012, [.16, .17, .21]);
    const beam = join(truss(13.2));
    beam.translate(0, LIFT, 0);
    wear(frame, beam, steel);
    wear(rear, join([...truss(13.5).map(p => (p.geometry.translate(0, LIFT, 0), p)), ...[-4.4, 0, 4.4].map(hanger)]), steel);
    for (const post of posts) {
      const high = 5.3 + LIFT - .16, parts = truss(high);
      for (const p of parts) { p.geometry.rotateZ(Math.PI / 2); p.geometry.translate(0, high / 2 - 2.65, 0); }
      parts.push(block(.31, .31, .31, .02, 0, 2.65 + LIFT, 0, [.22, .24, .29]), box(.62, .025, .62, 0, -2.637, 0, [.14, .15, .19]));
      for (const x of [-.24, .24]) for (const z of [-.24, .24]) parts.push(rod([x, -2.63, z], [x, -2.59, z], .022, ALLOY, 7));
      wear(post, join(parts), steel);
    }

    // ---- Loudspeakers, beside the posts instead of around them -------------------------
    const faces = {
      true:lit(new T.MeshPhongMaterial({color:0xffffff, map:grille(.98, 1.7, [[0, .24, .21], [0, .78, .21]], [.51, .62, .26]), specular:0x20242e, shininess:20}), .6, .3),
      false:lit(new T.MeshPhongMaterial({color:0xffffff, map:grille(1, .74, [[-.24, .5, .22], [.24, .5, .22]]), specular:0x20242e, shininess:20}), .6, .3)
    };
    const fronts = [];
    for (const m of cabinets) {
      const high = m.position.y > 1, side = Math.sign(m.position.x), w = 1.1, h = high ? 1.84 : .96, y = high ? -.02 : .03;
      const parts = [block(w, h, .9, .025, 0, y, -.04, DARK)], front = .41;
      // A steel surround, corner pieces, feet and a grip in each side.
      for (const s of [-1, 1]) {
        parts.push(box(.035, h - .06, .05, s * (w / 2 - .03), y, front, [.095, .105, .135]), box(w - .06, .035, .05, 0, y + s * (h / 2 - .035), front, [.095, .105, .135]));
        parts.push(box(.02, .13, .30, s * (w / 2), y + h * .12, -.06, [.02, .022, .03]), rod([s * (w / 2 + .012), y + h * .12, -.19], [s * (w / 2 + .012), y + h * .12, .07], .014, [.20, .22, .27], 7));
        for (const e of [-1, 1]) for (const z of [-.46, .38]) parts.push(block(.085, .085, .085, .02, s * (w / 2 - .035), y + e * (h / 2 - .035), z, [.17, .185, .225]));
      }
      if (high) parts.push(box(.8, .03, .5, 0, h / 2 + .005, -.05, [.10, .11, .14]), box(.09, .022, .012, 0, -h / 2 + .055, front + .03, [.55, .58, .66]));
      const out = g => g.rotateY(-side * .1).translate(side * .78, 0, 0);
      wear(m, out(join(parts)), paint);
      fronts.push([add(m, out(new T.PlaneGeometry(w - .12, h - .13).translate(0, y, front + .012)), faces[high]), faces[high]]);
    }

    // ---- Light tubes: a round tube in a channel on a foot, with some glow about it -----
    const holder = [], channels = [];
    for (const s of [-1, 1]) holder.push(box(.012, 4.1, .05, s * .05, .03, -.028, ALLOY), block(.12, .07, .12, .012, 0, s * 2.05 + .02, 0, [.12, .13, .165]));
    holder.push(box(.1, 4.1, .012, 0, .03, -.052, [.2, .22, .27]), box(.34, .022, .34, 0, -2.085, 0, [.11, .12, .15]));
    for (const y of [-1.1, 0, 1.1]) holder.push(box(.118, .035, .105, 0, y, -.002, [.12, .13, .165]));
    const channel = join(holder), light = new T.CylinderGeometry(.036, .036, 4.06, 12, 1).translate(0, .02, .006), halo = new T.PlaneGeometry(.62, 4.5).translate(0, .02, .02);
    for (const {g, m} of tubes) {
      wear(g, light);
      channels.push(add(g, channel, steel));
      glows.push(add(g, halo, venue.glow(m, .34, 'x')));
    }

    // ---- Lamps: the head swings in a ring, the ring in two arms under a hanging case ----
    const head = join([
      turned([[0, .17], [.055, .17], [.086, .145], [.098, .10], [.098, .03], [.122, -.02], [.128, -.12], [.128, -.205], [.108, -.205], [.104, -.185]].reverse(), 20, DARK),
      ...[.055, .085, .115].map(y => turned([[.099, y - .008], [.112, y - .008], [.112, y + .008], [.099, y + .008]], 20, [.10, .11, .14])),
      turned([[.128, -.215], [.137, -.21], [.137, -.18], [.128, -.175]], 20, ALLOY),
      ...[-1, 1].map(s => rod([0, 0, s * .1], [0, 0, s * .19], .02, ALLOY, 8))
    ]);
    const ring = join([{geometry:new T.TorusGeometry(.186, .014, 8, 28).rotateX(Math.PI / 2), colour:[.16, .175, .215]}, ...[-1, 1].map(s => rod([s * .18, 0, 0], [s * .235, 0, 0], .024, ALLOY, 8))]);
    const mount = [block(.52, .13, .27, .018, 0, .30, 0, DARK), box(.16, .05, .006, 0, .30, .137, [.10, .26, .34]), box(.03, .03, .01, .16, .30, .136, ALLOY)];
    for (const s of [-1, 1]) mount.push(block(.032, .31, .10, .008, s * .238, .10, 0, [.085, .095, .125]), rod([s * .15, .36, 0], [s * .15, .43, 0], .03, ALLOY, 8));
    const hung = join(mount), pole = join([rod([0, .36, 0], [0, 4, 0], .02, [.13, .14, .18], 8)]), lens = new T.CircleGeometry(.106, 24).rotateX(Math.PI / 2).translate(0, -.192, 0), core = new T.SphereGeometry(.03, 6, 4);
    const heads = lamps.map(({g, lamp, flare, rear:behind}) => {
      wear(lamp, core);
      add(lamp, hung, steel);
      add(g, head, steel);
      add(g, lens, new T.MeshBasicMaterial({map:venue.lens(), fog:false})).material.color = lamp.material.color;
      return {g, flare, on:behind ? rear : frame, ring:add(lamp, ring, steel), pole:add(lamp, pole, steel)};
    });

    // ---- Around the screen ---------------------------------------------------------------
    // The frame begins where the picture ends. The video shows through a hole of that size.
    const surround = (w, h) => {
      const parts = [], EDGE = .042;
      for (const s of [-1, 1]) {
        parts.push(box(w + EDGE * 2, EDGE, .14, 0, s * (h + EDGE) / 2, -.05, DARK), box(EDGE, h, .14, s * (w + EDGE) / 2, 0, -.05, DARK));
        parts.push(box(w + EDGE * 2, .008, .01, 0, s * (h / 2 + EDGE - .004), .024, ALLOY), box(.008, h + EDGE * 2, .01, s * (w / 2 + EDGE - .004), 0, .024, ALLOY));
        for (const e of [-1, 1]) parts.push(box(.18, EDGE * .6, .012, s * (w / 2 - .05), e * (h / 2 + EDGE * .5), .026, [.18, .2, .245]), box(EDGE * .6, .18, .012, s * (w / 2 + EDGE * .5), e * (h / 2 - .05), .026, [.18, .2, .245]));
        parts.push(rod([s * w * .32, h / 2 + EDGE, -.05], [s * w * .32, h / 2 + 4, -.05], .014, [.15, .16, .2]));
        parts.push(block(.2, .1, .1, .012, s * w * .32, h / 2 + EDGE + .04, -.05, [.14, .15, .19]));
      }
      return join(parts);
    };
    const plain = screen.geometry.parameters, wide = filmed.parameters;
    // Around a video only the video itself lights it, the flashing lamps do not.
    const calm = lit(new T.MeshBasicMaterial({color:0x8c8c8c, vertexColors:true}), .5, .6);
    const sign = add(screen, surround(plain.width, plain.height), paint), film = add(screen, surround(wide.width, wide.height), calm);

    // What the same things wear beside a video: lit in the colours of the lamps, evenly.
    const hues = colours.map(({color, position}) => ({from:color, colour:color.clone(), at:position}));
    const evenSteel = venue.steady(new T.MeshBasicMaterial({color:0xffffff, vertexColors:true}), hues, [.224, .255, .31], 34, .55, .5);
    const evenPaint = venue.steady(new T.MeshBasicMaterial({color:0xffffff, vertexColors:true}), hues, [.063, .078, .11], 16, .6, .35);
    const evenFace = new Map(Object.values(faces).map(face => [face, venue.steady(new T.MeshBasicMaterial({color:0xffffff, map:face.map}), hues, [.125, .141, .18], 20, .6, .3)]));
    const rigging = [frame, rear, ...posts];
    let on = true, full = true;
    // The light setting wears the plain stand-ins, see venue.js.
    const look = material => full ? material : venue.plain(material);
    const paintAll = () => {
      for (const {mesh, old, fine} of swaps) { mesh.geometry = on ? fine[0] : old[0]; mesh.material = on ? look(fine[1]) : old[1]; }
      for (const [m, material] of extras) { m.material = look(material); m.visible = on; }
      for (const m of glows) m.visible = on && full;
    };
    const fresh = [body, floor, null];
    return {
      // The deck has changed its size.
      layout() {
        builds.forEach((make, i) => {
          const g = make(), old = fresh[i] ? fresh[i].fine[0] : marks.geometry;
          if (fresh[i]) { fresh[i].fine[0] = g; if (on) fresh[i].mesh.geometry = g; if (old !== fresh[i].old[0]) old.dispose(); }
          else { marks.geometry = g; old.dispose(); }
        });
      },
      show(value) {
        on = value;
        paintAll();
        if (!on) for (const {flare} of heads) flare?.position.set(0, 0, 0);
      },
      detail(value) { full = value; paintAll(); },
      update() {
        if (!on) return;
        const video = screen.geometry === filmed;
        sign.visible = !video;
        film.visible = video;
        wall.material = video ? still : look(paint);
        for (const m of [...channels, ...rigging]) m.material = video ? evenSteel : look(steel);
        for (const m of cabinets) m.material = video ? evenPaint : look(paint);
        for (const [m, face] of fronts) m.material = video ? evenFace.get(face) : look(face);
        for (const {from, colour} of hues) colour.lerp(from, .03);
        for (const h of heads) {
          h.ring.rotation.x = h.g.rotation.x;
          if (h.flare) {
            h.flare.userData.aim.set(0, -1, 0).applyEuler(h.g.rotation);
            h.flare.position.copy(h.flare.userData.aim).multiplyScalar(.23);
          }
          // Where the rigging has made way for a video, the lamps hang from the roof.
          h.pole.visible = !h.on.visible;
        }
      }
    };
  };
})();
