// The members of a stage show: models, dance, swinging clothes and hair, and faces.
// scripts/export-mltd-show.py makes the files. stage-show.js decides when they appear.
(() => {
  'use strict';
  const T = window.THREE;
  const MOUTHS = 14; // The first shapes of a face move the mouth, the others eyes and brows.
  const STEP = 1 / 60;

  // ---- Small sums on plain numbers, as [x, y, z, w] and [x, y, z] ------------
  const mul = (a, b, o) => {
    const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
    o[0] = aw * bx + ax * bw + ay * bz - az * by;
    o[1] = aw * by - ax * bz + ay * bw + az * bx;
    o[2] = aw * bz + ax * by - ay * bx + az * bw;
    o[3] = aw * bw - ax * bx - ay * by - az * bz;
    return o;
  };
  const inv = q => [-q[0], -q[1], -q[2], q[3]];
  const rot = (q, v, o) => {
    const [x, y, z, w] = q, [a, b, c] = v;
    const s = 2 * (y * c - z * b), t = 2 * (z * a - x * c), u = 2 * (x * b - y * a);
    o[0] = a + w * s + y * u - z * t;
    o[1] = b + w * t + z * s - x * u;
    o[2] = c + w * u + x * t - y * s;
    return o;
  };
  const norm = v => { const l = Math.hypot(...v) || 1; for (let i = 0; i < v.length; i++) v[i] /= l; return v; };
  const about = (axis, angle) => { const q = [0, 0, 0, Math.cos(angle / 2)]; q[axis] = Math.sin(angle / 2); return q; };
  const angleAbout = (q, axis) => { const a = 2 * Math.atan2(q[axis], q[3]); return a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a; };
  const part = (q, amount) => { // That share of a turn.
    const w = Math.min(1, Math.abs(q[3])), half = Math.acos(w), side = q[3] < 0 ? -1 : 1;
    if (half < 1e-4) return [0, 0, 0, 1];
    const k = side * Math.sin(half * amount) / Math.sin(half);
    return [q[0] * k, q[1] * k, q[2] * k, Math.cos(half * amount)];
  };
  const between = (a, b) => { // The shortest turn from one direction to another.
    const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    if (d < -.9999) return Math.abs(a[0]) < .9 ? norm([0, -a[2], a[1], 0]) : norm([a[2], 0, -a[0], 0]);
    return norm([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], 1 + d]);
  };

  // ---- Look: painted colours in two flat tones, as the audience avatars -------
  const VERTEX = `
    #include <common>
    #include <skinning_pars_vertex>
    varying vec2 at;varying vec3 side,seen;varying float high;
    #ifdef LINE
      uniform float width;
    #endif
    void main(){
      at=uv;
      #include <beginnormal_vertex>
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      side=normalize(normalMatrix*objectNormal);
      #include <begin_vertex>
      #include <skinning_vertex>
      high=transformed.y;
      vec4 p=modelViewMatrix*vec4(transformed,1.);
      seen=p.xyz;
      gl_Position=projectionMatrix*p;
      #ifdef LINE
        vec2 out2=side.xy*vec2(projectionMatrix[0][0]/projectionMatrix[1][1],1.)/max(length(side.xy),.3);
        gl_Position.xy+=out2*width*min(gl_Position.w,4.);
        gl_Position.z+=.0006*gl_Position.w;
      #endif
    }`;
  const FRAGMENT = `
    varying vec2 at;varying vec3 side,seen;varying float high;
    uniform sampler2D map;uniform vec3 shadeColour,light,glowA,glowB,back,front;uniform float deck;
    void main(){
      // The view from the stage is in their midst. An arm right before the lens is left out.
      if(dot(seen,seen)<.3)discard;
      vec4 paint=texture2D(map,at);
      #ifdef CUT
        if(paint.a<.5)discard;
      #endif
      vec3 n=normalize(side);
      #ifdef DOUBLE
        if(!gl_FrontFacing)n=-n;
      #endif
      #ifdef FACE
        // One plane that turns with the head: a drawn nose has no shade line of its own.
        vec3 plain=normalize(mix(n,normalize(mat3(viewMatrix)*front),.86));
        float facing=dot(plain,vec3(.268,.358,.894));
      #else
        float facing=dot(n,vec3(.268,.358,.894));
      #endif
      vec3 base=paint.rgb;
      #ifndef EYE
        base*=mix(shadeColour,vec3(1.),smoothstep(EDGE,EDGE+SOFT,facing));
      #endif
      // Brightest from the chest up, as under a real rig; the feet are nearer the dark floor.
      vec3 colour=base*light*(.72+.28*smoothstep(0.,1.15,high-deck));
      // The hue of the lamps lies over everything they reach.
      vec3 both=glowA+glowB;float most=max(max(both.r,both.g),max(both.b,.001));
      colour*=mix(vec3(1.),.55+.45*both/most,min(1.,most)*(.3+.12*n.y));
      // The lamps and the screen are behind the members, one lamp colour on each side.
      float edge=1.-abs(dot(n,normalize(seen)));
      edge*=edge;
      #ifdef FACE
        edge*=.4; // No bright line along the nose either.
        n=plain;
      #endif
      vec3 lamps=glowA*max(0.,-n.x+.25)+glowB*max(0.,n.x+.25);
      colour+=(lamps*.62+back*.5)*edge*(.25+.75*base);
      #ifdef LINE
        colour=paint.rgb*vec3(.5,.41,.39)*light;
      #endif
      gl_FragColor=vec4(min(colour,vec3(1.)),1.);
    }`;

  // ---- On the floor: a mirrored figure from the same moving mesh.
  // A point of the mirrored figure is drawn where the eye sees it in the floor, so the
  // usual depth test hides it behind anything that stands there.
  const FLOOR = `
    #include <common>
    #include <skinning_pars_vertex>
    varying vec2 at;varying vec3 spot;varying float high;
    uniform float deck;uniform vec3 eye;
    void main(){
      at=uv;
      #include <skinbase_vertex>
      #include <begin_vertex>
      #include <skinning_vertex>
      high=max(0.,transformed.y-deck);
      vec3 under=vec3(transformed.x,deck-high,transformed.z),way=under-eye;
      float drop=eye.y-deck;
      spot=eye+way*(drop/(drop+high));
      // A little towards the eye, nearer parts more: they hide the ones behind them.
      vec3 lifted=spot-normalize(way)*(.008+.02*clamp(1.-length(way)/16.,0.,1.));
      gl_Position=drop<.08?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(lifted,1.);
    }`;
  const ON_DECK = 'if(spot.z>-1.52||spot.z<-7.4||abs(spot.x)>6.1)discard;';
  const IMAGE = `
    varying vec2 at;varying vec3 spot;varying float high;
    uniform sampler2D map;uniform vec3 light,glowA,glowB;uniform float strength;
    void main(){
      ${ON_DECK}
      vec4 paint=texture2D(map,at);
      #ifdef CUT
        if(paint.a<.5)discard;
      #endif
      // Boards, not glass: the picture is clear at the feet and gone at the shoulders.
      gl_FragColor=vec4(paint.rgb*(light*.8+(glowA+glowB)*.12)*strength*exp(-high*1.9),1.);
    }`;

  class Dancer {
    constructor(about, buffer, picture, dance, root) {
      this.about = about;
      this.dance = dance;
      const bones = about.bones, n = bones.length, names = new Map(bones.map((bone, i) => [bone[0], i]));
      this.names = names;
      this.parent = bones.map(bone => bone[1]);
      this.offset = bones.map(bone => bone[2]);
      this.rest = bones.map(bone => bone[3]);
      this.local = this.rest.map(q => q.slice());
      this.shift = this.offset.map(p => p.slice());
      this.turn = this.rest.map(() => [0, 0, 0, 1]);
      this.place = this.rest.map(() => [0, 0, 0]);
      this.joints = bones.map(() => ({matrixWorld: new T.Matrix4()}));
      this.order = bones.map((_, i) => i).filter(i => i < n); // Parents always come first.
      this.scale = about.scale;
      // Bones that follow others. Their names say how.
      this.follow = [];
      for (const [name, i] of names) {
        const [, , ...rules] = name.match(/^(.+?)__(.+)$/) || [, , ''];
        const text = rules.join('');
        let m;
        if ((m = text.match(/^rot_(\w+?)__([xyz])(\d+)$/))) this.follow.push({i, kind:'turn', from:names.get(m[1]), axis:'xyz'.indexOf(m[2]), amount:m[3] / 100});
        else if ((m = text.match(/^slerp_(\w+?)__i(\d+)/))) this.follow.push({i, kind:'part', from:names.get(m[1]), amount:m[2] / 100});
        else if ((m = text.match(/^twist_x(\d+)$/))) this.follow.push({i, kind:'untwist', from:this.parent[i], amount:m[1] / 100 - 1});
        else if ((m = text.match(/^const_\w+?__rot_(\w+?)__x0$/))) this.follow.push({i, kind:'carry', from:names.get(m[1])});
        else if (/^tite_(front|back)_rot/.test(text) && !/wait/.test(text)) this.follow.push({i, kind:'panel', front:/front/.test(text)});
      }
      this.follow = this.follow.filter(f => f.kind === 'panel' || f.from != null);
      this.thighs = [names.get('MOMO_L'), names.get('MOMO_R')];
      this.ankles = [names.get('TSUMASAKI_L'), names.get('TSUMASAKI_R')];
      this.rests = [];
      this.solve();
      for (let i = 0; i < n; i++) this.rests.push({q:this.turn[i].slice(), p:this.place[i].slice()});
      this.write(1);
      this.skeleton = new T.Skeleton(this.joints, this.joints.map(j => j.matrixWorld.clone().invert()));

      // Springs, from the root of each strand to its tip.
      const children = bones.map(() => []);
      this.parent.forEach((p, i) => { if (p >= 0) children[p].push(i); });
      this.shapes = new Map(about.shapes.filter(s => (s.kind === 'Sphere' || s.kind === 'Capsule') && names.has(s.bone)).map(s => [s.key, {...s, i:names.get(s.bone)}]));
      this.springs = about.springs.filter(s => names.has(s.bone) && children[names.get(s.bone)].length).map(s => {
        const i = names.get(s.bone), tail = this.offset[children[i][0]], length = Math.hypot(...tail);
        return {...s, i, length, toward:norm(tail.slice()), limit:Math.cos(Math.min(175, s.limit) * Math.PI / 180), angle:s.limit * Math.PI / 180,
                hits:s.hits.map(key => this.shapes.get(key)).filter(Boolean), now:null, before:[0, 0, 0]};
      }).filter(s => s.length > 1e-4).sort((a, b) => a.i - b.i);
      this.loose = new Set();
      const mark = i => { this.loose.add(i); children[i].forEach(mark); };
      this.springs.forEach(s => mark(s.i));
      this.looseOrder = [...this.loose].sort((a, b) => a - b);
      this.sprung = new Map(this.springs.map(s => [s.i, s]));

      // Meshes. Everything is placed in world space by the bones alone.
      this.uniforms = {light:{value:new T.Vector3(1, 1, 1)}, glowA:{value:new T.Vector3()}, glowB:{value:new T.Vector3()}, back:{value:new T.Vector3()}, front:{value:new T.Vector3(0, 0, 1)}, width:{value:.0015},
        deck:{value:1}, eye:{value:new T.Vector3(0, 9, 0)}, strength:{value:.3}};
      this.floor = [];
      this.meshes = [];
      this.disposables = [this.skeleton];
      const read = ([start, size], Type) => new Type(buffer, start, size);
      for (const mesh of about.meshes) {
        const g = new T.BufferGeometry(), set = (name, view, size) => g.setAttribute(name, new T.BufferAttribute(view, size));
        set('position', mesh.face ? read(mesh.position, Float32Array).slice() : read(mesh.position, Float32Array), 3);
        set('normal', read(mesh.normal, Float32Array), 3);
        set('uv', read(mesh.uv, Float32Array), 2);
        set('skinIndex', read(mesh.joints, Uint16Array), 4);
        set('skinWeight', read(mesh.weights, Float32Array), 4);
        const index = new Uint16Array(mesh.parts.reduce((sum, p) => sum + p.index[1], 0));
        let start = 0;
        mesh.parts.forEach((p, i) => { index.set(read(p.index, Uint16Array), start); g.addGroup(start, p.index[1], i); start += p.index[1]; });
        g.setIndex(new T.BufferAttribute(index, 1));
        const material = (p, line) => {
          if (line && !p.line) return new T.MeshBasicMaterial({visible:false});
          const defines = {EDGE:p.kind === 'cloth' ? '.36' : p.kind === 'hair' ? '.27' : p.kind === 'face' ? '.08' : '.26', SOFT:p.kind === 'face' ? '.4' : '.075'};
          if (p.kind === 'face') defines.FACE = 1;
          if (p.cut) defines.CUT = 1;
          if (p.double) defines.DOUBLE = 1;
          if (p.kind === 'eye') defines.EYE = 1;
          if (line) defines.LINE = 1;
          return new T.ShaderMaterial({vertexShader:VERTEX, fragmentShader:FRAGMENT, defines, skinning:true, side:line ? T.BackSide : p.double ? T.DoubleSide : T.FrontSide,
            uniforms:{...this.uniforms, map:{value:picture(p.map)}, shadeColour:{value:new T.Vector3(...p.shade)}}});
        };
        for (const line of [false, true]) {
          if (line && !mesh.parts.some(p => p.line)) continue;
          const materials = mesh.parts.map(p => material(p, line)), drawn = new T.SkinnedMesh(g, materials);
          drawn.name = about.id + ' · ' + mesh.name + (line ? ' · outline' : '');
          drawn.bind(this.skeleton, new T.Matrix4());
          drawn.frustumCulled = false;
          if (line) drawn.renderOrder = 1;
          root.add(drawn);
          this.meshes.push(drawn);
          this.disposables.push(...materials);
        }
        // Mirrored: first the depth alone, so no far side shows through, then the colours.
        const eye = this.uniforms.eye.value, see = (_, __, camera) => eye.setFromMatrixPosition(camera.matrixWorld);
        const own = extra => ({vertexShader:FLOOR, skinning:true, transparent:true, uniforms:this.uniforms, side:T.DoubleSide, ...extra});
        const depth = new T.ShaderMaterial(own({fragmentShader:`varying vec3 spot;void main(){${ON_DECK}gl_FragColor=vec4(0.);}`, colorWrite:false}));
        const image = mesh.parts.map(p => new T.ShaderMaterial(own({fragmentShader:IMAGE, defines:p.cut ? {CUT:1} : {}, depthWrite:false, blending:T.AdditiveBlending,
          uniforms:{...this.uniforms, map:{value:picture(p.map)}}})));
        for (const [material, order, name] of [[depth, -6, 'mirror depth'], [image, -5, 'mirror']]) {
          const drawn = new T.SkinnedMesh(g, material);
          drawn.name = about.id + ' · ' + mesh.name + ' · ' + name;
          drawn.bind(this.skeleton, new T.Matrix4());
          drawn.frustumCulled = false;
          drawn.renderOrder = order;
          drawn.onBeforeRender = see;
          root.add(drawn);
          this.floor.push(drawn);
          this.meshes.push(drawn);
        }
        this.disposables.push(depth, ...image);
        this.disposables.push(g);
        if (mesh.face) this.face = {attribute:g.attributes.position, still:read(mesh.position, Float32Array)};
      }
      this.morphs = Object.entries(about.morphs).map(([k, [index, moves]]) => ({k:+k, index:read(index, Uint16Array), moves:read(moves, Float32Array)}));
      this.shape = new Float32Array(32);
      this.shown = new Float32Array(32).fill(-1);
      this.driven = dance.bones.map(name => names.get(name));
      this.hip = names.get('BASE');
      this.head = names.get('ATAMA');
      this.time = null;
    }

    // Where every bone is, from the turns at the joints.
    solve(only) {
      const {parent, local, shift, turn, place} = this, step = [0, 0, 0];
      for (const i of only || this.order) {
        const p = parent[i];
        if (p < 0) { turn[i] = local[i].slice(); place[i] = shift[i].slice(); continue; }
        mul(turn[p], local[i], turn[i]);
        rot(turn[p], shift[i], step);
        for (let k = 0; k < 3; k++) place[i][k] = place[p][k] + step[k];
      }
    }

    write(scale) {
      const q = new T.Quaternion(), p = new T.Vector3(), s = new T.Vector3(scale, scale, scale);
      for (let i = 0; i < this.joints.length; i++)
        this.joints[i].matrixWorld.compose(p.fromArray(this.place[i]).multiplyScalar(scale), q.fromArray(this.turn[i]), s);
    }

    // stand: [x, y, z, turn] on the stage.
    pose(time, dt, stand) {
      const {dance, local, rest, shift} = this, at = Math.max(0, Math.min(dance.frames - 1.001, time * dance.fps)), f = Math.floor(at), u = at - f;
      const size = dance.bones.length * 4, a = f * size, b = a + size, turns = dance.turns;
      this.driven.forEach((i, k) => {
        if (i == null) return;
        const q = local[i];
        for (let c = 0; c < 4; c++) q[c] = turns[a + k * 4 + c] * (1 - u) + turns[b + k * 4 + c] * u;
        norm(q);
      });
      const m = k => dance.moves[f * 7 + k] * (1 - u) + dance.moves[(f + 1) * 7 + k] * u;
      shift[this.hip] = [m(4), m(5), m(6)];
      this.assist();

      // The whole figure: steps in the dance are taken from the place on the stage.
      const turned = about(1, stand[3]), step = rot(turned, [m(0), m(1), m(2)], [0, 0, 0]), way = mul(turned, about(1, m(3)), [0, 0, 0, 1]);
      const top = this.order[0], s = this.scale;
      const base = this.base ||= {q:rest[top].slice(), p:this.offset[top].slice()};
      local[top] = mul(way, base.q, [0, 0, 0, 1]);
      shift[top] = [(stand[0] + step[0]) / s + base.p[0], stand[1] / s + step[1] + base.p[1], (stand[2] + step[2]) / s + base.p[2]];
      this.solve();
      this.panels();
      this.swing(dt, this.time == null || Math.abs(time - this.time) > .4);
      this.time = time;
      this.write(s);
      this.uniforms.front.value.set(...rot(mul(this.turn[this.head], inv(this.rests[this.head].q), [0, 0, 0, 1]), [0, 0, 1], [0, 0, 0]));
      this.spot = [stand[0] + step[0], stand[2] + step[2]];
      this.middle = [this.place[this.hip][0] * s, this.place[this.hip][1] * s - stand[1], this.place[this.hip][2] * s];
      this.feet = this.ankles.map(i => this.place[i].map(v => v * s));
    }

    // How fast the feet move in every frame of a stretch of the dance.
    pace(from, to) {
      const count = Math.max(2, Math.round((to - from) * this.dance.fps)), pace = [];
      for (let k = 0, before; k <= count; k++) {
        this.pose(from + (to - from) * k / count, 0, [0, 0, 0, 0]);
        const now = this.feet;
        if (before) pace.push(.004 + now.reduce((sum, foot, i) => sum + Math.hypot(foot[0] - before[i][0], foot[1] - before[i][1], foot[2] - before[i][2]), 0));
        before = now;
      }
      this.time = null;
      return pace;
    }

    assist() {
      const {local, rest, shift, offset} = this, own = i => mul(inv(rest[i]), local[i], [0, 0, 0, 1]);
      for (const {i, kind, from, axis, amount} of this.follow) {
        if (kind === 'turn') mul(rest[i], about(axis, angleAbout(own(from), axis) * amount), local[i]);
        else if (kind === 'untwist') mul(rest[i], about(0, angleAbout(own(from), 0) * amount), local[i]);
        else if (kind === 'part') {
          const q = own(from);
          mul(rest[i], part(mul(q, about(0, -angleAbout(q, 0)), [0, 0, 0, 1]), amount), local[i]);
        } else if (kind === 'carry') {
          // Beside the collarbone in the tree, but moving with it: turn about its joint.
          const q = own(from), swing = mul(q, about(0, -angleAbout(q, 0)), [0, 0, 0, 1]);
          const whole = mul(mul(rest[from], swing, [0, 0, 0, 1]), inv(rest[from]), [0, 0, 0, 1]), arm = offset[i].map((v, k) => v - offset[from][k]);
          mul(whole, rest[i], local[i]);
          rot(whole, arm, shift[i]);
          for (let k = 0; k < 3; k++) shift[i][k] += offset[from][k];
        }
      }
    }

    // The straight skirt under the frills: its front goes with the leg that is further
    // forward, its back with the other one.
    panels() {
      const list = this.follow.filter(f => f.kind === 'panel');
      if (!list.length || this.thighs.some(i => i == null)) return;
      const [l, r] = this.thighs, knee = i => this.order.find(k => this.parent[k] === i && this.about.bones[k][0].startsWith('HIZA'));
      const hip = this.parent[l], across = norm(this.place[l].map((v, k) => v - this.place[r][k]));
      const down = rot(mul(this.turn[hip], inv(this.rests[hip].q), [0, 0, 0, 1]), [0, -1, 0], [0, 0, 0]);
      const ahead = [across[2] * down[1] - across[1] * down[2], across[0] * down[2] - across[2] * down[0], across[1] * down[0] - across[0] * down[1]];
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const legs = [l, r].map(i => {
        const leg = this.place[knee(i)].map((v, k) => v - this.place[i][k]), angle = Math.atan2(dot(leg, ahead), dot(leg, down));
        return {hip:this.place[i], cos:Math.cos(angle), sin:Math.sin(angle)};
      });
      this.sheet = {across, ahead, legs:[l, r].map(i => [this.place[i].slice(), this.place[knee(i)].slice()])};
      for (const {i, front} of list) {
        // A panel hangs from the waist and a leg from the hip, so they turn by different angles:
        // the hem has to lie on the leg, not swing out as far as the leg does.
        const p = this.parent[i], at = rot(this.turn[p], this.shift[i], [0, 0, 0]).map((v, k) => v + this.place[p][k]), side = front ? 1 : -1;
        const lean = legs.map(({hip, cos, sin}) => {
          const from = hip.map((v, k) => v - at[k]), reach = .24, thick = .092 * side;
          return Math.atan2(dot(from, ahead) + sin * reach + cos * thick, dot(from, down) + cos * reach - sin * thick);
        });
        const still = front ? 0 : Math.atan2(-.092, .24);
        const angle = front ? Math.max(0, ...lean) : Math.min(0, ...lean.map(v => v - still)), half = Math.sin(-angle / 2);
        this.sheet[side] = {at, slope:Math.tan(Math.max(-1.2, Math.min(1.2, angle + still))), down};
        const world = [across[0] * half, across[1] * half, across[2] * half, Math.cos(angle / 2)];
        const q = mul(world, mul(this.turn[p], this.rest[i], [0, 0, 0, 1]), [0, 0, 0, 1]);
        mul(inv(this.turn[p]), q, this.local[i]);
      }
      this.solve(this.below ||= this.order.filter(i => { for (let k = i; k >= 0; k = this.parent[k]) if (list.some(f => f.i === k)) return true; return false; }));
    }

    // Skirt, chain and hair: every strand trails behind, is drawn back to its shape, and
    // rests on the legs or the head.
    swing(dt, reset) {
      this.left = reset ? 0 : Math.min(.1, (this.left || 0) + dt);
      let steps = reset ? 30 : Math.floor(this.left / STEP + .001);
      this.left -= reset ? 0 : steps * STEP;
      const balls = [];
      for (const shape of new Set(this.springs.flatMap(s => s.hits))) {
        const centre = rot(this.turn[shape.i], shape.offset, [0, 0, 0]).map((v, k) => v + this.place[shape.i][k]), way = [0, 0, 0];
        way[shape.axis] = 1;
        rot(this.turn[shape.i], way, way);
        balls.push([shape, {centre, way, half:shape.length / 2}]);
      }
      const where = new Map(balls);
      do {
        for (const i of this.looseOrder) {
          const p = this.parent[i], home = mul(this.turn[p], this.rest[i], [0, 0, 0, 1]), start = this.place[i], arm = rot(this.turn[p], this.shift[i], [0, 0, 0]);
          for (let k = 0; k < 3; k++) start[k] = this.place[p][k] + arm[k];
          const s = this.sprung.get(i);
          if (!s) { this.turn[i] = home; continue; }
          const still = rot(home, s.toward, [0, 0, 0]);
          if (!s.now || reset && steps === 30) { s.now = start.map((v, k) => v + still[k] * s.length); s.before = s.now.slice(); }
          let tip = s.now;
          if (steps > 0) {
            tip = s.now.map((v, k) => v + (v - s.before[k]) * (1 - s.drag) + still[k] * s.stiff * 1.7);
            tip[1] -= .002;
            s.before = s.now;
          }
          let way;
          for (let round = 0; round < 2; round++) {
            way = norm(tip.map((v, k) => v - start[k]));
            const dot = way[0] * still[0] + way[1] * still[1] + way[2] * still[2];
            if (dot < s.limit) way = rot(part(between(still, way), s.angle / Math.max(.001, Math.acos(Math.max(-1, Math.min(1, dot))))), still, [0, 0, 0]);
            tip = start.map((v, k) => v + way[k] * s.length);
            if (round) break;
            for (const hit of s.hits) {
              const {centre, way:along, half} = where.get(hit);
              // Cloth has another skirt under it: keep clear of that as well, also half way up.
              for (const [share, thick] of s.skirt ? [[.6, .6], [1, 1]] : [[1, .6]]) {
                const spot = share === 1 ? tip : start.map((v, k) => v + (tip[k] - v) * share);
                const t = half ? Math.max(-half, Math.min(half, (spot[0] - centre[0]) * along[0] + (spot[1] - centre[1]) * along[1] + (spot[2] - centre[2]) * along[2])) : 0;
                const away = spot.map((v, k) => v - centre[k] - along[k] * t), far = Math.hypot(...away), need = hit.radius + s.radius * thick;
                if (far < need && far > 1e-5) tip = tip.map((v, k) => v + away[k] / far * (need - far) / share);
              }
            }
          }
          if (s.skirt && this.sheet) {
            // Between the legs the skirt below is stretched into one sheet. Stay outside it.
            const {across, ahead, legs} = this.sheet, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
            const side = s.side ||= dot(rot(this.rests[i].q, s.toward, [0, 0, 0]), [0, 0, 1]) * s.length + this.rests[i].p[2] > .02 ? 1 : -1, panel = this.sheet[side];
            const ends = legs.map(([hip, knee]) => {
              const leg = knee.map((v, k) => v - hip[k]), u = Math.max(0, Math.min(1, dot(tip.map((v, k) => v - hip[k]), leg) / dot(leg, leg)));
              return hip.map((v, k) => v + leg[k] * u);
            });
            const wide = ends[0].map((v, k) => v - ends[1][k]), u = dot(tip.map((v, k) => v - ends[1][k]), wide) / Math.max(1e-4, dot(wide, wide));
            let edge = -Infinity;
            if (u > 0 && u < 1) edge = side * dot(ends[1].map((v, k) => v + wide[k] * u), ahead) + .125;
            const from = panel && tip.map((v, k) => v - panel.at[k]);
            if (from && Math.abs(dot(from, across)) < .11) edge = Math.max(edge, side * (dot(panel.at, ahead) + panel.slope * Math.max(0, dot(from, panel.down))) + .03);
            const lack = edge - side * dot(tip, ahead);
            if (lack > 0 && lack < .3) {
              tip = tip.map((v, k) => v + ahead[k] * lack * side);
              way = norm(tip.map((v, k) => v - start[k]));
              tip = start.map((v, k) => v + way[k] * s.length);
            }
          }
          s.now = tip;
          this.turn[i] = mul(between(still, way), home, [0, 0, 0, 1]);
        }
        steps--;
      } while (steps > 0);
    }

    // look: expression number, shut: eyes closed, vowel: -1 or the shape sung now.
    express(look, shut, vowel, dt) {
      if (!this.face) return;
      const goal = this.about.looks[look]?.[shut ? 1 : 0] || {}, shape = this.shape;
      let changed = false;
      for (let k = 0; k < 32; k++) {
        const target = k < MOUTHS && vowel >= 0 ? (k === vowel ? (k === 1 ? .77 : 1) : 0) : goal[k] || 0;
        const pace = dt / (k < MOUTHS ? .11 : .1);
        shape[k] += Math.max(-pace, Math.min(pace, target - shape[k]));
        if (Math.abs(shape[k] - this.shown[k]) > .002) changed = true;
      }
      if (!changed) return;
      this.shown.set(shape);
      const {attribute, still} = this.face, to = attribute.array;
      to.set(still);
      for (const {k, index, moves} of this.morphs) {
        const weight = shape[k];
        if (weight < .002) continue;
        for (let i = 0; i < index.length; i++) for (let c = 0; c < 3; c++) to[index[i] * 3 + c] += moves[i * 3 + c] * weight;
      }
      attribute.needsUpdate = true;
    }

    dispose() {
      for (const mesh of this.meshes) mesh.parent?.remove(mesh);
      for (const thing of this.disposables) thing.dispose();
    }
  }

  // version goes into every address, so a new export is never mixed with an old one.
  window.loadStageDancers = async (folder, show, version, root, signal, tick = () => {}) => {
    const get = async file => {
      const response = await fetch(`${folder}${file}?v=${version}`, {signal});
      if (!response.ok) throw new Error(file + ' ' + response.status);
      tick();
      return response;
    };
    const loader = new T.TextureLoader(), pictures = new Map(), waiting = [];
    const picture = file => {
      if (!pictures.has(file)) waiting.push(new Promise((resolve, reject) => pictures.set(file, loader.load(`${folder}${file}?v=${version}`, map => {
        map.anisotropy = 4;
        map.wrapS = map.wrapT = T.RepeatWrapping;
        tick();
        resolve();
      }, undefined, () => reject(new Error(file))))));
      return pictures.get(file);
    };
    const [data, ...members] = await Promise.all([get('dance.bin').then(r => r.arrayBuffer()), ...show.cast.map(id =>
      Promise.all([get(id + '.json').then(r => r.json()), get(id + '.bin').then(r => r.arrayBuffer())]))]);
    const {frames, bones, fps} = show.dance, dance = {frames, bones, fps, moves:new Float32Array(data, 0, frames * 7), turns:new Int16Array(data, frames * 28)};
    const dancers = members.map(([about, buffer]) => new Dancer(about, buffer, picture, dance, root));
    const dispose = () => { dancers.forEach(d => d.dispose()); pictures.forEach(map => map.dispose()); };
    try { await Promise.all(waiting); } catch (error) { dispose(); throw error; }
    if (signal?.aborted) { dispose(); throw new DOMException('Aborted', 'AbortError'); }
    return {dancers, dispose};
  };
})();
