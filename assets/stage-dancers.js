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
  // hang(), swing() and sway() run for every strand of every member on every picture, several steps each.
  // They write into the lists below and into the lists they keep, and make no new ones: the sums
  // and their order are exactly those of the plain form, so every number comes out the same.
  const mul = (a, b, o) => {
    const ax = a[0], ay = a[1], az = a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3];
    o[0] = aw * bx + ax * bw + ay * bz - az * by;
    o[1] = aw * by - ax * bz + ay * bw + az * bx;
    o[2] = aw * bz + ax * by - ay * bx + az * bw;
    o[3] = aw * bw - ax * bx - ay * by - az * bz;
    return o;
  };
  const inv = q => [-q[0], -q[1], -q[2], q[3]];
  const rot = (q, v, o) => {
    const x = q[0], y = q[1], z = q[2], w = q[3], a = v[0], b = v[1], c = v[2];
    const s = 2 * (y * c - z * b), t = 2 * (z * a - x * c), u = 2 * (x * b - y * a);
    o[0] = a + w * s + y * u - z * t;
    o[1] = b + w * t + z * s - x * u;
    o[2] = c + w * u + x * t - y * s;
    return o;
  };
  const norm = v => {
    const n = v.length, l = (n === 3 ? Math.hypot(v[0], v[1], v[2]) : n === 4 ? Math.hypot(v[0], v[1], v[2], v[3]) : Math.hypot(...v)) || 1;
    for (let i = 0; i < n; i++) v[i] /= l;
    return v;
  };
  const turnBack = (q, o) => { o[0] = -q[0]; o[1] = -q[1]; o[2] = -q[2]; o[3] = q[3]; return o; };
  const hyp = v => Math.hypot(v[0], v[1], v[2]);
  const about = (axis, angle) => { const q = [0, 0, 0, Math.cos(angle / 2)]; q[axis] = Math.sin(angle / 2); return q; };
  const angleAbout = (q, axis) => { const a = 2 * Math.atan2(q[axis], q[3]); return a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a; };
  const part = (q, amount) => { // That share of a turn.
    const w = Math.min(1, Math.abs(q[3])), half = Math.acos(w), side = q[3] < 0 ? -1 : 1;
    if (half < 1e-4) return [0, 0, 0, 1];
    const k = side * Math.sin(half * amount) / Math.sin(half);
    return [q[0] * k, q[1] * k, q[2] * k, Math.cos(half * amount)];
  };
  const between = (a, b, o = [0, 0, 0, 0]) => { // The shortest turn from one direction to another.
    const ax = a[0], ay = a[1], az = a[2], d = ax * b[0] + ay * b[1] + az * b[2];
    if (d < -.9999) {
      if (Math.abs(ax) < .9) { o[0] = 0; o[1] = -az; o[2] = ay; } else { o[0] = az; o[1] = 0; o[2] = -ax; }
      o[3] = 0;
      return norm(o);
    }
    const x = ay * b[2] - az * b[1], y = az * b[0] - ax * b[2], z = ax * b[1] - ay * b[0];
    o[0] = x; o[1] = y; o[2] = z; o[3] = 1 + d;
    return norm(o);
  };
  // Lists to work in. Nothing is kept in them from one strand to the next.
  const HOME = [0, 0, 0, 1], BQ = [0, 0, 0, 1], Q1 = [0, 0, 0, 1], Q2 = [0, 0, 0, 1], COAT = [0, 0, 0, 1];
  const ARM = [0, 0, 0], STILL = [0, 0, 0], WAY = [0, 0, 0], TIP = [0, 0, 0], AWAY = [0, 0, 0], SPOT = [0, 0, 0], OUT = [0, 0, 0], FLAT = [0, 0, 0];
  const V1 = [0, 0, 0], V2 = [0, 0, 0], V3 = [0, 0, 0], E0 = [0, 0, 0], E1 = [0, 0, 0], LEG = [0, 0, 0], ACROSS = [0, 0, 0], FROM = [0, 0, 0];
  const S_TIP = [0, 0, 0], S_WAY = [0, 0, 0], S_CARRIED = [0, 0, 0], S_FROM = [0, 0, 0], S_AWAY = [0, 0, 0], S_Q = [0, 0, 0, 1], S_V = [0, 0, 0], S_GOAL = [0, 0, 0];
  const DOWN = [0, -1, 0], UP = [0, 1, 0];
  const C1 = [0, 0, 0], C2 = [0, 0, 0], C3 = [0, 0, 0], C4 = [0, 0, 0], C5 = [0, 0, 0], CQ = [0, 0, 0, 1], NEAR = [0, 0];

  const len = v => Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  // From the nearest place on a line to a point, and how far along the line that place is, 0 to 1.
  const besides = (p, at, way, long, o) => {
    const x = p[0] - at[0], y = p[1] - at[1], z = p[2] - at[2], t = long > 1e-8 ? Math.max(0, Math.min(1, (x * way[0] + y * way[1] + z * way[2]) / long)) : 0;
    o[0] = x - way[0] * t; o[1] = y - way[1] * t; o[2] = z - way[2] * t;
    return t;
  };
  // The same from a line to the line between two points. How far along each of the two goes into NEAR.
  const nearest = (p, q, at, way, long, o) => {
    const x = p[0] - at[0], y = p[1] - at[1], z = p[2] - at[2], a = q[0] - p[0], b = q[1] - p[1], c = q[2] - p[2];
    const aa = a * a + b * b + c * c, ab = a * way[0] + b * way[1] + c * way[2], ac = a * x + b * y + c * z, bc = way[0] * x + way[1] * y + way[2] * z, flat = aa * long - ab * ab;
    let s = flat > 1e-10 ? Math.max(0, Math.min(1, (ab * bc - ac * long) / flat)) : .5, t = long > 1e-8 ? (ab * s + bc) / long : 0;
    if (t < 0 || t > 1) { t = t < 0 ? 0 : 1; s = aa > 1e-10 ? Math.max(0, Math.min(1, (ab * t - ac) / aa)) : 0; }
    o[0] = x + a * s - way[0] * t; o[1] = y + b * s - way[1] * t; o[2] = z + c * s - way[2] * t;
    NEAR[0] = s; NEAR[1] = t;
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
    #ifdef MASKED
      uniform sampler2D mask;
    #endif
    #if defined(SHEEN)||defined(HALO)
      attribute vec2 uv2;varying vec2 at2;
    #endif
    void main(){
      at=uv;
      #if defined(SHEEN)||defined(HALO)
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
      #ifdef WIDE
        // Song for Prism: hair, face and clothes have lines of different widths, and a picture says where
        // they are thinner. WIDE is the game's own width against that of its clothes, which get the line
        // everybody has here. On top the game has a number for each member that its program works out
        // anew all the time and that is higher from afar; how is not known.
        // The line goes out across the picture only and lies behind by up to a centimetre, so an arm
        // keeps its line before the body.
        float wide=WIDE*width*min(-p.z,4.)/projectionMatrix[1][1];
        #ifdef MASKED
          wide*=texture2D(mask,uv).r;
        #endif
        p.xy+=side.xy*wide;
        vec4 behind=projectionMatrix*vec4(p.xy,p.z+min(side.z,0.)*.01,1.);
      #endif
      gl_Position=projectionMatrix*p;
      #ifdef WIDE
        gl_Position.z=behind.z/behind.w*gl_Position.w;
      #elif defined(LINE)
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
    #if defined(SHINE)||defined(MIRROR)
      uniform sampler2D around;
      vec3 mirrored(vec3 eye,vec3 n){
        vec3 way=reflect(-eye,n)*mat3(viewMatrix);
        return texture2D(around,vec2(atan(way.x,way.z)*.15915+.5,asin(clamp(way.y,-1.,1.))*.31831+.5)).rgb;
      }
    #endif
    #ifdef SHINE
      uniform float shine;
    #endif
    #ifdef RICH
      uniform sampler2D gloss,places;uniform float sharp;
    #endif
    #ifdef PRISM
      uniform sampler2D dark;
      #ifdef WHERE
        uniform sampler2D where2;
      #endif
      #ifdef HALO
        varying vec2 at2;uniform sampler2D halo;uniform vec2 haloLook;uniform vec4 ball;uniform vec3 crown;
      #endif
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
      #ifdef SHEER
        if(paint.a<.03)discard;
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
      #elif defined(PRISM)
        // Song for Prism: a painted shade beside the painted colours and a narrow step between them.
        // One picture says where it always is in shade, how brightly light runs along the edge, and
        // where foil and metal mirror what is around.
        #ifdef WHERE
          vec3 known=texture2D(where2,at).rgb;
        #else
          const vec3 known=vec3(1.,0.,0.);
        #endif
        float lit=smoothstep(EDGE,EDGE+SOFT,facing)*smoothstep(.35,.6,known.x);
        base=mix(texture2D(dark,at).rgb,base,lit);
        #ifdef FLESH
          // Light passes through skin a little: it is reddest right beside the shade.
          base*=mix(vec3(1.),vec3(1.,.93,.915),.7*smoothstep(.27,.33,facing)*(1.-smoothstep(.34,.5,facing)));
        #endif
        #ifdef HALO
          // The light on the hair is a picture around a ball in the head. It turns to whoever
          // looks and leans towards them, and grain in the strands breaks it up.
          vec3 middle=(viewMatrix*vec4(ball.xyz,1.)).xyz,upright=normalize(mat3(viewMatrix)*crown);
          vec3 here=seen-middle,across=here-max(dot(eye,here),0.)*eye;
          vec3 hit=across+sqrt(max(ball.w*ball.w-dot(across,across),0.))*eye;
          vec3 aside=normalize(cross(upright,-middle)),leaning=normalize(mix(upright,cross(aside,upright),haloLook.x));
          vec3 way2=vec3(dot(hit,aside),dot(hit,leaning),dot(hit,cross(aside,leaning)));
          way2.xz*=.9+.2*texture2D(halo,at2).g;
          way2=normalize(way2);
          base+=texture2D(halo,vec2(way2.x,-way2.z)/(1.+max(way2.y,-.3))*.5+.5).r*haloLook.y*step(.5,at2.y)*step(-.3,way2.y);
        #endif
        base=max(vec3(0.),mix(vec3(dot(base,vec3(.299,.587,.114))),base,1.07));
        float edge=1.-abs(dot(n,eye));
        vec3 colour=base*light+rim*mix(vec3(.22),base*1.05,.6)*smoothstep(.5,.86,edge)*smoothstep(-.25,.6,dot(n,vec3(-.55,.55,.1)))*known.y;
        #ifdef MIRROR
          // Metal takes from its own colour and gives back the stage in it, all of it at a flat angle.
          // The light from behind flares up where it meets the surface just right.
          float metal=max(known.z-.2,0.)*.625,flat5=pow(edge,5.);
          vec3 back=mix(vec3(.04),base*base,metal),seen2=mirrored(eye,n)*min(1.,max(light.r,max(light.g,light.b)));
          back+=(.85-back)*flat5;
          vec3 flare=rim*rim*pow(max(dot(n,normalize(vec3(-.55,.55,.1)*1.27+eye)),0.),90.)*6.;
          colour=mix(colour,sqrt(colour*colour*(1.-metal)+back*(seen2*seen2+flare)),smoothstep(.06,.18,known.z));
        #endif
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
        colour+=mirrored(eye,n)*part*shine*min(1.,max(light.r,max(light.g,light.b)));
      #endif
      #ifdef GLOW
        colour=mix(colour,base,step(.5,part));
      #endif
      #ifdef LINE
        #if defined(RICH)
          colour=paint.rgb*paint.rgb*ink*light;
        #else
          colour=ink*light;
        #endif
      #endif
      #ifdef SHEER
        gl_FragColor=vec4(min(colour,vec3(1.)),paint.a);
      #else
        gl_FragColor=vec4(min(colour,vec3(1.)),1.);
      #endif
    }`;

  // ---- On the floor: a mirrored figure from the same moving mesh. stage-show.js draws them all
  // into a picture of their own, which lies on the boards.
  const FLOOR = `
    #include <common>
    #include <skinning_pars_vertex>
    varying vec2 at;varying float high;
    uniform float deck;
    void main(){
      at=uv;
      #include <skinbase_vertex>
      #include <begin_vertex>
      #include <skinning_vertex>
      high=max(0.,transformed.y-deck);
      gl_Position=projectionMatrix*viewMatrix*vec4(transformed.x,deck-high,transformed.z,1.);
    }`;
  const IMAGE = `
    varying vec2 at;varying float high;
    uniform sampler2D map;uniform vec3 light;uniform float strength;
    void main(){
      vec4 paint=texture2D(map,at);
      #ifdef CUT
        if(paint.a<.5)discard;
      #endif
      // Boards, not glass: the picture is clear at the feet and gone at the shoulders.
      #ifdef SHEER
        paint.rgb*=paint.a;
      #else
        paint.a=1.;
      #endif
      gl_FragColor=vec4(paint.rgb*light*strength*exp(-high*1.9),paint.a);
    }`;

  // Every corner of a hard edge has a way out of its own, and a line drawn along them would break
  // there. The game sends the corners that share a place out together, along the middle of their ways.
  function rounded(position, normal) {
    const ways = new Float32Array(normal.length), first = new Uint32Array(normal.length / 3), found = new Map(), whole = v => Math.round(v * 1e4) + 65536;
    for (let i = 0, k = 0; k < normal.length; i++, k += 3) {
      const place = (whole(position[k]) * 131072 + whole(position[k + 1])) * 131072 + whole(position[k + 2]);
      if (!found.has(place)) found.set(place, k);
      const one = first[i] = found.get(place);
      for (let c = 0; c < 3; c++) ways[one + c] += normal[k + c];
    }
    for (let i = 0, k = 0; k < normal.length; i++, k += 3) {
      const one = first[i], long = Math.hypot(ways[one], ways[one + 1], ways[one + 2]);
      if (one !== k) for (let c = 0; c < 3; c++) ways[k + c] = ways[one + c]; // Already as long as it should be.
      else if (long > .001) for (let c = 0; c < 3; c++) ways[k + c] /= long;
      else for (let c = 0; c < 3; c++) ways[k + c] = normal[k + c]; // Two sides that face away from each other.
    }
    return ways;
  }

  class Dancer {
    constructor(about, buffer, picture, dance, parts, root, fixed, changes = 0) {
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
      this.drapes = about.cloth && this.drape(about.cloth);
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
        deck:{value:1}, strength:{value:.3}, ball:{value:new T.Vector4()}};
      this.floor = []; // The mirrored figure.
      this.meshes = [];
      this.wardrobe = []; // What is worn only before or only after a change: [which change, side, material].
      this.disposables = [this.skeleton];
      const read = ([start, size], Type) => new Type(buffer, start, size);
      for (const mesh of about.meshes) {
        const g = new T.BufferGeometry(), set = (name, view, size) => g.setAttribute(name, new T.BufferAttribute(view, size));
        set('position', mesh.face ? read(mesh.position, Float32Array).slice() : read(mesh.position, Float32Array), 3);
        set('normal', read(mesh.normal, Float32Array), 3);
        set('uv', read(mesh.uv, Float32Array), 2);
        if (mesh.uv2) set('uv2', read(mesh.uv2, Float32Array), 2);
        const wide = p => p.line && p.prism?.edge;
        set('skinIndex', read(mesh.joints, Uint16Array), 4);
        set('skinWeight', read(mesh.weights, Float32Array), 4);
        const index = new Uint16Array(mesh.parts.reduce((sum, p) => sum + p.index[1], 0));
        let start = 0;
        mesh.parts.forEach((p, i) => { index.set(read(p.index, Uint16Array), start); g.addGroup(start, p.index[1], i); start += p.index[1]; });
        g.setIndex(new T.BufferAttribute(index, 1));
        let round = null; // The same points, with the way their line goes out instead of the way they face.
        if (mesh.parts.some(wide)) {
          round = new T.BufferGeometry();
          for (const [name, attribute] of Object.entries(g.attributes)) round.setAttribute(name, attribute);
          round.setAttribute('normal', new T.BufferAttribute(rounded(g.attributes.position.array, g.attributes.normal.array), 3));
          round.setIndex(g.index);
          round.groups = g.groups;
          this.disposables.push(round);
        }
        // Cloth that swings up shows its inside. Without one the outline behind it would be seen.
        // Where the game says a dress has a lining of its own, each layer has one side.
        const both = p => !p.single && (p.double || p.kind === 'cloth' && !p.cut && !p.sheer);
        // Thin cloth lets through what lies behind it: first its inside is drawn, then its outside over that.
        const material = (p, line, inside) => {
          if (line && !p.line) return new T.MeshBasicMaterial({visible:false});
          const defines = {EDGE:p.kind === 'face' ? '.08' : '.25', SOFT:p.kind === 'face' ? '.4' : '.2'};
          if (p.kind === 'face') defines.FACE = 1;
          if (p.cut) defines.CUT = 1;
          if (p.sheer) defines.SHEER = 1;
          if (both(p)) defines.DOUBLE = 1;
          if (p.kind === 'eye') defines.EYE = 1;
          const own = {map:{value:picture(p.map)}, shadeColour:{value:new T.Vector3(...p.shade)}};
          if (p.rich) { defines.RICH = 1; own.gloss = {value:picture(p.rich[0])}; own.places = {value:picture(p.rich[1])}; own.sharp = {value:p.rich[2]}; }
          if (p.prism) {
            const {of, dark, where, halo, mirror} = p.prism;
            defines.PRISM = 1;
            [defines.EDGE, defines.SOFT] = {hair:['-.12', '.14'], cloth:['.36', '.07'], skin:['.26', '.08']}[of] || ['.08', '.1'];
            if (of !== 'hair' && of !== 'cloth') defines.FLESH = 1;
            own.dark = {value:picture(dark)};
            if (where) { defines.WHERE = 1; own.where2 = {value:picture(where)}; }
            if (where && mirror && !line) { defines.MIRROR = 1; own.around = {value:picture(mirror)}; }
            if (halo && mesh.uv2 && !line) { defines.HALO = 1; own.halo = {value:picture(halo.picture)}; own.haloLook = {value:new T.Vector2(halo.tilt, halo.bright)}; this.halo = halo; }
          }
          if (line && wide(p)) {
            defines.WIDE = (p.prism.edge.wide / .0006).toFixed(3);
            if (p.prism.edge.mask) { defines.MASKED = 1; own.mask = {value:picture(p.prism.edge.mask)}; }
          }
          if (line) { defines.LINE = 1; own.ink = {value:new T.Vector3(...(p.line !== true ? p.line : p.rich ? [.62, .55, .58] : [.353, .235, .118]))}; }
          else {
            if (p.glow) defines.GLOW = 1;
            if (p.shine) { defines.SHINE = 1; own.around = {value:picture(p.shine[0])}; own.shine = {value:p.shine[1]}; }
            if (p.sheen && mesh.uv2) { defines.SHEEN = 1; own.sheen = {value:picture(p.sheen[0])}; own.sheenWay = {value:new T.Vector4(...p.sheen.slice(1))}; }
          }
          return new T.ShaderMaterial({vertexShader:VERTEX, fragmentShader:FRAGMENT, defines, skinning:true, side:line || inside ? T.BackSide : both(p) && !p.sheer ? T.DoubleSide : T.FrontSide, transparent:!!p.sheer,
            uniforms:{...this.uniforms, ...own}});
        };
        for (const [line, inside] of [[false, false], [true, false], [false, true]]) {
          if (line && !mesh.parts.some(p => p.line) || inside && !mesh.parts.some(p => p.sheer && both(p))) continue;
          const materials = mesh.parts.map(p => inside && !(p.sheer && both(p)) ? new T.MeshBasicMaterial({visible:false}) : material(p, line, inside)), drawn = new T.SkinnedMesh(line && round || g, materials);
          mesh.parts.forEach((p, i) => { if (p.worn && materials[i].visible) this.wardrobe.push([...p.worn, materials[i]]); });
          drawn.name = about.id + ' · ' + mesh.name + (line ? ' · outline' : inside ? ' · inside' : '');
          drawn.bind(this.skeleton, new T.Matrix4());
          drawn.frustumCulled = false;
          if (line) drawn.renderOrder = 1;
          if (inside) drawn.renderOrder = -1;
          root.add(drawn);
          this.meshes.push(drawn);
          this.disposables.push(...materials);
        }
        const image = mesh.parts.map(p => new T.ShaderMaterial({vertexShader:FLOOR, fragmentShader:IMAGE, skinning:true, side:T.DoubleSide, defines:p.cut ? {CUT:1} : p.sheer ? {SHEER:1} : {},
          ...(p.sheer ? {transparent:true, depthWrite:false, blending:T.CustomBlending, blendSrc:T.OneFactor, blendDst:T.OneMinusSrcAlphaFactor} : {}), uniforms:{...this.uniforms, map:{value:picture(p.map)}}}));
        mesh.parts.forEach((p, i) => { if (p.worn) this.wardrobe.push([...p.worn, image[i]]); });
        const mirrored = new T.SkinnedMesh(g, image);
        mirrored.name = about.id + ' · ' + mesh.name + ' · mirror';
        mirrored.bind(this.skeleton, new T.Matrix4());
        mirrored.frustumCulled = false;
        this.floor.push(mirrored);
        this.disposables.push(...image);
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
      this.sides = [];
      for (let i = 0; i < changes; i++) this.wear(i, 0);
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
      if (this.drapes) this.flow(dt, reset);
      if (this.ropes) this.hang(dt, reset);
      else this.swing(dt, reset);
      this.time = time;
      this.write(s);
      const nod = mul(this.turn[this.head], inv(this.rests[this.head].q), [0, 0, 0, 1]);
      this.uniforms.front.value.set(...rot(nod, [0, 0, 1], [0, 0, 0]));
      this.uniforms.crown.value.set(...rot(nod, [0, 1, 0], [0, 0, 0]));
      if (this.halo) {
        const ball = rot(nod, this.halo.at.map((v, k) => v - this.rests[this.head].p[k]), [0, 0, 0]).map((v, k) => (v + this.place[this.head][k]) * s);
        this.uniforms.ball.value.set(...ball, this.halo.radius * s);
      }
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
      const {turn, place, parent, rest, shift, rests} = this;
      const shapes = this.hitShapes ||= [...new Set(this.springs.flatMap(s => s.hits))];
      const where = this.hitBalls ||= new Map(shapes.map(shape => [shape, {centre:[0, 0, 0], way:[0, 0, 0], half:0}]));
      for (let n = 0; n < shapes.length; n++) {
        const shape = shapes[n], ball = where.get(shape), {centre, way} = ball;
        if (shape.kind === 'Bridge') {
          const a = place[shape.i], b = place[shape.end];
          for (let k = 0; k < 3; k++) V1[k] = b[k] - a[k];
          const long = hyp(V1);
          for (let k = 0; k < 3; k++) { centre[k] = (a[k] + b[k]) / 2; way[k] = V1[k] / long; }
          ball.half = long / 2;
        } else {
          const q = turn[shape.i], c = place[shape.i];
          rot(q, shape.offset, centre);
          for (let k = 0; k < 3; k++) centre[k] = centre[k] + c[k];
          way[0] = way[1] = way[2] = 0;
          way[shape.axis] = 1;
          rot(q, way, way);
          ball.half = shape.length / 2;
        }
      }
      // A skirt or coat over bare legs: each strip stays on its own outer side of the legs. That
      // side goes with a leg: what hangs in front of it lies on top once the thigh is raised.
      const lifts = this.lifts ||= new Map();
      const hip = parent[this.thighs[0]], coat = !this.sheet && hip != null;
      if (coat) {
        mul(turn[hip], turnBack(rests[hip].q, Q1), COAT);
        for (const i of this.thighs) {
          let lift = lifts.get(i);
          if (!lift) lifts.set(i, lift = [0, 0, 0, 1]);
          rot(turnBack(rests[i].q, Q1), DOWN, V1);
          mul(between(rot(COAT, DOWN, V2), rot(turn[i], V1, V3), BQ), COAT, lift);
        }
      }
      const order = this.looseOrder, sprung = this.looseSprings ||= order.map(i => this.sprung.get(i));
      do {
        for (let n = 0; n < order.length; n++) {
          const i = order[n], p = parent[i], start = place[i], from = place[p], s = sprung[n], own = turn[i];
          mul(turn[p], rest[i], HOME);
          rot(turn[p], shift[i], ARM);
          for (let k = 0; k < 3; k++) start[k] = from[k] + ARM[k];
          if (!s) { own[0] = HOME[0]; own[1] = HOME[1]; own[2] = HOME[2]; own[3] = HOME[3]; continue; }
          rot(HOME, s.toward, STILL);
          const length = s.length;
          if (!s.now || reset && steps === 30) {
            const now = s.now ||= [0, 0, 0];
            for (let k = 0; k < 3; k++) s.before[k] = now[k] = start[k] + STILL[k] * length;
            s.from = null;
          }
          if (s.free) {
            mul(between(STILL, this.sway(s, start, STILL, HOME, where, steps > 0), BQ), HOME, own);
            continue;
          }
          const now = s.now, before = s.before;
          if (steps > 0) {
            for (let k = 0; k < 3; k++) TIP[k] = now[k] + (now[k] - before[k]) * (1 - s.drag) + STILL[k] * s.stiff * 1.7;
            TIP[1] -= .002;
            for (let k = 0; k < 3; k++) before[k] = now[k];
          } else for (let k = 0; k < 3; k++) TIP[k] = now[k];
          for (let round = 0; round < 2; round++) {
            for (let k = 0; k < 3; k++) WAY[k] = TIP[k] - start[k];
            norm(WAY);
            const dot = WAY[0] * STILL[0] + WAY[1] * STILL[1] + WAY[2] * STILL[2];
            if (dot < s.limit) rot(part(between(STILL, WAY, BQ), s.angle / Math.max(.001, Math.acos(Math.max(-1, Math.min(1, dot))))), STILL, WAY);
            for (let k = 0; k < 3; k++) TIP[k] = start[k] + WAY[k] * length;
            if (round) break;
            const hits = s.hits, layers = s.skirt ? 2 : 1;
            for (let h = 0; h < hits.length; h++) {
              const hit = hits[h], ball = where.get(hit), centre = ball.centre, along = ball.way, half = ball.half;
              // Cloth has another skirt under it: keep clear of that as well, also half way up.
              for (let layer = 0; layer < layers; layer++) {
                const share = s.skirt && !layer ? .6 : 1, thick = s.skirt && layer ? 1 : .6;
                let spot = TIP;
                if (share !== 1) { spot = SPOT; for (let k = 0; k < 3; k++) SPOT[k] = start[k] + (TIP[k] - start[k]) * share; }
                const t = half ? Math.max(-half, Math.min(half, (spot[0] - centre[0]) * along[0] + (spot[1] - centre[1]) * along[1] + (spot[2] - centre[2]) * along[2])) : 0;
                for (let k = 0; k < 3; k++) AWAY[k] = spot[k] - centre[k] - along[k] * t;
                const far = hyp(AWAY), need = hit.radius + s.radius * thick;
                if (coat && s.skirt && this.outer(s).includes(hit.i)) {
                  rot(lifts.get(hit.i), s.out, OUT);
                  const lean = OUT[0] * along[0] + OUT[1] * along[1] + OUT[2] * along[2];
                  for (let k = 0; k < 3; k++) FLAT[k] = OUT[k] - along[k] * lean;
                  const size = hyp(FLAT);
                  if (size > .4) {
                    const depth = (AWAY[0] * FLAT[0] + AWAY[1] * FLAT[1] + AWAY[2] * FLAT[2]) / size, wide = Math.sqrt(Math.max(0, far * far - depth * depth));
                    // Broad and flat: between two strips the cloth is straight, and a leg may be right there.
                    const lack = wide < need * WIDE ? need * Math.sqrt(1 - (wide / need / WIDE) ** 4) - depth : 0;
                    if (lack > 0) for (let k = 0; k < 3; k++) TIP[k] = TIP[k] + FLAT[k] / size * lack / share;
                    continue;
                  }
                }
                if (far < need && far > 1e-5) for (let k = 0; k < 3; k++) TIP[k] = TIP[k] + AWAY[k] / far * (need - far) / share;
              }
            }
          }
          if (s.skirt && this.sheet) {
            // Between the legs the skirt below is stretched into one sheet. Stay outside it.
            const {across, ahead, legs} = this.sheet, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
            const side = s.side ||= dot(rot(rests[i].q, s.toward, [0, 0, 0]), [0, 0, 1]) * length + rests[i].p[2] > .02 ? 1 : -1, panel = this.sheet[side];
            for (let l = 0; l < 2; l++) {
              const top = legs[l][0], knee = legs[l][1], end = l ? E1 : E0;
              for (let k = 0; k < 3; k++) { LEG[k] = knee[k] - top[k]; V1[k] = TIP[k] - top[k]; }
              const u = Math.max(0, Math.min(1, dot(V1, LEG) / dot(LEG, LEG)));
              for (let k = 0; k < 3; k++) end[k] = top[k] + LEG[k] * u;
            }
            for (let k = 0; k < 3; k++) { ACROSS[k] = E0[k] - E1[k]; V1[k] = TIP[k] - E1[k]; }
            const u = dot(V1, ACROSS) / Math.max(1e-4, dot(ACROSS, ACROSS));
            let edge = -Infinity;
            if (u > 0 && u < 1) {
              for (let k = 0; k < 3; k++) V1[k] = E1[k] + ACROSS[k] * u;
              edge = side * dot(V1, ahead) + .125;
            }
            if (panel) for (let k = 0; k < 3; k++) FROM[k] = TIP[k] - panel.at[k];
            if (panel && Math.abs(dot(FROM, across)) < .11) edge = Math.max(edge, side * (dot(panel.at, ahead) + panel.slope * Math.max(0, dot(FROM, panel.down))) + .03);
            const lack = edge - side * dot(TIP, ahead);
            if (lack > 0 && lack < .3) {
              for (let k = 0; k < 3; k++) TIP[k] = TIP[k] + ahead[k] * lack * side;
              for (let k = 0; k < 3; k++) WAY[k] = TIP[k] - start[k];
              norm(WAY);
              for (let k = 0; k < 3; k++) TIP[k] = start[k] + WAY[k] * length;
            }
          }
          for (let k = 0; k < 3; k++) now[k] = TIP[k];
          mul(between(STILL, WAY, BQ), HOME, own);
        }
        steps--;
      } while (steps > 0);
    }

    // Hair, ribbons and the like by all that the game says about them: how far a tip is carried along when
    // its bone moves, a weight of its own, and how far it may turn to each side.
    // The way it gives back is only good until the next call.
    sway(s, start, still, home, where, moves) {
      const now = s.now, before = s.before, length = s.length, tip = S_TIP, way = S_WAY;
      if (moves) {
        if (s.from) for (let k = 0; k < 3; k++) S_CARRIED[k] = (start[k] - s.from[k]) * s.follow;
        else S_CARRIED[0] = S_CARRIED[1] = S_CARRIED[2] = 0;
        for (let k = 0; k < 3; k++) tip[k] = now[k] + S_CARRIED[k] + (now[k] - before[k]) * (1 - s.drag) + still[k] * s.stiff;
        tip[1] += s.gravity;
        for (let k = 0; k < 3; k++) before[k] = now[k] + S_CARRIED[k];
        s.from = s.fromKept ||= [0, 0, 0];
        for (let k = 0; k < 3; k++) s.from[k] = start[k];
      } else for (let k = 0; k < 3; k++) tip[k] = now[k];
      for (let k = 0; k < 3; k++) way[k] = tip[k] - start[k];
      norm(way);
      for (let k = 0; k < 3; k++) tip[k] = start[k] + way[k] * length;
      const hits = s.hits;
      for (let round = s.twice ? 2 : 1; round; round--) for (let h = 0; h < hits.length; h++) {
        const hit = hits[h], ball = where.get(hit), centre = ball.centre, along = ball.way, half = ball.half;
        for (let k = 0; k < 3; k++) S_FROM[k] = tip[k] - centre[k];
        const t = S_FROM[0] * along[0] + S_FROM[1] * along[1] + S_FROM[2] * along[2], u = Math.max(-half, Math.min(half, t));
        for (let k = 0; k < 3; k++) S_AWAY[k] = S_FROM[k] - along[k] * u;
        const far = hyp(S_AWAY), need = hit.radius + s.radius;
        if (far >= need || far < 1e-5) continue;
        for (let k = 0; k < 3; k++) tip[k] = tip[k] + S_AWAY[k] / far * (need - far);
        for (let k = 0; k < 3; k++) way[k] = tip[k] - start[k];
        norm(way);
        for (let k = 0; k < 3; k++) tip[k] = start[k] + way[k] * length;
      }
      if (s.range) {
        // Bones point along x. The angles are those about y and z from the pose at rest, and count the other way round here.
        const rest = s.zero ||= [Math.atan2(s.toward[2], s.toward[0]), Math.asin(Math.max(-1, Math.min(1, -s.toward[1])))], range = s.range;
        rot(turnBack(home, S_Q), way, S_V);
        const now0 = Math.atan2(S_V[2], S_V[0]), now1 = Math.asin(Math.max(-1, Math.min(1, -S_V[1])));
        const a = rest[0] + Math.max(range[0] * Math.PI / 180, Math.min(range[1] * Math.PI / 180, now0 - rest[0]));
        const b = rest[1] + Math.max(range[2] * Math.PI / 180, Math.min(range[3] * Math.PI / 180, now1 - rest[1]));
        if (Math.abs(a - now0) + Math.abs(b - now1) > 1e-6) {
          S_GOAL[0] = Math.cos(b) * Math.cos(a); S_GOAL[1] = -Math.sin(b); S_GOAL[2] = Math.cos(b) * Math.sin(a);
          rot(home, S_GOAL, way);
          for (let k = 0; k < 3; k++) tip[k] = start[k] + way[k] * length;
        }
      }
      for (let k = 0; k < 3; k++) now[k] = tip[k];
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
          weight:locks && !s.gravity ? WEIGHT : 0, falls:locks ? FALL : 0, hits:s.hits.map(k => [k, locks && bodies[k].radius >= WALL && !hair.has(names.get(bodies[k].bone))]), now:null, speed:[0, 0, 0],
          worn:s.worn, off:false, carried:s.carried || 0, open:s.cone ? Math.cos(s.cone * Math.PI / 180) : -1, angle:(s.cone || 0) * Math.PI / 180, from:null});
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
      const {at, bodies} = this.ropes, {turn, place, parent, rest, shift, rests} = this;
      const balls = this.ropes.balls ||= bodies.map(b => ({from:[0, 0, 0], line:[0, 0, 0], long:0, radius:b.radius}));
      for (let n = 0; n < bodies.length; n++) {
        const b = bodies[n], ball = balls[n], {from, line} = ball, q = turn[b.i], c = place[b.i];
        rot(q, b.from, from);
        rot(q, b.to, line);
        for (let k = 0; k < 3; k++) { from[k] = from[k] + c[k]; line[k] = line[k] + c[k] - from[k]; }
        ball.long = line[0] ** 2 + line[1] ** 2 + line[2] ** 2;
      }
      const ease = (v, a, b) => { const u = Math.max(0, Math.min(1, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
      const upright = ease(rot(mul(turn[this.head], turnBack(rests[this.head].q, Q1), Q2), UP, V1)[1], .6, .95);
      const order = this.looseOrder, springs = this.ropes.loose ||= order.map(i => at.get(i));
      do {
        for (let n = 0; n < order.length; n++) {
          const i = order[n], p = parent[i], start = place[i], above = place[p], s = springs[n], own = turn[i];
          mul(turn[p], rest[i], HOME);
          rot(turn[p], shift[i], ARM);
          for (let k = 0; k < 3; k++) start[k] = above[k] + ARM[k];
          if (!s || s.off) { own[0] = HOME[0]; own[1] = HOME[1]; own[2] = HOME[2]; own[3] = HOME[3]; continue; }
          rot(HOME, s.toward, STILL);
          const length = s.length, speed = s.speed;
          if (!s.now || reset && steps === 30) {
            const now = s.now ||= [0, 0, 0];
            for (let k = 0; k < 3; k++) { now[k] = start[k] + STILL[k] * length; speed[k] = 0; }
            s.from = null;
          }
          const now = s.now;
          if (s.carried && steps > 0) {
            if (s.from) for (let k = 0; k < 3; k++) now[k] += (start[k] - s.from[k]) * s.carried;
            s.from = s.fromKept ||= [0, 0, 0];
            for (let k = 0; k < 3; k++) s.from[k] = start[k];
          }
          for (let k = 0; k < 3; k++) WAY[k] = now[k] - start[k];
          if (steps > 0) {
            // The weight is held up in the pose the hair was drawn in, and pulls in any other.
            if (s.weight) { V2[0] = 0; V2[1] = s.weight; V2[2] = 0; rot(mul(HOME, turnBack(rests[i].q, Q1), Q2), V2, V1); }
            else V1[0] = V1[1] = V1[2] = 0;
            let push = s.stiff;
            if (s.falls) {
              V3[0] = WAY[0]; V3[1] = WAY[1]; V3[2] = WAY[2];
              norm(V3);
              push *= 1 + s.falls * Math.min(1, 1 - (V3[0] * STILL[0] + V3[1] * STILL[1] + V3[2] * STILL[2]));
            }
            for (let k = 0; k < 3; k++) WAY[k] = WAY[k] + speed[k] * s.keep + (STILL[k] + V1[k] - (k === 1 ? s.weight : 0)) * push - (k === 1 ? s.gravity : 0);
          }
          norm(WAY);
          const hits = s.hits;
          for (let h = 0; h < hits.length; h++) {
            const ball = balls[hits[h][0]], wall = hits[h][1], {from, line, long, radius} = ball;
            for (let k = 0; k < 3; k++) TIP[k] = start[k] + WAY[k] * length - from[k];
            const t = long > 1e-8 ? Math.max(0, Math.min(1, (TIP[0] * line[0] + TIP[1] * line[1] + TIP[2] * line[2]) / long)) : 0;
            for (let k = 0; k < 3; k++) AWAY[k] = TIP[k] - line[k] * t;
            const far = hyp(AWAY), wide = radius + s.radius;
            if (far >= wide || far < 1e-5) continue;
            const firm = wall ? upright * (1 - ease(wide - far, DEEP * .4, DEEP)) : 1;
            for (let k = 0; k < 3; k++) WAY[k] = WAY[k] * length + AWAY[k] / far * firm * (wide - far);
            norm(WAY);
          }
          if (s.open > -1) {
            const dot = WAY[0] * STILL[0] + WAY[1] * STILL[1] + WAY[2] * STILL[2];
            if (dot < s.open) rot(part(between(STILL, WAY, BQ), s.angle / Math.max(.001, Math.acos(Math.max(-1, dot)))), STILL, WAY);
          }
          for (let k = 0; k < 3; k++) TIP[k] = start[k] + WAY[k] * length;
          if (steps > 0) {
            for (let k = 0; k < 3; k++) V1[k] = TIP[k] - now[k];
            const size = hyp(V1);
            if (size > FAST) for (let k = 0; k < 3; k++) speed[k] = V1[k] * FAST / size;
            else for (let k = 0; k < 3; k++) speed[k] = V1[k];
          }
          for (let k = 0; k < 3; k++) now[k] = TIP[k];
          mul(between(STILL, WAY, BQ), HOME, own);
        }
        steps--;
      } while (steps > 0);
    }

    // ---- Thin cloth, with the numbers and the rules of the game's own component. Its manual
    // (magicasoft.jp, MagicaCloth 2) says what each number means: ninety small steps a second in which
    // every point keeps its speed, falls, is turned back to its shape, keeps its distance to those beside
    // it, stays out of the round parts of the body, and never goes further back than its pose. The manual
    // leaves open in which order, and which way a body pushes. Here that is away from it as seen from where
    // the point was a step before, the usual way (Müller, Position Based Dynamics), so nothing slips through.
    drape({sheets, bodies}) {
      const {names, rests, parent} = this, knee = i => this.order.find(k => parent[k] === i && this.about.bones[k][0].startsWith('HIZA'));
      const from = (a, b) => rests[a].p.map((v, k) => v - rests[b].p[k]), frame = () => ({q:[0, 0, 0, 1], p:[0, 0, 0]});
      this.legLines ||= this.thighs.map(i => norm(from(knee(i), i)));
      return {bodies:bodies.map(b => ({i:names.get(b.bone), from:b.from, line:b.to.map((v, k) => v - b.from[k]), long:b.to.reduce((sum, v, k) => sum + (v - b.from[k]) ** 2, 0), wide:b.wide, last:frame(), next:frame(), now:frame(), at:[0, 0, 0], way:[0, 0, 0], at0:[0, 0, 0], way0:[0, 0, 0], turned:[0, 0, 0, 1]})),
        sheets:sheets.map(g => {
          const points = [], rows = g.chains.map(chain => chain.map((name, row) => {
            const n = points.length, i = names.get(name), root = row ? n - row : n, up = row ? n - 1 : -1, top = names.get(chain[0]);
            const own = row ? points[root] : null, spot = kind => ({q:own ? own[kind].q : [0, 0, 0, 1], p:[0, 0, 0]});
            points.push({i, root, up, by:parent[top], arm:from(i, row ? top : parent[top]), edge:row ? from(i, points[up].i) : null, long:row ? hyp(from(i, points[up].i)) : 0, far:hyp(from(i, top)), reach:row ? points[up].reach + hyp(from(i, points[up].i)) : 0,
              deep:g.depth[n], wide:g.wide[n], damp:g.damp[n], stiff:g.stiff?.[n] || 0, limit:g.limit ? g.limit[n] * Math.PI / 180 : 9, behind:g.stop?.behind[n], out:g.stop?.out[n],
              last:spot('last'), next:spot('next'), pose:spot('pose'), was:[0, 0, 0], now:[0, 0, 0], start:[0, 0, 0], speed:[0, 0, 0], line:[0, 0, 0, 1], swing:[0, 0, 0, 1], end:row === chain.length - 1, touched:false});
            return n;
          }));
          // Every point is tied to the ones above and beside it; four of them make two triangles.
          const links = [], tie = (a, b, tight, edge) => { if (a != null && b != null && a !== b) links.push({a, b, tight, edge, rest:hyp(from(points[a].i, points[b].i)), long:0}); };
          points.forEach((p, n) => { if (p.up >= 0) tie(p.up, n, g.tight[n], true); });
          if (g.joined) {
            const triangles = [], count = rows.length;
            rows.forEach((row, c) => {
              const next = c + 1 < count ? rows[c + 1] : g.joined === 2 && count > 2 ? rows[0] : [];
              row.forEach((n, k) => {
                tie(n, next[k], g.tight[n], true);
                if (k) { triangles.push([row[k - 1], n, next[k - 1]], [n, next[k], next[k - 1]]); tie(n, next[k - 1], g.tight[n]); }
              });
            });
            // The angle between two triangles is kept by the distance of their far corners.
            const sides = new Map();
            for (const t of triangles) if (t.every(n => n != null)) t.forEach((far, k) => {
              const key = [t[(k + 1) % 3], t[(k + 2) % 3]].sort((a, b) => a - b).join();
              if (sides.has(key)) tie(sides.get(key), far, g.bend); else sides.set(key, far);
            });
          }
          const kept = new Set(points.map(p => p.i)), tails = this.order.filter(i => !kept.has(i) && kept.has(parent[i]) && kept.add(i));
          return {...g, points, rows, links, ties:links.filter(l => l.edge), tails, frame:{last:frame(), next:frame(), pose:frame()}, off:false, fresh:true};
        })};
    }

    // Where a sheet would hang if it were stiff. A thigh that swings towards a strand takes it along.
    stiffly(sheet) {
      const {turn, place, rests, thighs, hip} = this, {points, legs} = sheet, lean = legs && thighs.map((i, n) => {
        const body = mul(turn[hip], inv(rests[hip].q), [0, 0, 0, 1]), before = rot(body, this.legLines[n], [0, 0, 0]), after = rot(mul(turn[i], inv(rests[i].q), [0, 0, 0, 1]), this.legLines[n], [0, 0, 0]);
        const dot = before[0] * after[0] + before[1] * after[1] + before[2] * after[2], way = after.map((v, k) => v - before[k] * dot), size = hyp(way);
        return {body, swing:between(before, after), way:way.map(v => v / (size || 1)), size};
      });
      const middle = sheet.frame.next, count = sheet.rows.length;
      middle.p[0] = middle.p[1] = middle.p[2] = 0;
      sheet.rows.forEach((row, c) => {
        const top = points[row[0]], {by} = top, held = mul(turn[by], inv(rests[by].q), [0, 0, 0, 1]);
        rot(held, top.arm, C1);
        for (let k = 0; k < 3; k++) { top.next.p[k] = place[by][k] + C1[k]; middle.p[k] += top.next.p[k] / count; }
        if (!c) for (let k = 0; k < 4; k++) middle.q[k] = held[k];
        if (legs) {
          const [a, b] = lean.map(({body, way, size}, n) => {
            const to = rot(body, legs.ways[c][n], [0, 0, 0]), there = hyp(to);
            if (!there || size < 1e-3) return [0, 0];
            const angle = Math.acos(Math.max(-1, Math.min(1, (way[0] * to[0] + way[1] * to[1] + way[2] * to[2]) / there))) * 180 / Math.PI;
            const share = legs.weight * Math.max(0, Math.min(1, (legs.to - angle) / (legs.to - legs.from)));
            return [share, share * size];
          }), sum = a[1] + b[1];
          if (sum > 1e-5) {
            const [one, two] = lean, other = b[1] / sum, both = mul(part(mul(two.swing, inv(one.swing), [0, 0, 0, 1]), other), one.swing, [0, 0, 0, 1]);
            mul(part(both, a[0] * (1 - other) + b[0] * other), held.slice(), held);
          }
        }
        for (const n of row) {
          const p = points[n], {next} = p;
          if (p === top) { for (let k = 0; k < 4; k++) next.q[k] = held[k]; continue; }
          rot(held, p.arm, C1);
          for (let k = 0; k < 3; k++) next.p[k] = top.next.p[k] + C1[k];
        }
      });
      for (const l of sheet.links) {
        const a = points[l.a].next.p, b = points[l.b].next.p;
        l.long = l.rest * (1 - sheet.pose) + Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * sheet.pose;
      }
    }

    flow(dt, reset) {
      const {turn, place, rests} = this, {sheets, bodies} = this.drapes;
      const steps = reset ? 30 : dt > 1e-4 ? Math.max(1, Math.min(3, Math.round(dt * 90))) : 0, h = reset ? 1 / 90 : Math.min(dt, .1) / steps, per = h * 90;
      const same = (a, b) => { for (let k = 0; k < 4; k++) a.q[k] = b.q[k]; for (let k = 0; k < 3; k++) a.p[k] = b.p[k]; };
      const mix = (o, a, b, u) => { // Between two pictures.
        const sign = a.q[0] * b.q[0] + a.q[1] * b.q[1] + a.q[2] * b.q[2] + a.q[3] * b.q[3] < 0 ? -1 : 1;
        for (let k = 0; k < 4; k++) o.q[k] = a.q[k] * (1 - u) + b.q[k] * u * sign;
        for (let k = 0; k < 3; k++) o.p[k] = a.p[k] * (1 - u) + b.p[k] * u;
        norm(o.q);
      };
      // After a jump in the song nobody knows where the cloth was. It begins as it hangs on a figure
      // that stands straight, whose limbs then go to where they are now and push it aside.
      const {hip} = this, lean = mul(turn[hip], inv(rests[hip].q), [0, 0, 0, 1]);
      const upright = (o, i) => { mul(lean, rests[i].q, o.q); rot(lean, rests[i].p.map((v, k) => v - rests[hip].p[k]), o.p); for (let k = 0; k < 3; k++) o.p[k] += place[hip][k]; };
      for (const b of bodies) {
        same(b.last, b.next);
        for (let k = 0; k < 4; k++) b.next.q[k] = turn[b.i][k];
        for (let k = 0; k < 3; k++) b.next.p[k] = place[b.i][k];
        if (reset) {
          upright(b.last, b.i); same(b.now, b.last);
          rot(b.now.q, b.from, b.at);
          rot(b.now.q, b.line, b.way);
          for (let k = 0; k < 3; k++) b.at[k] = b.at[k] + b.now.p[k];
        }
      }
      const worn = this.drapes.worn ||= [];
      worn.length = 0;
      for (const sheet of sheets) {
        if (sheet.off) continue;
        worn.push(sheet);
        const all = [sheet.frame, ...sheet.points];
        for (const p of all) same(p.last, p.next);
        this.stiffly(sheet);
        if (reset || sheet.fresh) for (const p of all) {
          same(p.last, p.next);
          if (reset && p.now) { upright(p.last, p.i); for (let k = 0; k < 4; k++) p.last.q[k] = lean[k]; }
          same(p.pose, p.last);
          if (p.now) for (let k = 0; k < 3; k++) { p.now[k] = p.was[k] = p.last.p[k]; p.speed[k] = 0; }
        }
        sheet.fresh = false;
      }
      for (let n = 1; n <= steps; n++) {
        for (const b of bodies) {
          const {q, p} = b.now, before = turnBack(q, Q1);
          for (let k = 0; k < 3; k++) { b.at0[k] = b.at[k]; b.way0[k] = b.way[k]; }
          mix(b.now, b.last, b.next, n / steps);
          mul(q, before, b.turned);
          rot(q, b.from, b.at);
          rot(q, b.line, b.way);
          for (let k = 0; k < 3; k++) b.at[k] = b.at[k] + p[k];
        }
        for (const sheet of worn) {
          this.inertia(sheet, n / steps, h, mix);
          this.settle(sheet, h, per);
        }
      }
      // Bones turn half way between the cloth above and below them.
      for (const {points, tails, turn:[first, rest]} of worn) {
        this.lines({points});
        for (let n = 0; n < points.length; n++) {
          const p = points[n], next = p.end ? null : points[n + 1].swing;
          if (next) mul(part(next, p.up < 0 ? first : rest), p.line, CQ); else for (let k = 0; k < 4; k++) CQ[k] = p.line[k];
          mul(CQ, rests[p.i].q, turn[p.i]);
          for (let k = 0; k < 3; k++) place[p.i][k] = p.now[k];
        }
        for (const i of tails) {
          const by = this.parent[i];
          mul(turn[by], this.rest[i], turn[i]);
          rot(turn[by], this.shift[i], C1);
          for (let k = 0; k < 3; k++) place[i][k] = place[by][k] + C1[k];
        }
      }
    }

    // One step of a sheet begins: it is held somewhere else, and its points go on as fast as they were.
    // Near the root, and where the body is too fast, they are carried along instead.
    inertia({points, frame, carried:[local, most, mostTurn, deep], gravity, falloff, fast}, u, h, mix) {
      const middle = frame.pose, old = C1, turned = this.drapes.turned ||= [0, 0, 0, 1];
      for (let k = 0; k < 3; k++) old[k] = middle.p[k];
      const before = turnBack(middle.q, Q1);
      mix(middle, frame.last, frame.next, u);
      for (const p of points) {
        if (p.up < 0) mix(p.pose, p.last, p.next, u);
        else for (let k = 0, {pose, last, next} = p; k < 3; k++) pose.p[k] = last.p[k] * (1 - u) + next.p[k] * u;
      }
      mul(middle.q, before, turned);
      const move = Math.hypot(middle.p[0] - old[0], middle.p[1] - old[1], middle.p[2] - old[2]) / h, spin = 2 * Math.acos(Math.min(1, Math.abs(turned[3]))) * 180 / Math.PI / h;
      const free = local * (most && move > most ? most / move : 1), freeTurn = local * (mostTurn && spin > mostTurn ? mostTurn / spin : 1);
      // Hanging as it was made, some cloth has no weight; it gets it as it is tilted.
      rot(middle.q, UP, C2);
      const pull = gravity * (1 - falloff * Math.max(0, C2[1])) * h;
      for (const p of points) {
        const {now, was, speed, start} = p;
        if (p.up < 0) { for (let k = 0; k < 3; k++) { was[k] = now[k]; now[k] = p.pose.p[k]; } continue; }
        const loose = 1 - deep * (1 - p.deep), a = 1 - free * loose, b = 1 - freeTurn * loose, keep = (1 - p.damp) ** (h * 90);
        for (let k = 0; k < 3; k++) C3[k] = now[k] - old[k];
        rot(turned, C3, C4);
        for (let k = 0; k < 3; k++) { was[k] = now[k]; start[k] = now[k] + (middle.p[k] - old[k]) * a + (C4[k] - C3[k]) * b; speed[k] = speed[k] * keep; }
        speed[1] -= pull;
        const size = len(speed), slow = fast && size > fast ? fast / size : 1;
        for (let k = 0; k < 3; k++) now[k] = start[k] + speed[k] * slow * h;
      }
    }

    // Which way every bone of a sheet points now, from the root on: line is how far the bones above
    // have turned altogether, swing what the last one adds.
    lines({points}) {
      for (const p of points) {
        if (p.up < 0) { for (let k = 0; k < 4; k++) p.line[k] = p.pose.q[k]; continue; }
        const up = points[p.up];
        rot(up.line, p.edge, C1);
        for (let k = 0; k < 3; k++) C2[k] = p.now[k] - up.now[k];
        mul(between(norm(C1), norm(C2), p.swing), up.line, p.line);
      }
    }

    settle(sheet, h, per) {
      const {points, ties, hits, stop, tether, firm = 1, calm = 0, drop = 0} = sheet, {bodies} = this.drapes, share = v => v >= 1 ? 1 : 1 - (1 - v) ** per;
      // It may bunch up only so far towards its root, and never gets further from it than it is long.
      for (const p of points) {
        if (p.up < 0) continue;
        const root = points[p.root].now;
        for (let k = 0; k < 3; k++) C1[k] = p.now[k] - root[k];
        const far = len(C1), to = Math.max(p.far * (1 - tether), Math.min(p.reach, far));
        if (far > 1e-5 && to !== far) for (let k = 0; k < 3; k++) p.now[k] += C1[k] / far * (to - far);
      }
      this.keepLong(sheet, share);
      // Each bone turns back towards its shape on the one above, and bends only so far from it.
      for (const p of points) {
        if (p.up < 0) { for (let k = 0; k < 4; k++) p.line[k] = p.pose.q[k]; continue; }
        const up = points[p.up];
        norm(rot(up.line, p.edge, C1));
        for (let k = 0; k < 3; k++) C2[k] = C3[k] = p.now[k] - up.now[k];
        const long = len(C2), swing = between(C1, norm(C2), p.swing), angle = 2 * Math.acos(Math.min(1, Math.abs(swing[3])));
        let to = angle * (1 - share(p.stiff * (1 - drop * Math.max(0, C2[1]))));
        if (to > p.limit) to = p.limit + (to - p.limit) * (1 - share(firm));
        if (angle > 1e-4 && to < angle) {
          const q = part(swing, to / angle);
          rot(q, C1, C2);
          for (let k = 0; k < 3; k++) { const by = C2[k] * long - C3[k]; p.now[k] += by; p.start[k] += by * calm; }
          for (let k = 0; k < 4; k++) swing[k] = q[k];
        }
        mul(swing, up.line, p.line);
      }
      for (const p of points) p.touched = false;
      // Pushed aside it would be drawn out, so both take turns.
      for (let round = 0; round < 2 && hits.length; round++) {
        if (round) this.keepLong(sheet, share);
        for (const n of hits) {
          if (sheet.edges) for (const l of ties) this.pushEdge(bodies[n], points[l.a], points[l.b]);
          else for (const p of points) if (p.up >= 0) this.pushPoint(bodies[n], p);
        }
      }
      for (const p of points) {
        if (p.up < 0) continue;
        if (stop) { // Never into a large ball that lies right behind its pose.
          const {pose, out, behind, now} = p;
          rot(pose.q, out, C1);
          for (let k = 0; k < 3; k++) C2[k] = now[k] - pose.p[k] + C1[k] * (behind + stop.radius);
          const far = len(C2);
          if (far < stop.radius) for (let k = 0; k < 3; k++) now[k] += C2[k] * (stop.radius / far - 1) * share(stop.firm);
        }
        const keep = p.touched ? 1 - sheet.grip : 1;
        for (let k = 0; k < 3; k++) p.speed[k] = (p.now[k] - p.start[k]) / h * keep;
      }
    }

    // Points keep the distance they were made with.
    keepLong({points, links}, share) {
      for (const {a, b, tight, long} of links) {
        const one = points[a], two = points[b], held = (one.up < 0 ? 0 : 1) + (two.up < 0 ? 0 : 1);
        if (!held) continue;
        for (let k = 0; k < 3; k++) C1[k] = two.now[k] - one.now[k];
        const far = len(C1), much = far > 1e-6 ? (far - long) / far / held * share(tight) : 0;
        if (one.up >= 0) for (let k = 0; k < 3; k++) one.now[k] += C1[k] * much;
        if (two.up >= 0) for (let k = 0; k < 3; k++) two.now[k] -= C1[k] * much;
      }
    }

    // A point of cloth out of a round part of the body, away from where it was beside it a step ago.
    pushPoint({at, way, at0, way0, long, wide, turned}, p) {
      const t = besides(p.now, at, way, long, C1), room = wide[0] + (wide[1] - wide[0]) * t + p.wide;
      if (C1[0] * C1[0] + C1[1] * C1[1] + C1[2] * C1[2] >= room * room) return;
      besides(p.was, at0, way0, long, C2);
      const far = len(C2);
      if (far < 1e-5) return;
      rot(turned, C2, C3);
      const by = room / far - (C1[0] * C3[0] + C1[1] * C3[1] + C1[2] * C3[2]) / far / far;
      for (let k = 0; k < 3; k++) p.now[k] += C3[k] * by;
      p.touched = true;
    }

    // The same for the line between two points.
    pushEdge({at, way, at0, way0, long, wide, turned}, a, b) {
      // Far off, there is nothing to work out.
      const p = a.now, q = b.now, reach = Math.max(wide[0], wide[1]) + Math.max(a.wide, b.wide), half = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2;
      for (let k = 0; k < 3; k++) C1[k] = (p[k] + q[k]) / 2;
      besides(C1, at, way, long, C2);
      if (C2[0] * C2[0] + C2[1] * C2[1] + C2[2] * C2[2] > 2 * reach * reach + half / 2) return;
      nearest(p, q, at, way, long, C3);
      const s = NEAR[0], room = wide[0] + (wide[1] - wide[0]) * NEAR[1] + a.wide + (b.wide - a.wide) * s;
      if (C3[0] * C3[0] + C3[1] * C3[1] + C3[2] * C3[2] >= room * room) return;
      nearest(a.was, b.was, at0, way0, long, C4);
      const far = len(C4);
      if (far < 1e-5) return;
      rot(turned, C4, C5);
      const by = (room - (C3[0] * C5[0] + C3[1] * C5[1] + C3[2] * C5[2]) / far) / far / ((1 - s) * (1 - s) + s * s);
      if (a.up >= 0 && s < 1) { for (let k = 0; k < 3; k++) p[k] += C5[k] * by * (1 - s); a.touched = true; }
      if (b.up >= 0 && s > 0) { for (let k = 0; k < 3; k++) q[k] += C5[k] * by * s; b.touched = true; }
    }

    // Which hair and clothes are on: side 0 before that change, 1 after it, null for both at once.
    // What is off costs nothing, and its strands hang at rest again when it is put on.
    wear(change, side) {
      if (this.sides[change] === side) return;
      this.sides[change] = side;
      for (const [of, when, material] of this.wardrobe) if (of === change) material.visible = side === null || when === side;
      for (const sheet of this.drapes?.sheets || []) if (sheet.worn?.[0] === change) { sheet.off = side !== null && sheet.worn[1] !== side; sheet.fresh = true; }
      for (const s of this.ropes?.springs || []) if (s.worn?.[0] === change) { s.off = side !== null && s.worn[1] !== side; s.now = null; }
    }

    // look: expression number, shut: eyes closed, vowel: -1 or the shape sung now, or how far each one is on its way.
    express(look, shut, vowel, dt) {
      if (!this.face) return;
      const goal = this.about.looks[look]?.[shut ? 1 : 0] || {}, shape = this.shape, sung = Array.isArray(vowel) && vowel.some(v => v > 0) && vowel;
      let changed = false;
      for (let k = 0; k < shape.length; k++) {
        const target = k < this.mouths && sung ? sung[k] || 0 : k < this.mouths && vowel >= 0 ? (k === vowel ? (k === 1 ? .77 : 1) : 0) : goal[k] || 0;
        const pace = dt / (k < this.mouths ? sung ? .05 : .11 : .1);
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
      for (const mesh of [...this.meshes, ...this.floor]) mesh.parent?.remove(mesh);
      for (const thing of this.disposables) thing.dispose();
    }
  }

  // version goes into every address, so a new export is never mixed with an old one.
  // Shows whose files were made small by scripts/show_squeeze.py. What comes out is laid out as in the others.
  const unfold = v => v & 1 ? -(v + 1 >> 1) : v >> 1;
  function openModel(packed, {size, parts}) {
    const from = new Uint8Array(packed), out = new ArrayBuffer(size);
    let at = 0;
    for (const [start, count, columns, step] of parts) {
      const to = step ? new Float32Array(out, start, count) : new Uint16Array(out, start, count), rows = count / columns;
      for (let c = 0, i = at; c < columns; c++) for (let r = 0, k = c, sum = 0; r < rows; r++, k += columns, i++) {
        sum = sum + unfold(from[i] | from[i + count] << 8) << 16 >> 16;
        to[k] = step ? sum * step : sum;
      }
      at += count * 2;
    }
    return out;
  }
  async function openDance(packed, frames, bones, {members, block, fine, place, kept}) {
    const from = new Uint8Array(packed), count = frames / members, blocks = Math.ceil((count - 1) / block);
    const moves = new Float32Array(frames * 7), turns = new Int16Array(frames * bones * 4), line = new Float32Array((blocks * block + 1) * 4);
    let code = 0, at = members * bones * blocks, since = performance.now();
    for (let m = 0; m < members; m++) for (let c = 0; c < 7; c++) for (let f = 0, pace = 0, sum = 0; f < count; f++, at++) {
      pace = pace + unfold(from[at] | from[at + frames * 7] << 8) << 16 >> 16;
      sum = sum + pace << 16 >> 16;
      moves[(m * count + f) * 7 + c] = sum / place;
    }
    at += frames * 7;
    for (let m = 0; m < members; m++) for (let b = 0; b < bones; b++, code += blocks) {
      if (performance.now() - since > 30) { await new Promise(done => setTimeout(done)); since = performance.now(); } // Not all at once: the page goes on meanwhile.
      for (let c = 0; c < 4; c++) {
        let pace = 0, sum = 0, last = 0, seen = 0;
        const next = () => {
          pace = pace + unfold(from[at] | from[at + kept] << 8) << 16 >> 16;
          at++;
          return sum = sum + pace << 16 >> 16;
        };
        line[c] = last = next();
        for (let k = 0; k < blocks; k++) {
          // What was left out lies on the line between its neighbours, also across the edge of a block.
          const step = 1 << from[code + k];
          for (let f = step; f <= block; f += step) {
            const now = next();
            for (let i = 1; i <= step; i++) line[(seen + i) * 4 + c] = last + (now - last) * i / step;
            seen += step;
            last = now;
          }
        }
      }
      for (let f = 0; f < count; f++) {
        const i = f * 4, to = ((m * count + f) * bones + b) * 4, by = 32767 / Math.hypot(line[i], line[i + 1], line[i + 2], line[i + 3]);
        for (let c = 0; c < 4; c++) turns[to + c] = Math.round(line[i + c] * by);
      }
    }
    return {moves, turns};
  }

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
    const {frames, bones, fps, things, pack} = show.dance;
    const dance = {frames, bones, fps, ...(pack ? await openDance(data, frames, bones.length, pack)
      : {moves:new Float32Array(data, 0, frames * 7), turns:new Int16Array(data, frames * 28, frames * bones.length * 4)})};
    if (things) {
      const start = frames * (28 + bones.length * 8), count = things.frames * things.names.length;
      dance.things = {...things, grips:new Float32Array(data, start, count * 3), turns:new Int16Array(data, start + count * 12, count * 4)};
    }
    const dancers = members.map(([about, buffer], i) => new Dancer(about, about.pack ? openModel(buffer, about.pack) : buffer, picture, dance, show.parts?.[i] || [[0, 0]], root, show.fixed && show.length, show.changes?.length));
    const dispose = () => { dancers.forEach(d => d.dispose()); pictures.forEach(map => map.dispose()); };
    try { await Promise.all(waiting); } catch (error) { dispose(); throw error; }
    if (signal?.aborted) { dispose(); throw new DOMException('Aborted', 'AbortError'); }
    return {dancers, dispose};
  };
})();
