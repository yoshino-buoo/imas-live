// The members of a stage show: models, dance, swinging clothes and hair, and faces.
// scripts/export-mltd-show.py and export-cgss-show.py make the files. stage-show.js decides
// when they appear.
(() => {
  'use strict';
  const T = window.THREE;
  const MOUTHS = 14, SHAPES = 32; // The first shapes of a face move the mouth, the others eyes and brows.
  const STEP = 1 / 60;
  const CHANGE = .3; // Seconds to go over to another part of the dance.
  const WIDE = 1.25; // How far a strip minds a leg beside it, in distances it keeps from one below.
  const OPEN = .17; // Seconds in which a fan opens out in a hand.
  // The other game's hair and cloth, see hang(). The same rules as in audience-avatars.js.
  const WEIGHT = .65, WALL = .2, DEEP = .07, FALL = 3, FAST = .16;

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

  // ---- Look: painted colours in two tones, lit as the game lights its members ----
  // Each member has a light of their own, which the script colours, and a thin line of another
  // light along the edges. The lamps and the screen do not reach them.
  const VERTEX = `
    #include <common>
    #include <skinning_pars_vertex>
    varying vec2 at;varying vec3 side,seen;varying float high;
    #ifdef LINE
      uniform float width;
    #endif
    #ifdef SHEEN
      attribute vec2 uv2;varying vec2 at2;
    #endif
    void main(){
      at=uv;
      #ifdef SHEEN
        at2=uv2;
      #endif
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
    uniform sampler2D map;uniform vec3 shadeColour,light,rim,front;
    #ifdef SHEEN
      varying vec2 at2;uniform sampler2D sheen;uniform vec4 sheenWay;uniform vec3 crown;
    #endif
    #ifdef SHINE
      uniform sampler2D around;uniform float shine;
    #endif
    #ifdef RICH
      uniform sampler2D gloss,places;uniform float sharp;
    #endif
    #ifdef LINE
      uniform vec3 ink;
    #endif
    const vec3 LIGHT=vec3(.268,.358,.894); // From beside the eye, wherever that is.
    void main(){
      // The view from the stage is in their midst. An arm right before the lens is left out.
      if(dot(seen,seen)<.3)discard;
      vec4 paint=texture2D(map,at);
      #ifdef CUT
        if(paint.a<.5)discard;
      #endif
      vec3 n=normalize(side),eye=normalize(-seen);
      #ifdef DOUBLE
        if(!gl_FrontFacing)n=-n;
      #endif
      #ifdef FACE
        // One plane that turns with the head: a drawn nose has no shade line of its own.
        vec3 plain=normalize(mix(n,normalize(mat3(viewMatrix)*front),.86));
        float facing=dot(plain,LIGHT);
      #else
        float facing=dot(n,LIGHT);
      #endif
      vec3 base=paint.rgb;
      #ifdef SHEEN
        // The bright band in the hair slips a little as the head nods.
        vec4 band=texture2D(sheen,at2+sheenWay.yz-vec2(0.,dot(eye,normalize(mat3(viewMatrix)*crown))*sheenWay.w));
        base=mix(base,band.rgb,band.a*clamp(n.z*n.z*n.z+sheenWay.x,0.,1.));
      #endif
      #ifdef EYE
        vec3 colour=base*light;
      #else
        #ifndef RICH
          base=max(base-.04,0.);
        #endif
        vec3 colour=base*mix(shadeColour,vec3(1.),smoothstep(EDGE,EDGE+SOFT,facing))*light;
        float edge=1.-abs(dot(n,eye));
        edge*=edge*edge*edge*edge*clamp((dot(n,LIGHT)-.25)*2.,0.,1.);
        #ifdef FACE
          edge*=.4; // No bright line along the nose either.
        #endif
        #ifdef RICH
          // Shade and folds are painted. A picture says what shines and which edges the light from
          // behind catches, another one in which colour.
          vec3 where=texture2D(places,at).rgb;
          float turned=1.-max(dot(n,eye),0.),gleam=pow(max(dot(n,normalize(LIGHT+eye)),0.),sharp);
          colour+=texture2D(gloss,at).rgb*(light*where.r*(gleam+where.g*.35)+rim*where.b*turned*turned*turned);
        #else
          colour+=rim*edge;
        #endif
      #endif
      #if defined(SHINE)||defined(GLOW)
        #ifdef CUT
          float part=1.;
        #else
          float part=clamp(paint.a*2.-1.,0.,1.);
        #endif
      #endif
      #ifdef SHINE
        vec3 way=reflect(-eye,n)*mat3(viewMatrix);
        colour+=texture2D(around,vec2(atan(way.x,way.z)*.15915+.5,asin(clamp(way.y,-1.,1.))*.31831+.5)).rgb*part*shine*min(1.,max(light.r,max(light.g,light.b)));
      #endif
      #ifdef GLOW
        colour=mix(colour,base,step(.5,part));
      #endif
      #ifdef LINE
        #ifdef RICH
          colour=paint.rgb*paint.rgb*ink*light;
        #else
          colour=ink*light;
        #endif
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
    uniform sampler2D map;uniform vec3 light;uniform float strength;
    void main(){
      ${ON_DECK}
      vec4 paint=texture2D(map,at);
      #ifdef CUT
        if(paint.a<.5)discard;
      #endif
      // Boards, not glass: the picture is clear at the feet and gone at the shoulders.
      gl_FragColor=vec4(paint.rgb*light*strength*exp(-high*1.9),1.);
    }`;

  class Dancer {
    constructor(about, buffer, picture, dance, parts, root, fixed) {
      this.about = about;
      // One dance for all: shorter legs take shorter steps, across the stage and in the hip.
      this.dance = about.pace ? {...dance, moves:dance.moves.map((v, i) => i % 7 === 3 ? v : v * about.pace[i % 7 < 3 ? 0 : 1])} : dance;
      // [from second, how far ahead in the dance, first frame of it]. A part may begin right
      // after a cut in the file. Going over to it starts a little early, and must not show
      // what lies before the cut.
      this.parts = parts.map(([from, ahead]) => {
        const {moves, fps, frames} = this.dance, start = Math.min(frames - 1, Math.round((from + ahead) * fps) + 1);
        let first = start;
        while (first > 0 && first > start - fps && Math.hypot(moves[first * 7] - moves[first * 7 - 7], moves[first * 7 + 2] - moves[first * 7 - 5]) < .2) first--;
        return [from, ahead, first > start - fps ? first : 0];
      });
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
        else if ((m = text.match(/^const_(\w+?)__rot_\w+?__x0$/))) this.follow.push({i, kind:'point', from:names.get(m[1])});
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
      this.shapes = new Map(about.shapes.filter(s => s.kind !== 'Plane' && (s.kind !== 'Bridge' || names.has(s.to)) && names.has(s.bone)).map(s => [s.key, {...s, i:names.get(s.bone), end:names.get(s.to)}]));
      this.ropes = about.bodies && this.tie(about);
      this.springs = (this.ropes ? [] : about.springs).filter(s => names.has(s.bone) && children[names.get(s.bone)].length).map(s => {
        const i = names.get(s.bone), tail = this.offset[children[i][0]], length = Math.hypot(...tail);
        // Shows exported before have less to go by, and skirts have a way of their own.
        const free = !s.skirt && s.gravity != null, usual = h => h && (free || h.kind !== 'Bridge');
        return {...s, i, length, free, toward:norm(tail.slice()), limit:Math.cos(Math.min(175, s.limit) * Math.PI / 180), angle:s.limit * Math.PI / 180,
                hits:s.hits.map(key => this.shapes.get(key)).filter(usual), now:null, before:[0, 0, 0], from:null};
      }).filter(s => s.length > 1e-4).sort((a, b) => a.i - b.i);
      this.loose = new Set();
      const mark = i => { this.loose.add(i); children[i].forEach(mark); };
      (this.ropes?.springs || this.springs).forEach(s => mark(s.i));
      this.looseOrder = [...this.loose].sort((a, b) => a - b);
      this.sprung = new Map(this.springs.map(s => [s.i, s]));

      // Meshes. Everything is placed in world space by the bones alone.
      this.uniforms = {light:{value:new T.Vector3(1, 1, 1)}, rim:{value:new T.Vector3()}, front:{value:new T.Vector3(0, 0, 1)}, crown:{value:new T.Vector3(0, 1, 0)}, width:{value:.0015},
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
        if (mesh.uv2) set('uv2', read(mesh.uv2, Float32Array), 2);
        set('skinIndex', read(mesh.joints, Uint16Array), 4);
        set('skinWeight', read(mesh.weights, Float32Array), 4);
        const index = new Uint16Array(mesh.parts.reduce((sum, p) => sum + p.index[1], 0));
        let start = 0;
        mesh.parts.forEach((p, i) => { index.set(read(p.index, Uint16Array), start); g.addGroup(start, p.index[1], i); start += p.index[1]; });
        g.setIndex(new T.BufferAttribute(index, 1));
        // Cloth that swings up shows its inside. Without one the outline behind it would be seen.
        const both = p => p.double || p.kind === 'cloth' && !p.cut;
        const material = (p, line) => {
          if (line && !p.line) return new T.MeshBasicMaterial({visible:false});
          const defines = {EDGE:p.kind === 'face' ? '.08' : '.25', SOFT:p.kind === 'face' ? '.4' : '.2'};
          if (p.kind === 'face') defines.FACE = 1;
          if (p.cut) defines.CUT = 1;
          if (both(p)) defines.DOUBLE = 1;
          if (p.kind === 'eye') defines.EYE = 1;
          const own = {map:{value:picture(p.map)}, shadeColour:{value:new T.Vector3(...p.shade)}};
          if (p.rich) { defines.RICH = 1; own.gloss = {value:picture(p.rich[0])}; own.places = {value:picture(p.rich[1])}; own.sharp = {value:p.rich[2]}; }
          if (line) { defines.LINE = 1; own.ink = {value:new T.Vector3(...(p.line !== true ? p.line : p.rich ? [.62, .55, .58] : [.353, .235, .118]))}; }
          else {
            if (p.glow) defines.GLOW = 1;
            if (p.shine) { defines.SHINE = 1; own.around = {value:picture(p.shine[0])}; own.shine = {value:p.shine[1]}; }
            if (p.sheen && mesh.uv2) { defines.SHEEN = 1; own.sheen = {value:picture(p.sheen[0])}; own.sheenWay = {value:new T.Vector4(...p.sheen.slice(1))}; }
          }
          return new T.ShaderMaterial({vertexShader:VERTEX, fragmentShader:FRAGMENT, defines, skinning:true, side:line ? T.BackSide : both(p) ? T.DoubleSide : T.FrontSide,
            uniforms:{...this.uniforms, ...own}});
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
      this.mouths = about.mouths || MOUTHS;
      this.shape = new Float32Array(about.channels || SHAPES);
      this.shown = this.shape.slice().fill(-1);
      this.driven = dance.bones.map(name => names.get(name));
      this.held = (dance.things?.names || []).map(name => names.get(name)); // Fans and the like, each a bone in a hand.
      this.hip = names.get('BASE');
      this.head = names.get('ATAMA');
      this.time = null;
      this.legs = new Set(); // From the root down to both feet.
      for (const foot of this.ankles) for (let i = foot; i >= 0; i = this.parent[i]) this.legs.add(i);
      this.legOrder = this.order.filter(i => this.legs.has(i));
      this.holds = [];
      if (fixed) this.fix(fixed);
      else this.join();
    }

    // One place for the whole song: the ways across the stage are taken out of the dance and
    // the small steps stay. A foot that stands should not slide, so the way back to the place
    // is made while both feet move. The whole song is weighed up at once, in seconds.
    fix(seconds) {
      const {dance, parts} = this, count = Math.min(Math.floor(seconds * dance.fps), dance.frames - 1), still = [0, 0, 0, 0];
      const middle = [[], []], own = [[0], [0]], pace = [0];
      let before = null, part = 0;
      this.path = () => [0, 0]; // The feet as seen from the figure itself.
      for (let k = 0; k <= count; k++) {
        const time = k / dance.fps, feet = this.stand(time, still).map(f => f.slice());
        while (parts[part + 1] && time >= parts[part + 1][0]) part++;
        middle[0].push((feet[0][0] + feet[1][0]) / 2);
        middle[1].push((feet[0][2] + feet[1][2]) / 2);
        if (before) {
          const by = feet.map((f, n) => [f[0] - before[n][0], f[2] - before[n][2]]);
          let go;
          if (parts.some(([at], i) => i && Math.abs(time - at) < CHANGE / 2 + .05)) {
            // Between two parts of the dance there is no way to go by, only the foot that stands.
            const low = Math.min(feet[0][1], feet[1][1]), [a, b] = feet.map(f => Math.exp((low - f[1]) * 40));
            go = [0, 1].map(c => -(by[0][c] * a + by[1][c] * b) / (a + b));
          } else {
            const at = Math.min(dance.frames - 1, Math.round((time + parts[part][1]) * dance.fps)) * 7;
            go = [0, 2].map(c => dance.moves[at + c] - dance.moves[at - 7 + c]);
          }
          own[0].push(go[0]);
          own[1].push(go[1]);
          pace.push(Math.min(...by.map(v => Math.hypot(v[0] + go[0], v[1] + go[1]))) * dance.fps); // The slower foot.
        }
        before = feet;
      }
      const even = pace.map((_, k) => { const near = pace.slice(Math.max(0, k - 2), k + 3); return near.reduce((sum, v) => sum + v, 0) / near.length; });
      const hold = even.map(v => (.02 + v) ** -2), home = .05, n = pace.length, ways = [0, 1].map(() => new Float64Array(n)), up = new Float64Array(n);
      for (let round = 0; round < 25; round++) {
        ways.forEach((way, c) => {
          const share = c ? .3 : 1, mid = middle[c]; // Sliding towards the audience is hardly seen, sliding across is.
          for (let k = 0; k < n; k++) {
            const back = k ? hold[k] * share : 0, on = k + 1 < n ? hold[k + 1] * share : 0;
            const right = -home * mid[k] + back * own[c][k] - (on ? on * own[c][k + 1] : 0), size = home + back + on - (k ? back * up[k - 1] : 0);
            up[k] = on / size;
            way[k] = (right + (k ? back * way[k - 1] : 0)) / size;
          }
          for (let k = n - 2; k >= 0; k--) way[k] += up[k] * way[k + 1];
        });
        // Nobody is moved faster than the slower foot goes by itself: where that would be, hold on more.
        for (let k = 1; k < n; k++) {
          const extra = Math.hypot(...ways.map((way, c) => way[k] - way[k - 1] - own[c][k])) * dance.fps, most = .1 + even[k] * .8;
          if (extra > most) hold[k] *= Math.min(4, extra / most);
        }
      }
      this.path = time => {
        const at = Math.max(0, Math.min(count - .001, time * dance.fps)), k = Math.floor(at);
        return ways.map(way => way[k] + (way[k + 1] - way[k]) * (at - k));
      };
    }

    // Two parts are danced at different places, which the game hides behind a cut. Going over
    // from one to the other would push a member sideways on both feet. So the new part starts
    // where the feet are, and the difference goes away later, a little with every step.
    join() {
      const {parts} = this, still = [0, 0, 0, 0];
      const floor = Math.min(...this.ankles.map(i => this.rests[i].p[1])) * this.scale;
      const stands = f => Math.exp(-Math.max(0, f[1] - floor) * 25); // The foot that stands counts, not the one in the air.
      for (let i = 1; i < parts.length; i++) {
        // Try every moment within a fifth of a second, and take the one where the feet slip least.
        const planned = parts[i][0], next = parts[i + 1]?.[0] ?? Infinity;
        let best = null;
        for (let k = -6; k <= 6; k++) {
          const time = planned + k / 30;
          if (k && (time < parts[i - 1][0] + CHANGE * 1.5 || time > next - CHANGE * 1.5)) continue;
          const old = this.stand(time, still, i - 1), now = this.stand(time, still, i), weight = old.map((f, n) => stands(f) * stands(now[n]) + 1e-6);
          const from = [0, 2].map(c => old.reduce((sum, f, n) => sum + (f[c] - now[n][c]) * weight[n], 0) / (weight[0] + weight[1]));
          parts[i][0] = time;
          this.holds[i] = {from};
          let lost = Math.abs(k) * .003, before = null;
          for (let t = -CHANGE / 2; t <= CHANGE / 2 + .001; t += CHANGE / 8) {
            const feet = this.stand(time + t, still);
            if (before) {
              const way = feet.map((f, n) => Math.hypot(f[0] - before[n][0], f[2] - before[n][2]));
              lost += Math.min(...way) + .4 * Math.max(...way.map((v, n) => v * stands(feet[n])));
            }
            before = feet;
          }
          if (!best || lost < best.lost) best = {lost, time, from};
        }
        parts[i][0] = best.time;
        const {time, from} = best, end = Math.min(parts[i + 1]?.[0] ?? Infinity, this.dance.frames / this.dance.fps - parts[i][1]);
        this.holds[i] = {from, gone:null};
        this.holds[i].gone = this.steps(time + CHANGE / 2, end - CHANGE / 2, Math.hypot(...from), false, i);
      }
    }

    // How far a part is still away from its own place.
    away(i, time) {
      const hold = this.holds[i];
      return hold ? hold.from.map(v => v * (1 - (hold.gone?.(time) || 0))) : [0, 0];
    }

    // Moving somebody on by that many metres without gliding: only in moments when neither foot
    // stands still, and slower than the slower foot. As a share of the way over the time,
    // from the beginning of the stretch, or so that it is done by its end (back).
    steps(from, to, metres, back, only) {
      const rate = 1 / this.dance.fps, count = Math.floor((to - from) / rate), sum = [0], still = [0, 0, 0, 0];
      if (count < 1 || metres < .005) return time => time > from ? 1 : 0;
      let before = null;
      for (let k = 0; k <= count && sum[sum.length - 1] < metres; k++) {
        const feet = this.stand(back ? to - k * rate : from + k * rate, still, only);
        if (before) sum.push(sum[sum.length - 1] + .6 * Math.min(...feet.map((f, i) => Math.hypot(f[0] - before[i][0], f[2] - before[i][2]))));
        before = feet;
      }
      // Whoever has to arrive may need larger steps. Without a goal the rest waits.
      const whole = back ? sum[sum.length - 1] || 1 : metres;
      return time => {
        const at = Math.max(0, Math.min(sum.length - 1, (back ? to - time : time - from) / rate)), k = Math.min(sum.length - 2, Math.floor(at));
        const part = Math.min(1, (sum[k] + (sum[k + 1] - sum[k]) * (at - k)) / whole);
        return back ? 1 - part : part;
      };
    }

    // Where the feet are, without clothes and hair.
    stand(time, stand, only) {
      this.pose(time, null, stand, only);
      return this.feet;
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
      const q = new T.Quaternion(), p = new T.Vector3(), s = new T.Vector3();
      for (let i = 0; i < this.joints.length; i++)
        this.joints[i].matrixWorld.compose(p.fromArray(this.place[i]).multiplyScalar(scale), q.fromArray(this.turn[i]), s.setScalar(scale * (this.sizes?.get(i) ?? 1)));
    }

    // stand: [x, y, z, turn] on the stage. only: that part of the dance alone. dt: null for the bones only.
    pose(time, dt, stand, only) {
      const {dance, local, rest, shift, parts} = this, size = dance.bones.length * 4, turns = dance.turns;
      // Members take different parts of the dance, and change over while the game cuts to
      // another camera. Nothing hides that here: go over from one pose to the other.
      let now = parts.length - 1;
      while (now > 0 && time < parts[now][0] - CHANGE / 2) now--;
      if (only != null) now = only;
      const frame = ([, ahead, first]) => { const at = Math.max(first, Math.min(dance.frames - 1.001, (time + ahead) * dance.fps)), f = Math.floor(at); return [f, at - f]; };
      const [f, u] = frame(parts[now]), mix = now && only == null ? Math.min(1, (time - parts[now][0]) / CHANGE + .5) : 1, old = mix < 1 && frame(parts[now - 1]);
      const share = mix * mix * (3 - 2 * mix), before = [0, 0, 0, 0];
      const read = (q, k, [f, u]) => {
        const a = f * size + k * 4, b = a + size;
        for (let c = 0; c < 4; c++) q[c] = turns[a + c] * (1 - u) + turns[b + c] * u;
        return norm(q);
      };
      this.driven.forEach((i, k) => {
        if (i == null || (dt === null && !this.legs.has(i))) return;
        const q = read(local[i], k, [f, u]);
        if (!old) return;
        read(before, k, old);
        const sign = q[0] * before[0] + q[1] * before[1] + q[2] * before[2] + q[3] * before[3] < 0 ? -1 : 1;
        for (let c = 0; c < 4; c++) q[c] = q[c] * share + before[c] * (1 - share) * sign;
        norm(q);
      });
      if (dt !== null) this.held.forEach((i, k) => {
        if (i == null) return;
        // A fan can turn more than half round between two frames of the dance, so these have more frames.
        const {things} = dance, n = things.names.length, spot = ahead => { const at = Math.max(0, Math.min(things.frames - 1.001, (time + ahead) * things.fps)), f = Math.floor(at); return [f, at - f]; };
        const at = f => (f * n + k) * 3, grip = ([f, u]) => [0, 1, 2].map(c => things.grips[at(f) + c] * (1 - u) + things.grips[at(f + 1) + c] * u);
        const turned = (q, [f, u]) => {
          const a = (f * n + k) * 4, b = a + n * 4;
          for (let c = 0; c < 4; c++) q[c] = things.turns[a + c] * (1 - u) + things.turns[b + c] * u;
          return norm(q);
        };
        const now2 = spot(parts[now][1]), [f, u] = now2, before2 = old && spot(parts[now - 1][1]);
        // Not in the hand yet: it opens out quickly once it is needed, where the game would cut to it.
        const free = f => things.grips[at(Math.max(0, Math.min(things.frames - 1, f)))] < -9, open = Math.round(OPEN * things.fps);
        let since = free(f) || free(f + 1) ? 0 : 1;
        while (since && since <= open && !free(f - since)) since++;
        const size = since > open ? 1 : since && (since - 1 + u) / open;
        (this.sizes ||= new Map()).set(i, Math.max(1e-4, size));
        if (!size) return;
        const q = turned(local[i], now2), p = grip(now2);
        if (!before2 || free(before2[0]) || free(before2[0] + 1)) { shift[i] = p; return; }
        const last = grip(before2), from = turned([0, 0, 0, 1], before2), sign = q[0] * from[0] + q[1] * from[1] + q[2] * from[2] + q[3] * from[3] < 0 ? -1 : 1;
        shift[i] = p.map((v, c) => v * share + last[c] * (1 - share));
        for (let c = 0; c < 4; c++) q[c] = q[c] * share + from[c] * (1 - share) * sign;
        norm(q);
      });
      const step7 = (k, [f, u]) => dance.moves[f * 7 + k] * (1 - u) + dance.moves[(f + 1) * 7 + k] * u;
      const m = k => old ? step7(k, [f, u]) * share + step7(k, old) * (1 - share) : step7(k, [f, u]);
      shift[this.hip] = [m(4), m(5), m(6)];
      if (dt !== null) this.assist();

      // The whole figure: steps in the dance are taken from the place on the stage.
      const here = this.away(now, time), aside = old ? this.away(now - 1, time).map((v, k) => v * (1 - share) + here[k] * share) : here;
      const turned = about(1, stand[3]), fixed = this.path?.(time), step = rot(turned, fixed ? [fixed[0], m(1), fixed[1]] : [m(0) + aside[0], m(1), m(2) + aside[1]], [0, 0, 0]), way = mul(turned, about(1, m(3)), [0, 0, 0, 1]);
      const top = this.order[0], s = this.scale;
      const base = this.base ||= {q:rest[top].slice(), p:this.offset[top].slice()};
      local[top] = mul(way, base.q, [0, 0, 0, 1]);
      shift[top] = [(stand[0] + step[0]) / s + base.p[0], stand[1] / s + step[1] + base.p[1], (stand[2] + step[2]) / s + base.p[2]];
      this.solve(dt === null && this.legOrder);
      if (dt === null) { this.feet = this.ankles.map(i => this.place[i].map(v => v * s)); return; }
      this.panels();
      const reset = this.time == null || Math.abs(time - this.time) > .4;
      if (this.ropes) this.hang(dt, reset);
      else this.swing(dt, reset);
      this.time = time;
      this.write(s);
      const nod = mul(this.turn[this.head], inv(this.rests[this.head].q), [0, 0, 0, 1]);
      this.uniforms.front.value.set(...rot(nod, [0, 0, 1], [0, 0, 0]));
      this.uniforms.crown.value.set(...rot(nod, [0, 1, 0], [0, 0, 0]));
      this.spot = [stand[0] + step[0], stand[2] + step[2]];
      this.middle = [this.place[this.hip][0] * s, this.place[this.hip][1] * s - stand[1], this.place[this.hip][2] * s];
      this.feet = this.ankles.map(i => this.place[i].map(v => v * s));
    }

    assist() {
      const {local, rest, shift, offset} = this, own = i => mul(inv(rest[i]), local[i], [0, 0, 0, 1]);
      for (const {i, kind, from, axis, amount} of this.follow) {
        if (kind === 'turn') mul(rest[i], about(axis, angleAbout(own(from), axis) * amount), local[i]);
        else if (kind === 'untwist') mul(rest[i], about(0, angleAbout(own(from), 0) * amount), local[i]);
        else if (kind === 'part') {
          const q = own(from);
          mul(rest[i], part(mul(q, about(0, -angleAbout(q, 0)), [0, 0, 0, 1]), amount), local[i]);
        } else if (kind === 'point') {
          // Stays where it is on the chest and points at the shoulder, wherever that goes.
          const by = this.parent[from], goal = rot(local[by], offset[from], [0, 0, 0]).map((v, k) => v + offset[by][k] - offset[i][k]);
          mul(between(rot(rest[i], [1, 0, 0], [0, 0, 0]), norm(goal)), rest[i], local[i]);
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

    // The legs a strip of cloth hangs over, and which way is outwards there: one at the side
    // belongs to the leg next to it, one in front or behind may meet both.
    outer(s) {
      if (!s.legs) {
        const {p} = this.rests[s.i], hip = this.rests[this.hip].p, [l, r] = this.thighs;
        s.out = norm([p[0] - hip[0], 0, p[2] - hip[2]]);
        s.legs = Math.abs(s.out[0]) < .7 ? [l, r] : [this.rests[l].p[0] * p[0] > 0 ? l : r];
      }
      return s.legs;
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
        if (shape.kind === 'Bridge') {
          const a = this.place[shape.i], b = this.place[shape.end], line = b.map((v, k) => v - a[k]), long = Math.hypot(...line);
          balls.push([shape, {centre:a.map((v, k) => (v + b[k]) / 2), way:line.map(v => v / long), half:long / 2}]);
        } else balls.push([shape, {centre, way, half:shape.length / 2}]);
      }
      const lifts = new Map();
      const where = new Map(balls);
      // A skirt or coat over bare legs: each strip stays on its own outer side of the legs. That
      // side goes with a leg: what hangs in front of it lies on top once the thigh is raised.
      const hip = this.parent[this.thighs[0]], coat = !this.sheet && hip != null && mul(this.turn[hip], inv(this.rests[hip].q), [0, 0, 0, 1]);
      if (coat) for (const i of this.thighs) {
        const {q} = this.rests[i], down = [0, -1, 0], own = rot(inv(q), down, [0, 0, 0]);
        lifts.set(i, mul(between(rot(coat, down, [0, 0, 0]), rot(this.turn[i], own, [0, 0, 0])), coat, [0, 0, 0, 1]));
      }
      do {
        for (const i of this.looseOrder) {
          const p = this.parent[i], home = mul(this.turn[p], this.rest[i], [0, 0, 0, 1]), start = this.place[i], arm = rot(this.turn[p], this.shift[i], [0, 0, 0]);
          for (let k = 0; k < 3; k++) start[k] = this.place[p][k] + arm[k];
          const s = this.sprung.get(i);
          if (!s) { this.turn[i] = home; continue; }
          const still = rot(home, s.toward, [0, 0, 0]);
          if (!s.now || reset && steps === 30) { s.now = start.map((v, k) => v + still[k] * s.length); s.before = s.now.slice(); s.from = null; }
          if (s.free) {
            this.turn[i] = mul(between(still, this.sway(s, start, still, home, where, steps > 0)), home, [0, 0, 0, 1]);
            continue;
          }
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
                if (coat && s.skirt && this.outer(s).includes(hit.i)) {
                  const out = rot(lifts.get(hit.i), s.out, [0, 0, 0]), lean = out[0] * along[0] + out[1] * along[1] + out[2] * along[2];
                  const flat = out.map((v, k) => v - along[k] * lean), size = Math.hypot(...flat);
                  if (size > .4) {
                    const depth = (away[0] * flat[0] + away[1] * flat[1] + away[2] * flat[2]) / size, wide = Math.sqrt(Math.max(0, far * far - depth * depth));
                    // Broad and flat: between two strips the cloth is straight, and a leg may be right there.
                    const lack = wide < need * WIDE ? need * Math.sqrt(1 - (wide / need / WIDE) ** 4) - depth : 0;
                    if (lack > 0) tip = tip.map((v, k) => v + flat[k] / size * lack / share);
                    continue;
                  }
                }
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

    // Hair, ribbons and the like by all that the game says about them: how far a tip is carried along when
    // its bone moves, a weight of its own, and how far it may turn to each side.
    sway(s, start, still, home, where, moves) {
      let tip = s.now;
      if (moves) {
        const carried = s.from ? start.map((v, k) => (v - s.from[k]) * s.follow) : [0, 0, 0];
        tip = s.now.map((v, k) => v + carried[k] + (v - s.before[k]) * (1 - s.drag) + still[k] * s.stiff);
        tip[1] += s.gravity;
        s.before = s.now.map((v, k) => v + carried[k]);
        s.from = start.slice();
      }
      const way = [0, 0, 0], reach = () => {
        for (let k = 0; k < 3; k++) way[k] = tip[k] - start[k];
        norm(way);
        tip = start.map((v, k) => v + way[k] * s.length);
      };
      reach();
      for (let round = s.twice ? 2 : 1; round; round--) for (const hit of s.hits) {
        const {centre, way:along, half} = where.get(hit), from = tip.map((v, k) => v - centre[k]), t = from[0] * along[0] + from[1] * along[1] + from[2] * along[2];
        const u = Math.max(-half, Math.min(half, t)), away = from.map((v, k) => v - along[k] * u), far = Math.hypot(...away), need = hit.radius + s.radius;
        if (far >= need || far < 1e-5) continue;
        tip = tip.map((v, k) => v + away[k] / far * (need - far));
        reach();
      }
      if (s.range) {
        // Bones point along x. The angles are those about y and z from the pose at rest, and count the other way round here.
        const angles = v => [Math.atan2(v[2], v[0]), Math.asin(Math.max(-1, Math.min(1, -v[1])))];
        const rest = s.zero ||= angles(s.toward), now = angles(rot(inv(home), way, [0, 0, 0]));
        const [a, b] = now.map((v, k) => rest[k] + Math.max(s.range[k * 2] * Math.PI / 180, Math.min(s.range[k * 2 + 1] * Math.PI / 180, v - rest[k])));
        if (Math.abs(a - now[0]) + Math.abs(b - now[1]) > 1e-6) {
          rot(home, [Math.cos(b) * Math.cos(a), -Math.sin(b), Math.cos(b) * Math.sin(a)], way);
          tip = start.map((v, k) => v + way[k] * s.length);
        }
      }
      s.now = tip;
      return way;
    }

    // What the other game says about hair and cloth: a stiffness, a drag and round parts of the body.
    tie({springs, bodies}) {
      const {names} = this, strands = [], hair = new Set([this.names.get('ATAMA')]);
      for (const s of springs) {
        const i = names.get(s.bone), tail = this.offset[names.get(s.tip)];
        if (hair.has(this.parent[i])) hair.add(i);
        const locks = hair.has(i);
        // Hair has no weight there, as nobody bows that deep. Balls far wider than the body keep it behind an upright head.
        strands.push({i, length:Math.hypot(...tail), toward:norm(tail.slice()), radius:s.radius, stiff:s.stiff, gravity:s.gravity, keep:1 - Math.min(.99, s.drag),
          weight:locks && !s.gravity ? WEIGHT : 0, falls:locks ? FALL : 0, hits:s.hits.map(k => [k, locks && bodies[k].radius >= WALL && !hair.has(names.get(bodies[k].bone))]), now:null, speed:[0, 0, 0]});
      }
      strands.sort((a, b) => a.i - b.i);
      return {springs:strands, at:new Map(strands.map(s => [s.i, s])), bodies:bodies.map(b => ({i:names.get(b.bone), from:b.from, to:b.to, radius:b.radius}))};
    }

    // Every bone has a tip that keeps its speed, is pulled down and back to where the bone above
    // carries it, and stays outside the round parts of the body.
    hang(dt, reset) {
      this.left = reset ? 0 : Math.min(.1, (this.left || 0) + dt);
      let steps = reset ? 30 : Math.floor(this.left / STEP + .001);
      this.left -= reset ? 0 : steps * STEP;
      const {at, bodies} = this.ropes, world = ({i}, v) => rot(this.turn[i], v, [0, 0, 0]).map((c, k) => c + this.place[i][k]);
      const balls = bodies.map(b => { const from = world(b, b.from), line = world(b, b.to).map((v, k) => v - from[k]); return {from, line, long:line[0] ** 2 + line[1] ** 2 + line[2] ** 2, radius:b.radius}; });
      const ease = (v, a, b) => { const u = Math.max(0, Math.min(1, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
      const upright = ease(rot(mul(this.turn[this.head], inv(this.rests[this.head].q), [0, 0, 0, 1]), [0, 1, 0], [0, 0, 0])[1], .6, .95);
      do {
        for (const i of this.looseOrder) {
          const p = this.parent[i], home = mul(this.turn[p], this.rest[i], [0, 0, 0, 1]), start = this.place[i], arm = rot(this.turn[p], this.shift[i], [0, 0, 0]), s = at.get(i);
          for (let k = 0; k < 3; k++) start[k] = this.place[p][k] + arm[k];
          if (!s) { this.turn[i] = home; continue; }
          const still = rot(home, s.toward, [0, 0, 0]);
          if (!s.now || reset && steps === 30) { s.now = start.map((v, k) => v + still[k] * s.length); s.speed = [0, 0, 0]; }
          let way = s.now.map((v, k) => v - start[k]);
          if (steps > 0) {
            // The weight is held up in the pose the hair was drawn in, and pulls in any other.
            const up = s.weight ? rot(mul(home, inv(this.rests[i].q), [0, 0, 0, 1]), [0, s.weight, 0], [0, 0, 0]) : [0, 0, 0];
            let push = s.stiff;
            if (s.falls) { const to = norm(way.slice()); push *= 1 + s.falls * Math.min(1, 1 - (to[0] * still[0] + to[1] * still[1] + to[2] * still[2])); }
            way = way.map((v, k) => v + s.speed[k] * s.keep + (still[k] + up[k] - (k === 1 ? s.weight : 0)) * push - (k === 1 ? s.gravity : 0));
          }
          norm(way);
          for (const [number, wall] of s.hits) {
            const {from, line, long, radius} = balls[number], tip = way.map((v, k) => start[k] + v * s.length - from[k]);
            const t = long > 1e-8 ? Math.max(0, Math.min(1, (tip[0] * line[0] + tip[1] * line[1] + tip[2] * line[2]) / long)) : 0;
            const away = tip.map((v, k) => v - line[k] * t), far = Math.hypot(...away), wide = radius + s.radius;
            if (far >= wide || far < 1e-5) continue;
            const firm = wall ? upright * (1 - ease(wide - far, DEEP * .4, DEEP)) : 1;
            way = norm(way.map((v, k) => v * s.length + away[k] / far * firm * (wide - far)));
          }
          const tip = start.map((v, k) => v + way[k] * s.length);
          if (steps > 0) {
            const speed = tip.map((v, k) => v - s.now[k]), size = Math.hypot(...speed);
            s.speed = size > FAST ? speed.map(v => v * FAST / size) : speed;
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
      for (let k = 0; k < shape.length; k++) {
        const target = k < this.mouths && vowel >= 0 ? (k === vowel ? (k === 1 ? .77 : 1) : 0) : goal[k] || 0;
        const pace = dt / (k < this.mouths ? .11 : .1);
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
    const {frames, bones, fps, things} = show.dance, dance = {frames, bones, fps, moves:new Float32Array(data, 0, frames * 7), turns:new Int16Array(data, frames * 28, frames * bones.length * 4)};
    if (things) {
      const start = frames * (28 + bones.length * 8), count = things.frames * things.names.length;
      dance.things = {...things, grips:new Float32Array(data, start, count * 3), turns:new Int16Array(data, start + count * 12, count * 4)};
    }
    const dancers = members.map(([about, buffer], i) => new Dancer(about, buffer, picture, dance, show.parts?.[i] || [[0, 0]], root, show.fixed && show.length));
    const dispose = () => { dancers.forEach(d => d.dispose()); pictures.forEach(map => map.dispose()); };
    try { await Promise.all(waiting); } catch (error) { dispose(); throw error; }
    if (signal?.aborted) { dispose(); throw new DOMException('Aborted', 'AbortError'); }
    return {dancers, dispose};
  };
})();
