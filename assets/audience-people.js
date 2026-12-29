// People for the crowd area, brought from another game on this machine like the
// characters (assets/local-models/crowd). They stand where the simple figures
// stand, with the same sticks and colours, and take their place while the
// player wears a character. Without the files nothing changes.
window.createAudiencePeople = function (T, audience, root) {
  'use strict';
  const V = (...p) => new T.Vector3(...p), Q = () => new T.Quaternion(), UP = V(0, 1, 0);
  const crowd = audience.userData.avatars, {heldStickMaterial, stickGlowMaterial, stickGeometry} = window.__sticks;
  const random = (i, salt) => { const x = Math.sin((i + 1) * 127.1 + salt * 311.7) * 43758.5453; return x - Math.floor(x); };
  const TALL = 1.8; // Their average height, like the simple figures'. The player is about 2 m tall.

  // ---- Movements -----------------------------------------------------------
  // As in the game: everybody does the same motion at the same time, some with one stick and some with two, each in one
  // of two versions. It is eight beats long, with a swing on every beat, and was made for 120 BPM. The swings go back
  // less than in the game, or the light of the whole crowd flickers.
  //   up to 179 BPM   as fast as the song. The faster, the calmer the body, as its fast bouncing looks like twitching.
  //                   An arm with a stick keeps nearly all of its swing: from 120 to 165 it gives up a
  //                   tenth, with a stick in both hands nothing
  //   from 180 on     at half speed, a swing on every second beat, as the game does with fast songs, with the body as
  //                   calm as at about 100 BPM
  const BODY = [[80, .9], [100, .6], [140, .2], [165, .1]]; // How much of the body's motion is left at which BPM.
  const DOUBLE = 1.4; // Two sticks swing wider at every tempo. Their tips go as far as in the game then, but not as far back.
  const BEATS = 8;
  function choose(version, bpm, two) {
    const motion = data.motions[(two ? 'd' : 's') + version];
    // The body moves against the arms. The less it does, the further they would reach, so they give up a third as much.
    const sized = (slow, body, arms = 1) => ({motion, slow, body, arms:arms * (two ? DOUBLE : 1) * (1 - .31 * (1 - body))});
    if (bpm >= 179.5) return sized(2, .55);
    const over = (from, to) => Math.min(1, Math.max(0, (bpm - from) / (to - from)));
    const body = BODY.reduce((size, [to, next], k) => k ? size + (next - BODY[k - 1][1]) * over(BODY[k - 1][0], to) : next, 1);
    return sized(1, body, two ? 1 : 1 - .1 * over(120, 165));
  }
  // The beat of the motion at a beat of the song. "lag" is how far behind the beat its swings come to the front.
  const timeOf = ({motion, slow}, beat) => beat / slow + motion.lag;

  // ---- Light ---------------------------------------------------------------
  // Folds and shades are painted in, so the pictures are shown as they are and lit softly: an even dim light, the
  // stage from the front, and the coloured lamps from both sides, paler than they are, or skin turns blue and red.
  const lamps = {dim:{value:new T.Color(.238, .227, .282)}, stage:{value:new T.Color()}, left:{value:new T.Color()}, right:{value:new T.Color()}};
  const LIGHT = `uniform vec3 dim,stage,left,right;
    vec3 crowdLight(vec3 N,vec3 eye,float z){
      float front=dot(N,vec3(0.,.42,-.908)),far=1./(1.+.035*max(0.,z)*max(0.,z)),edge=pow(1.-clamp(dot(N,eye),0.,1.),3.);
      vec3 light=dim+stage*far*smoothstep(-.25,.45,front);
      light+=left*far*(smoothstep(-.1,.8,dot(N,vec3(-.8,.35,-.49)))+edge*(1.-smoothstep(-.5,.3,N.x)));
      light+=right*far*(smoothstep(-.1,.8,dot(N,vec3(.8,.35,-.49)))+edge*smoothstep(-.3,.5,N.x));
      return min(light,1.05);
    }`;
  const bones = {bones:{value:null}, cells:{value:new T.Vector2()}};
  const cloth = map => new T.ShaderMaterial({
    uniforms:{map:{value:map}, ...bones, ...lamps},
    vertexShader:`uniform highp sampler2D bones;uniform vec2 cells;
      attribute vec4 skinIndex,skinWeight;attribute float stance;
      varying vec2 at;varying vec3 n,p;
      vec4 row(float k){
        vec4 x=(skinIndex*3.+k+.5)/cells.x;float y=(stance+.5)/cells.y;
        return texture2D(bones,vec2(x.x,y))*skinWeight.x+texture2D(bones,vec2(x.y,y))*skinWeight.y
          +texture2D(bones,vec2(x.z,y))*skinWeight.z+texture2D(bones,vec2(x.w,y))*skinWeight.w;
      }
      void main(){
        vec4 a=row(0.),b=row(1.),c=row(2.),v=vec4(position,1.);
        at=uv;
        n=mat3(instanceMatrix)*vec3(dot(a.xyz,normal),dot(b.xyz,normal),dot(c.xyz,normal));
        p=(instanceMatrix*vec4(dot(a,v),dot(b,v),dot(c,v),1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`uniform sampler2D map;varying vec2 at;varying vec3 n,p;${LIGHT}
      void main(){
        gl_FragColor=vec4(texture2D(map,at).rgb*crowdLight(normalize(n),normalize(cameraPosition-p),p.z),1.);
      }`
  });
  const grey = new T.Color();
  let lights = [], looked = -1e9;
  function readLamps(scene, now) {
    if (now - looked > 2000) { // A stage show brings lamps of its own.
      looked = now;
      lights = [];
      scene.traverse(x => { if (x.isPointLight) lights.push(x); });
    }
    for (const side of ['stage', 'left', 'right']) lamps[side].value.setScalar(0);
    for (const {visible, position:{x}, color, intensity} of lights) {
      if (visible) lamps[x < -1.5 ? 'left' : x > 1.5 ? 'right' : 'stage'].value.add(grey.copy(color).multiplyScalar(intensity));
    }
    for (const [side, share, colourful] of [['stage', .128, .35], ['left', .114, .6], ['right', .114, .6]]) {
      const c = lamps[side].value;
      c.lerp(grey.setScalar(c.r * .3 + c.g * .5 + c.b * .2), 1 - colourful).multiplyScalar(share);
    }
  }

  // ---- Sticks --------------------------------------------------------------
  // The player's own stick with fewer corners and without the glittering film, and its glow a little weaker and
  // smaller. All of them are two draw calls, one for sticks and one for glows, which share places and colours.
  const SHAPE = [[0,-.088,0],[.0125,-.0802,0],[.0176,-.0667,0],[.0193,-.0533,0],[.0169,-.0174,0],[.0171,.0096,0],[.0201,.044,0],
    [.0212,.0507,1],[.0212,.0507,1],[.0212,.0733,1],[.0212,.0733,1],[.0191,.0785,1.4],
    [.0191,.0785,2],[.0191,.194,2.45],[.0191,.3093,2.9],[.0191,.3093,1.4],[.02,.3099,1.25],[.02,.312,1],[.02,.312,1],[0,.3131,1]];
  const LONG = .38, GRIP = .182; // From the middle of the fist to the middle of the mesh.
  function swap(text, pairs) {
    for (const [from, to] of pairs) {
      if (text.search(from) < 0) throw new Error('The stick has changed: ' + from);
      text = text.replace(from, () => to);
    }
    return text;
  }
  function makeSticks(count) {
    const material = heldStickMaterial(0xffffff, {fog:false, stencilRef:2}), shade = material.onBeforeCompile;
    material.onBeforeCompile = program => {
      shade(program);
      Object.assign(program.uniforms, lamps);
      program.vertexShader = swap(program.vertexShader, [
        [/stickN=mat3\(instanceMatrix\)\*stickN;/, `stickN=mat3(instanceMatrix)*(stickN/vec3(1.,${(LONG * LONG).toFixed(4)},1.));`],
        [/normalMatrix\*vec3\(0\.,1\.,0\.\)/, 'normalMatrix*(mat3(instanceMatrix)*vec3(0.,1.,0.))']
      ]);
      program.fragmentShader = swap(program.fragmentShader, [
        [/float foil=film[^;]*;/, 'float foil=0.,facet=0.;'], [/float grain=film[^;]*;/, 'float grain=0.;'],
        [/void main\(\) ?\{/, LIGHT + '\nvoid main(){'],
        // Only the tube shines by itself. Handle and ring stand in the light of the people, with a little from the tube beside them.
        [/#include <specularmap_fragment>/, `if(vStickPart<1.5){
          vec3 N=(vec4(normalize(vStickNormal),0.)*viewMatrix).xyz,eye=(vec4(vStickView,0.)*viewMatrix).xyz;
          float beside=smoothstep(.0,.0785,vStickAt.y*${LONG}+.16);
          diffuseColor.rgb*=crowdLight(N,normalize(eye),cameraPosition.z-eye.z)+tint*.22*beside*beside;
        }
        #include <specularmap_fragment>`]
      ]);
    };
    const mesh = new T.InstancedMesh(stickGeometry(SHAPE, 14, y => (y + .03) / LONG - .5), material, count);
    const glow = stickGlowMaterial(0xffffff);
    glow.stencilRef = 2;
    glow.vertexShader = 'varying vec3 vTint;' + swap(glow.vertexShader, [
      [/modelViewMatrix\*vec4\(0\.,1\.,0\.,0\.\)/, 'modelViewMatrix*instanceMatrix*vec4(0.,1.,0.,0.)'],
      [/modelViewMatrix\*vec4\(0\.,0\.,0\.,1\.\)/, 'modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.)'],
      [/vec2\(\.56,\.56\+2\.\*vHalf\)/, 'vec2(.40,.40+2.*vHalf)'], [/void main\(\)\{/, 'void main(){vTint=instanceColor;']
    ]);
    glow.fragmentShader = 'varying vec3 vTint;' + swap(glow.fragmentShader, [
      [/vec4\(tint,[^;]*;/, 'vec4(vTint,.26*exp(-r*r*760.)+.11*max(0.,exp(-r*r*78.)-.045)+.05*exp(-d/.0045));'],
      [/vec2\(\.0222,vHalf\)\+\.0215\)\)-\.0215/, 'vec2(.0191,vHalf)+.0185))-.0185'], [/r=d\+\.0222;/, 'r=d+.0191;'] // The tube is thinner than the player's.
    ]);
    const haze = new T.InstancedMesh(new T.PlaneGeometry(1, 1), glow, count);
    haze.instanceMatrix = mesh.instanceMatrix;
    haze.instanceColor = mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = haze.frustumCulled = false;
    mesh.name = 'Crowd sticks';
    haze.name = 'Crowd stick glow';
    haze.renderOrder = 2;
    return [mesh, haze];
  }

  // ---- The people ----------------------------------------------------------
  let data, bytes, group, sticks, people = [], size = 1, bodies = [], stances = {}, table;
  const view = (at, count, Type = Float32Array) => new Type(bytes, at, count);
  async function load() {
    const get = async (file, how) => { const r = await fetch(root + file, {priority:'low'}); if (!r.ok) throw new Error(file + ' ' + r.status); return r[how](); };
    data = await fetch(root + 'crowd.json', {cache:'no-cache', priority:'low'}).then(r => { if (!r.ok) throw new Error('crowd.json ' + r.status); return r.json(); });
    const v = '?v=' + data.version;
    const [buffer, ...pictures] = await Promise.all([get('crowd.bin' + v, 'arrayBuffer'),
      ...data.people.map(({picture}) => new T.TextureLoader().loadAsync(root + picture + v))]);
    bytes = buffer;
    for (const [name, motion] of Object.entries(data.motions)) {
      motion.swings = name[0] === 'd' ? /Arm|Hand/ : /Right(Arm|ForeArm|Hand)/; // A hand without a stick counts as the body.
      motion.stillData = view(motion.still, data.names.length * 7);
      motion.turnData = view(motion.turnsAt, motion.frames * motion.turns.length * 4, Int16Array);
      motion.moveData = view(motion.movesAt, motion.frames * motion.moves.length * 3);
      motion.middle = middle(motion);
    }
    // With two sticks they hop, and in the middle of a hop nobody can stand still: their legs come to rest like the others'.
    for (const v of [1, 2]) {
      const from = data.motions['s' + v], to = data.motions['d' + v];
      to.turns.forEach((n, k) => { const j = from.turns.indexOf(n); if (LEGS.test(data.names[n]) && j >= 0) to.middle.turns[k] = from.middle.turns[j]; });
      to.moves.forEach((n, k) => { const j = from.moves.indexOf(n); if (j >= 0) to.middle.moves[k] = from.middle.moves[j]; });
    }
    bodies = data.people.map((p, k) => {
      const geometry = new T.BufferGeometry(), put = (name, array, width, whole) => geometry.setAttribute(name, new T.BufferAttribute(array, width, whole));
      put('position', view(p.position, p.n * 3), 3);
      put('normal', view(p.normal, p.n * 4, Int8Array), 4, true);
      put('uv', view(p.uv, p.n * 2), 2);
      put('skinWeight', view(p.weight, p.n * 4, Uint8Array), 4, true);
      put('skinIndex', view(p.bone, p.n * 4, Uint8Array), 4);
      geometry.setIndex(new T.BufferAttribute(view(p.index, p.count, Uint16Array), 1));
      pictures[k].anisotropy = 4;
      return {geometry, material:cloth(pictures[k]), tall:p.tall, count:0};
    });
    group = new T.Group();
    group.name = 'Crowd people';
    group.visible = false;
    people = crowd.points.map(({o}, i) => ({i, o, body:bodies[(i * 3 + Math.floor(i / 8)) % bodies.length], // Neighbours are never the same person.
      two:random(i, 5) < .3, version:random(i, 6) < .5 ? 1 : 2, top:new T.Object3D(), seen:false, tubes:[-1, -1]}));
    size = TALL * people.length / people.reduce((sum, p) => sum + p.o.h * p.body.tall, 0);
    for (const body of bodies) {
      const most = people.filter(p => p.body === body).length;
      body.stance = new T.InstancedBufferAttribute(new Float32Array(most), 1).setUsage(T.DynamicDrawUsage);
      body.geometry.setAttribute('stance', body.stance);
      body.mesh = new T.InstancedMesh(body.geometry, body.material, most);
      body.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      body.mesh.frustumCulled = false;
      group.add(body.mesh);
    }
    for (const name of Object.keys(data.motions)) stances[name] = stance();
    for (const p of people) if (p.o.lf) p.own = Object.assign(stance(), {beside:p.o.lf});
    const all = [...Object.values(stances), ...people.map(p => p.own).filter(Boolean)], wide = all[0].used.length * 3;
    all.forEach((s, row) => { s.row = row; });
    table = new T.DataTexture(new Float32Array(wide * all.length * 4), wide, all.length, T.RGBAFormat, T.FloatType);
    bones.bones.value = table;
    bones.cells.value.set(wide, all.length);
    sticks = makeSticks(people.length * 2);
    group.add(...sticks);
    audience.add(group);
  }
  // Everybody in the same motion has the same bones. They are worked out once for each of the four and go to the graphics
  // card together in one small picture, before anything is drawn. With a picture for each person, sent in between, the card
  // had to stop and start again for everybody. Only the two beside the player, who hold on to them, have bones of their own.
  function stance() {
    // The bones stay out of the scene, so three.js does not work them out a second time.
    const nodes = data.rest.map(rest => {
      const bone = new T.Bone();
      bone.position.fromArray(rest);
      bone.quaternion.fromArray(rest, 3);
      bone.scale.fromArray(rest, 7);
      return bone;
    });
    const top = new T.Object3D();
    nodes.forEach((bone, n) => (nodes[data.parents[n]] || top).add(bone));
    const bone = name => nodes[data.names.indexOf(name)], arm = side => ({upper:bone(side + 'Arm'), fore:bone(side + 'ForeArm'), hand:bone(side + 'Hand'), hold:bone(side + 'Hand_I'),
      right:side === 'Right', parts:[0, 1, 2].map(() => new T.Bone()), turns:[1, 2, 3].map(() => new T.Bone()), at:V(), axis:V()});
    const arms = [arm('Left'), arm('Right')], used = data.bones.map(n => nodes[n]), inverse = data.bind.map(m => new T.Matrix4().fromArray(m));
    for (const [of, by] of [['upper', 'parts'], ['fore', 'turns']]) for (const one of [arms[1], arms[0]]) for (const part of one[by]) { inverse.push(inverse[used.indexOf(one[of])]); used.push(part); }
    return {top, nodes, arms, used, inverse, chest:bone('Spine'), size:{arms:1, body:1}, mix:1, picture:-9};
  }

  const qa = Q(), qb = Q(), va = V(), vb = V();
  // Puts somebody into a moment of a motion, or part of the way there from where they are now.
  function play({nodes}, motion, beat, share = 1) {
    const {frames, turns, turnData:t, moves, moveData:m, stillData:s} = motion, x = ((beat / BEATS) % 1 + 1) % 1 * frames, a = Math.floor(x) % frames, b = (a + 1) % frames, u = x - Math.floor(x);
    for (let n = 0, k = 0; n < nodes.length; n++) {
      if (turns[k] === n) {
        const i = (a * turns.length + k) * 4, j = (b * turns.length + k) * 4, w = 1 - u;
        qa.set(t[i] * w + t[j] * u, t[i + 1] * w + t[j + 1] * u, t[i + 2] * w + t[j + 2] * u, t[i + 3] * w + t[j + 3] * u).normalize();
        k++;
      } else qa.fromArray(s, n * 7 + 3);
      if (share < 1) nodes[n].quaternion.slerp(qa, share); else nodes[n].quaternion.copy(qa);
    }
    moves.forEach((n, k) => {
      va.fromArray(m, (a * moves.length + k) * 3).lerp(vb.fromArray(m, (b * moves.length + k) * 3), u);
      if (share < 1) nodes[n].position.lerp(va, share); else nodes[n].position.copy(va);
    });
  }

  // Where every joint comes to rest when a motion gets smaller: its middle place over the whole motion, and for the legs and
  // hips their place while they stand up straight, or people would stay crouched.
  const LEGS = /Hips|Leg|Foot/, SOLES = V(0, .012, 0); // At their straightest they are a little off the floor.
  function middle({frames, turns, turnData:t, moves, moveData:m}) {
    const all = Array.from({length:frames}, (_, a) => a), high = a => m[a * moves.length * 3 + 1];
    const straight = [...all].sort((a, b) => high(b) - high(a)).slice(0, frames / 4 | 0);
    return {
      turns:turns.map((n, k) => {
        const first = qb.fromArray(t, k * 4).clone(), sum = [0, 0, 0, 0];
        for (const a of LEGS.test(data.names[n]) ? straight : all) {
          const sign = qa.fromArray(t, (a * turns.length + k) * 4).dot(first) < 0 ? -1 : 1;
          qa.toArray().forEach((v, d) => { sum[d] += v * sign; });
        }
        return new T.Quaternion(...sum).normalize();
      }),
      moves:moves.map((_, k) => straight.reduce((sum, a) => sum.add(va.fromArray(m, (a * moves.length + k) * 3)), V()).divideScalar(straight.length).sub(SOLES))
    };
  }
  // Makes the motion somebody is in smaller, by drawing the joints towards their middle place, or wider, away from it. When it swings stays the same.
  function shrink({nodes, size}, {turns, moves, middle, swings}) {
    if (Math.abs(size.arms - 1) < .001 && size.body > .999) return;
    turns.forEach((n, k) => nodes[n].quaternion.slerp(middle.turns[k], 1 - (swings.test(data.names[n]) ? size.arms : size.body)));
    moves.forEach((n, k) => nodes[n].position.lerp(middle.moves[k], 1 - size.body));
  }

  // ---- Arms ------------------------------------------------------------------
  // A raised arm is turned by up to 150 degrees about itself. All of that at the shoulder wrung it to a thread, so three
  // helpers take none, a third and two thirds of the turn, and the mesh hangs on them one after the other. Three more
  // carry the turn of the wrist along the forearm.
  const restOf = {}, rel = Q(), spun = Q(), D = Q(), X = V(1, 0, 0), sized = V();
  function rest(name) {
    if (!restOf[name]) new T.Matrix4().fromArray(data.bind[data.bones.indexOf(data.names.indexOf(name))]).invert().decompose(V(), restOf[name] = Q(), V());
    return restOf[name];
  }
  function spread({chest, arms}) {
    chest.getWorldQuaternion(D).multiply(spun.copy(rest('Spine')).invert());
    for (const {upper, fore, hand, parts, turns, right} of arms) {
      const home = rest(right ? 'RightArm' : 'LeftArm'), middle = -2.1; // About x, the same way for both arms. No arm ever turns half round from here.
      upper.matrixWorld.decompose(at, rel, sized);
      rel.multiply(spun.copy(home).invert()).premultiply(spun.copy(D).invert());
      let angle = 2 * Math.atan2(rel.x, rel.w);
      angle -= Math.round((angle - middle) / (2 * Math.PI)) * 2 * Math.PI;
      parts.forEach((part, k) => {
        spun.setFromAxisAngle(X, angle * (k / 3 - 1)).premultiply(rel).premultiply(D).multiply(home);
        part.matrixWorld.compose(at, spun, sized);
      });
      fore.matrixWorld.decompose(at, rel, sized);
      hand.getWorldQuaternion(spun).multiply(pq.copy(rest(right ? 'RightHand' : 'LeftHand')).invert());
      rel.multiply(pq.copy(rest(right ? 'RightForeArm' : 'LeftForeArm')).invert());
      wq.copy(rel).invert().multiply(spun);
      angle = 2 * Math.atan2(wq.x, wq.w);
      angle -= Math.round(angle / (2 * Math.PI)) * 2 * Math.PI;
      turns.forEach((part, k) => {
        spun.setFromAxisAngle(X, angle * (k + 1) / 3).premultiply(rel).multiply(rest(right ? 'RightForeArm' : 'LeftForeArm'));
        part.matrixWorld.compose(at, spun, sized);
      });
    }
  }
  // An elbow bends one way only. The upper arm turns about itself until the bend fits, and hand and joints stay where they are.
  const u = V(), v = V(), ahead = V(), side = V(), basis = new T.Matrix4(), held = Q();
  function put(bone, world) {
    bone.quaternion.copy(bone.parent.getWorldQuaternion(pq).invert().multiply(world));
    bone.updateMatrixWorld(true);
  }
  function hinge({upper, fore, hand, right}) {
    upper.getWorldPosition(S); fore.getWorldPosition(E); hand.getWorldPosition(W); hand.getWorldQuaternion(held);
    u.subVectors(E, S).normalize();
    v.subVectors(W, E).normalize();
    const upperRest = rest(right ? 'RightArm' : 'LeftArm'), foreRest = rest(right ? 'RightForeArm' : 'LeftForeArm');
    ahead.set(0, 0, 1).applyQuaternion(upper.getWorldQuaternion(turn).multiply(wq.copy(upperRest).invert()));
    const bent = Math.sqrt(Math.max(0, 1 - v.dot(u) ** 2)); // An almost straight arm has no clear bend: it keeps its turn.
    ahead.addScaledVector(u, -ahead.dot(u)).normalize().multiplyScalar(.02 + .5 * (1 - T.MathUtils.smoothstep(bent, .12, .5))).add(v).addScaledVector(u, -v.dot(u)).normalize();
    side.copy(u).multiplyScalar(right ? -1 : 1);
    turn.setFromRotationMatrix(basis.makeBasis(side, vb.crossVectors(ahead, side), ahead));
    put(upper, wq.copy(turn).multiply(upperRest));
    put(fore, wq.setFromUnitVectors(u, v).multiply(turn).multiply(foreRest));
    put(hand, held);
  }

  // ---- The two beside the player, arm in arm or lifting ----------------------
  const S = V(), E = V(), W = V(), way = V(), pole = V(), wanted = V(), turn = Q(), wq = Q(), pq = Q();
  function aim(bone, child, to) {
    bone.getWorldPosition(va);
    child.getWorldPosition(vb).sub(va).normalize();
    turn.setFromUnitVectors(vb, wanted.copy(to).sub(va).normalize());
    bone.getWorldQuaternion(wq).premultiply(turn);
    bone.parent.getWorldQuaternion(pq).invert();
    bone.quaternion.copy(pq.multiply(wq));
    bone.updateMatrixWorld(true);
  }
  const elbow = V(), end = V(), hint = V();
  function reach({upper, fore, hand}, goal, bend, share) {
    upper.getWorldPosition(S); fore.getWorldPosition(E); hand.getWorldPosition(W);
    const a = S.distanceTo(E), b = E.distanceTo(W);
    end.lerpVectors(W, goal, share);
    way.subVectors(end, S);
    const d = Math.max(Math.abs(a - b) + .01, Math.min(way.length(), (a + b) * .995));
    way.normalize();
    const c = (a * a - b * b + d * d) / (2 * d);
    pole.copy(E).sub(S).lerp(bend, share);
    pole.addScaledVector(way, -pole.dot(way)).normalize();
    elbow.copy(S).addScaledVector(way, c).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - c * c)));
    end.copy(S).addScaledVector(way, d);
    aim(upper, fore, elbow);
    aim(fore, hand, end);
  }
  function lean({top, arms, beside}, {share, x, y, z}) {
    const tall = top.scale.x;
    for (const arm of arms) {
      const side = arm.right ? 1 : -1;
      arm.upper.getWorldPosition(S);
      // The arm on the player's side holds on to them, the other one hangs.
      if (side === -beside) reach(arm, wanted.set(x, y, z).clone(), hint.set(side * .1, -.25, .12), share);
      else reach(arm, V(S.x + side * .075, S.y - .455 * tall, S.z - .07), hint.set(side * .05, 0, .12), share);
      hinge(arm);
    }
  }

  // ---- Every picture ---------------------------------------------------------
  const m4 = new T.Matrix4(), axis = V(), at = V(), turned = Q(), long = V(1, LONG, 1);
  const frustum = new T.Frustum(), ball = new T.Sphere(V(), 1.45);
  // Brings a stance to this moment. Another motion, when the song has another speed or a hand gets or loses its stick, is eased into.
  function move(s, version, two, help, passed) {
    const {beat, bpm} = crowd;
    if (s.picture !== picture - 1) s.now = null; // Nobody was in it.
    s.picture = picture;
    if (!s.now || s.two !== two || Math.abs(bpm / s.bpm - 1) > .03) {
      const next = choose(version, bpm, two);
      if (!s.now) { s.mix = 1; s.size = {arms:next.arms, body:next.body}; }
      else if (next.motion !== s.now.motion || next.slow !== s.now.slow) { s.was = s.now; s.mix = 0; }
      s.now = next;
      s.bpm = bpm;
      s.two = two;
    }
    if (s.mix < 1) {
      s.mix = Math.min(1, s.mix + passed / .45);
      play(s, s.was.motion, timeOf(s.was, beat));
      play(s, s.now.motion, timeOf(s.now, beat), s.mix * s.mix * (3 - 2 * s.mix));
    } else play(s, s.now.motion, timeOf(s.now, beat));
    for (const part of ['arms', 'body']) s.size[part] += (s.now[part] - s.size[part]) * Math.min(1, passed * 6);
    shrink(s, s.now.motion);
    if (help) play(s, data.motions.s1, 0, help.share);
    s.top.updateMatrixWorld(true);
    if (help) lean(s, help);
    spread(s);
    s.used.forEach((bone, k) => {
      const m = m4.multiplyMatrices(bone.matrixWorld, s.inverse[k]).elements, to = table.image.data, i = (s.row * table.image.width + k * 3) * 4;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) to[i + r * 4 + c] = m[c * 4 + r];
    });
    // Where a stick runs between the closed fingers. The left hand is the right one turned inside out.
    for (const {hold, right, at, axis} of s.arms) {
      hold.localToWorld(at.fromArray(data.grip.mid).multiplyScalar(right ? 1 : -1));
      axis.fromArray(data.grip.dir).multiplyScalar(right ? -1 : 1).applyQuaternion(hold.getWorldQuaternion(turned)).normalize();
    }
  }
  function hold(k, {at:from, axis:along}, top, person) {
    at.copy(from).applyMatrix4(top);
    axis.copy(along).transformDirection(top);
    sticks[0].setMatrixAt(k, m4.compose(at.addScaledVector(axis, GRIP), turned.setFromUnitVectors(UP, axis), long));
    const colours = crowd.pens.instanceColor.array, to = sticks[0].instanceColor.array, c = person * 3, full = Math.max(colours[c], colours[c + 1], colours[c + 2], .01);
    for (let d = 0; d < 3; d++) to[k * 3 + d] = colours[c + d] / full; // Every tube shines fully.
  }
  function send(attribute, count) {
    if (!count) return;
    attribute.updateRange.count = count * attribute.itemSize;
    attribute.needsUpdate = true;
  }
  let before = 0, picture = 0;
  function draw(scene, camera, renderer) {
    if (!group || !audience.visible || crowd.beat === undefined) return;
    const now = performance.now(), passed = Math.min(.1, Math.max(0, (now - before) / 1000));
    let tubes = 0;
    before = now;
    picture++;
    readLamps(scene, now);
    frustum.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const body of bodies) body.count = 0;
    for (const p of people) {
      const {i, o, top, body} = p, state = crowd.points[i], help = o.help;
      // One in five of the simple figures has no stick. A real fist with nothing in it looks wrong, so here everybody has one,
      // but for the two beside the player while they hold on to them.
      const held = state.held || !o.pen && !(help?.share > .2), two = held && p.two, y = help ? state.jump * help.share : 0;
      ball.center.set(state.x, y + 1.15, state.z);
      p.seen = !crowd.hidden.has(i) && state.jump > -5 && frustum.intersectsSphere(ball);
      p.tubes[0] = p.tubes[1] = -1;
      if (!p.seen) continue;
      const s = p.own || stances[(two ? 'd' : 's') + p.version], to = p.own ? s.top : top;
      to.position.set(state.x, y, state.z);
      to.rotation.set(0, Math.PI + (help?.face || 0), help ? -help.roll : 0, 'YXZ');
      to.scale.setScalar(o.h * size);
      if (!p.own) top.updateMatrix(); // Bones of their own are where they are. Shared ones are taken there.
      if (s.picture !== picture) move(s, p.version, two, help, passed);
      body.mesh.setMatrixAt(body.count, top.matrix);
      body.stance.array[body.count++] = s.row;
      for (const right of [1, 0]) if (right ? held : two) hold(p.tubes[right] = tubes++, s.arms[right], top.matrix, i);
    }
    for (const {mesh, stance, count} of bodies) {
      mesh.count = count;
      mesh.visible = count > 0;
      send(mesh.instanceMatrix, count);
      send(stance, count);
    }
    for (const mesh of sticks) mesh.count = tubes;
    send(sticks[0].instanceMatrix, tubes);
    send(sticks[0].instanceColor, tubes);
    table.needsUpdate = true;
    renderer?.initTexture(table);
  }
  function show(on) {
    if (!group || group.visible === on) return;
    group.visible = on;
    for (const part of [...crowd.original, crowd.pens]) part.visible = !on;
    for (const arm of crowd.helpers) arm.layers.set(on ? 31 : 0); // The simple arms of the two beside the player.
  }
  // For checks: where a joint of somebody is, their stick, bones of their own in one moment of a motion, and a new start.
  function joint(p, name, to) {
    const s = p.own || stances[(p.tubes[0] < 0 ? 's' : 'd') + p.version];
    return s.nodes[data.names.indexOf(name)].getWorldPosition(to).applyMatrix4(p.top.matrix);
  }
  function stick(p, right, to) {
    const k = p.tubes[right];
    if (k >= 0) sticks[0].getMatrixAt(k, to);
    return k >= 0;
  }
  function pose(name, beat, s = stance()) {
    play(s, data.motions[name], beat);
    shrink(s, data.motions[name]);
    s.top.updateMatrixWorld(true);
    spread(s);
    return s;
  }
  return {load, show, draw, joint, stick, pose, restart() { picture++; }, get bodies() { return bodies; }, get motions() { return data?.motions; }, get ready() { return !!group; }, get shown() { return !!group?.visible; }, get people() { return people; }};
};
