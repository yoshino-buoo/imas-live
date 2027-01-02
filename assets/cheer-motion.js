// Retarget local cheers to each avatar. Skeleton and sole IK adapted from fc4abfe.
window.createMotionClips = (() => {
  'use strict';
  const T = window.THREE, {smoothstep, lerp} = T.MathUtils;
  const V = (...args) => new T.Vector3(...args), Q = () => new T.Quaternion();
  const PARENT = {Hips: null, Spine: 'Hips', Spine2: 'Spine', Neck: 'Spine2', Head: 'Neck'};
  for (const s of ['L', 'R']) Object.assign(PARENT, {[s + 'Clav']: 'Spine2', [s + 'Arm']: s + 'Clav', [s + 'ForeArm']: s + 'Arm', [s + 'Hand']: s + 'ForeArm',
    [s + 'UpLeg']: 'Hips', [s + 'Leg']: s + 'UpLeg', [s + 'Foot']: s + 'Leg', [s + 'Toe']: s + 'Foot'});
  const ORDER = Object.keys(PARENT);

  // ---- Joints the imported models lack ---------------------------------------------
  // Waist, neck and collarbones were folded into the chest at the import, toes into the foot. They are given back
  // by where each point of the skin lies. While no file plays they move with the chest, and
  // everything looks as it did.
  const ADDED = ['Spine', 'Neck', ...['L', 'R'].flatMap(s => [s + 'Clav', s + 'ArmTwist', s + 'ForeTwist', s + 'Toe'])];
  const CARRIED = {Spine: 'Spine2', Neck: 'Spine2', LClav: 'Spine2', RClav: 'Spine2', LArmTwist: 'LArm', RArmTwist: 'RArm', LForeTwist: 'LForeArm', RForeTwist: 'RForeArm', LToe: 'LFoot', RToe: 'RFoot'};
  // A model that brings some of them keeps its own, with the weights it has. Returns the ones it
  // lacks, and how far the shoes reach behind and before the ankle, which articulate() measures.
  function complete(rest, neck) {
    const lacks = new Set(ADDED.filter(name => !rest[name]));
    rest.Neck ||= neck.clone();
    // As high as the import of the recordings has it.
    rest.Spine ||= rest.Hips.clone().lerp(rest.Spine2, .30 * (rest.LArm.y - rest.Hips.y) / (rest.Spine2.y - rest.Hips.y));
    for (const s of ['L', 'R']) {
      const arm = rest[s + 'Arm'];
      rest[s + 'Clav'] ||= V(arm.x * .35, arm.y + .012, arm.z);
      rest[s + 'ArmTwist'] = arm.clone();
      rest[s + 'ForeTwist'] = rest[s + 'ForeArm'].clone();
      const foot = rest[s + 'Foot'];
      rest[s + 'Toe'] ||= V(foot.x, foot.y * .25, foot.z + .115 * (rest[s + 'UpLeg'].y - foot.y));
    }
    return {lacks, back: .02, front: rest.LToe.z - rest.LFoot.z + .02};
  }
  function articulate(rest, body, index, part, position, joints, weights) {
    if (/^hair/i.test(part)) return;
    const head = !/^body/i.test(part), {Spine, Spine2, Neck} = rest, {lacks} = body, sum = new Map();
    const wide = Math.abs(rest.LArm.x), high = rest.LArm.y, elbow = Math.abs(rest.LForeArm.x), wrist = Math.abs(rest.LHand.x);
    const add = (joint, weight) => { if (weight > 1e-4) sum.set(joint, (sum.get(joint) || 0) + weight); };
    for (let v = 0; v < position.length / 3; v++) {
      const x = Math.abs(position[3 * v]), y = position[3 * v + 1], side = position[3 * v] > 0 ? 'L' : 'R';
      sum.clear();
      for (let k = 0; k < 4; k++) {
        const joint = joints[4 * v + k];
        let weight = weights[4 * v + k];
        if (!weight) continue;
        if (weight > .6 && y < rest.LFoot.y && (joint === index.LFoot || joint === index.LToe)) {
          const z = position[3 * v + 2] - rest.LFoot.z;
          body.back = Math.max(body.back, -z);
          body.front = Math.max(body.front, z);
        }
        const s = joint === index.LArm || joint === index.LForeArm ? 'L' : 'R';
        if (joint === index.Spine2) {
          const neck = !lacks.has('Neck') ? 0 : weight * smoothstep(y, Neck.y - .028, Neck.y + .03) * (1 - smoothstep(x, .05, .09));
          add(index.Neck, neck);
          weight -= neck;
          if (!head && lacks.has(side + 'Clav')) {
            const clav = weight * smoothstep(x, .3 * wide, .98 * wide) * smoothstep(y, high - .115, high - .02);
            add(index[side + 'Clav'], clav);
            weight -= clav;
          }
          const chest = !lacks.has('Spine') ? 1 : smoothstep(y, Spine.y - .01, Spine2.y + .05);
          add(index.Spine2, weight * chest);
          add(index.Spine, weight * (1 - chest));
        } else if (joint === index[s + 'Arm'] || joint === index[s + 'ForeArm']) {
          const upper = joint === index[s + 'Arm'], twist = upper ? smoothstep(x, lerp(wide, elbow, .1), lerp(wide, elbow, .95)) : smoothstep(x, lerp(elbow, wrist, .05), wrist);
          add(joint, weight * (1 - twist));
          add(index[s + (upper ? 'ArmTwist' : 'ForeTwist')], weight * twist);
        } else if (lacks.has('LToe') && (joint === index.LFoot || joint === index.RFoot)) {
          const foot = joint === index.LFoot ? 'L' : 'R', toe = weight * smoothstep(position[3 * v + 2], rest[foot + 'Toe'].z - .012, rest[foot + 'Toe'].z + .02);
          add(joint, weight - toe);
          add(index[foot + 'Toe'], toe);
        } else add(joint, weight);
      }
      const strongest = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), whole = strongest.reduce((all, [, weight]) => all + weight, 0) || 1;
      for (let k = 0; k < 4; k++) {
        joints[4 * v + k] = strongest[k]?.[0] ?? 0;
        weights[4 * v + k] = (strongest[k]?.[1] ?? 0) / whole;
      }
    }
  }
  // Smooth the supporting pose across the loop, without delaying the accent.
  // Arms use the untouched clip. The window is measured in beats, not frames.
  const supportClips = new WeakMap();
  function raisedSupport(clip) {
    if (supportClips.has(clip)) return supportClips.get(clip);
    const count = clip.count-1, step = Math.round(clip.rate*.10);
    const kernel = [1,4,6,4,1];
    function filter(row, stride) {
      const result = new Float32Array(row.length);
      for (let i=0; i<count; i++) {
        const at = i*stride;
        for (let k=0; k<kernel.length; k++) {
          const from = ((i+(k-2)*step+count)%count)*stride;
          let weight = kernel[k]/16;
          if (stride===4) {
            let dot = 0;
            for (let j=0; j<4; j++) dot += row[at+j]*row[from+j];
            if (dot<0) weight *= -1;
          }
          for (let j=0; j<stride; j++) result[at+j] += weight*row[from+j];
        }
        if (stride===4) {
          const length = Math.hypot(result[at],result[at+1],result[at+2],result[at+3]);
          for (let j=0; j<4; j++) result[at+j] /= length;
        }
      }
      result.set(result.subarray(0,stride),count*stride);
      return result;
    }
    const turns = {...clip.turns};
    for (const key of ORDER) {
      if (!/^[LR](Clav|Arm|ForeArm|Hand)$/.test(key)) turns[key] = filter(turns[key],4);
    }
    const support = {...clip,turns,hips:filter(clip.hips,3),feet:clip.feet.map(row=>filter(row,3))};
    supportClips.set(clip,support);
    return support;
  }

  // ---- Room around the head ---------------------------------------------------------
  // The recorded audience has a small head on wide shoulders. On an idol the same turns
  // bring fists onto the face and lights through the hair. Each model's skull is measured
  // once from the skin that only the head moves: its middle, and half its size.
  function skull(points, rest, joint, position, joints, weights) {
    for (let v = 0; v < position.length / 3; v++) {
      if (position[3 * v + 1] <= rest.Head.y) continue;
      let on = 0;
      for (let k = 0; k < 4; k++) if (joints[4 * v + k] === joint) on += weights[4 * v + k];
      if (on > .97) points.push(position[3 * v], position[3 * v + 1], position[3 * v + 2]);
    }
  }
  function headSize(points) {
    if (points.length < 300) return null;
    // Between these shares of the points, so that a ribbon or a horn does not count.
    const span = (k, low) => {
      const row = Float32Array.from({length: points.length / 3}, (_, i) => points[3 * i + k]).sort();
      return [row[Math.floor(low * (row.length - 1))], row[Math.floor((1 - low) * (row.length - 1))]];
    };
    const [left, right] = span(0, .05), [bottom, top] = span(1, .02), [back, front] = span(2, .05);
    return {c: V(0, (bottom + top) / 2, (back + front) / 2), r: V((right - left) / 2, (top - bottom) / 2, (front - back) / 2)};
  }

  // Which take of the audience lies under a call. Other takes are kept for comparing, with ?base=
  // 快挥 plays the second double-stick take of its movement, feet side by side. The first: ?base=quick:1
  // 裏打ち plays a take that stays out of the head by itself, as recorded. The one used before, ?base=strike:b1,
  // would put fists and lights into the head, so it is struck from before the face instead ('push');
  // with ?strike=arm the recorded stroke goes past the ears and the arm only carries it clear, with
  // ?strike=none it plays as recorded.
  const STRIKE_WAY = new URLSearchParams(location.search).get('strike') || '';
  const BASES = {quick:'2', strike:'a1', ...Object.fromEntries((new URLSearchParams(location.search).get('base') || '').split(',').filter(Boolean).map(pair => pair.split(':')))};

  // The file is fetched with the page, and everything a call needs of it is made ready then:
  // the numbers packed, and what each take is measured for worked out. A first press only plays.
  let library;
  // The game's clips hold thirty moments a second. Every second picture of the sixty is only the
  // middle between its neighbours, so a hand goes along straight pieces with a corner thirty times
  // a second. Here those in-between pictures are put on the curve through the recorded moments
  // (the two before and the two after), which halves the pieces and takes the corners nearly out.
  // `round`: the take ends where it began, so the curve goes on around.
  function curved(row, width, round) {
    const n = row.length/width, from = row.slice(), last = n-1;
    if (n < 5 || last % 2) return row;
    const at = f => round ? ((f % last) + last) % last : f;
    for (let f = 1; f < last; f += 2) {
      const b = at(f-1)*width, c = at(f+1)*width;
      const a = !round && f < 3 ? -1 : at(f-3)*width, d = !round && f+3 > last ? -1 : at(f+3)*width;
      let flipA = 1, flipC = 1, flipD = 1, size = 0;
      if (width === 4) {
        const dot = (i,j) => from[i]*from[j]+from[i+1]*from[j+1]+from[i+2]*from[j+2]+from[i+3]*from[j+3];
        if (a >= 0 && dot(a,b) < 0) flipA = -1;
        if (dot(c,b) < 0) flipC = -1;
        if (d >= 0 && dot(d,c)*flipC < 0) flipD = -1;
      }
      for (let k = 0; k < width; k++) {
        const B = from[b+k], C = flipC*from[c+k];
        // Past an end there is no moment to go by: the piece stays straight there.
        const A = a < 0 ? 2*B-C : flipA*from[a+k], D = d < 0 ? 2*C-B : flipD*from[d+k];
        const v = (9*(B+C)-A-D)/16;
        row[f*width+k] = v;
        size += v*v;
      }
      if (width === 4) { size = Math.sqrt(size) || 1; for (let k = 0; k < 4; k++) row[f*width+k] /= size; }
    }
    return row;
  }
  const ready = fetch('./assets/local-cheers/motions.json')
    .then(r => r.ok ? r.json() : null).then(data => {
      if (!data) return null;
      for (const clip of Object.values(data)) {
        const round = !clip.loop;
        for (const joint in clip.turns) clip.turns[joint] = curved(Float32Array.from(clip.turns[joint]),4,round);
        clip.hips = curved(Float32Array.from(clip.hips),3,round);
        clip.feet = clip.feet.map(row => curved(Float32Array.from(row),3,round));
      }
      library = data;
      for (const [name,clip] of Object.entries(data)) {
        if (name==='single' || name==='double') raisedSupport(clip); else standing(clip);
      }
      return data;
    }).catch(() => null);
  function sample(clip, beat, mirror=false) {
    const t = ((beat % clip.beats + clip.beats) % clip.beats) * clip.rate;
    const i = Math.min(clip.count-2, Math.floor(t));
    return {clip,i,u:t-i,mirror};
  }
  // Phase zero is the accent. Swing and raise play one stroke of their take, the first, by hand
  // and with the beat alike: every one the same. Manual strokes can pause at the top, but always
  // recover on the way down.
  const waveStarts = new WeakMap(), settle = .32;
  function manualWave(states,s,t,start,duration,active) {
    let prev = states[s];
    if (active && prev?.start !== start) {
      // Use the same eased fraction as the renderer's return to idle.
      const lowered = prev ? smoothstep(start-prev.release,0,settle) : 1;
      const prep = .14*lowered;
      const interval = prev && lowered<1 ? start-prev.start : 0;
      // Before the second tap we have no tempo estimate. Cover one beat at 55 BPM.
      const hold = interval>0 ? Math.min(1.5,Math.max(.65,interval*1.35)) : 1.15;
      prev = states[s] = {start,prep,until:start+hold,release:Infinity};
    }
    if (!prev) return null;
    if (!active && t >= prev.until) {
      if (!Number.isFinite(prev.release)) prev.release = t;
      return null;
    }
    const age = Math.max(0,t-prev.start-prev.prep);
    return {raise:false,phase:Math.min(1,age/duration)-.28,prep:prev.prep};
  }
  // A raise that lasts, automatic or held down, goes up and down with the beat: two beats to a
  // stroke, up on one and three. With `stays` it stays up instead, as it always did by hand.
  // A raise by hand comes up at once and waits up there for the beat's stroke to come by, so
  // it joins it without a step. It keeps to the beat until the arm is down again.
  const joined = new WeakMap();
  function hands(e,t,runs,beat,bpm,stays) {
    let joins = joined.get(e);
    if (!joins) joined.set(e,joins={});
    let states = waveStarts.get(e);
    if (!states) waveStarts.set(e,states={});
    const arms = ['L','R'].map((s,n) => {
      const side = n ? 'right' : 'left', wave = n ? e.ur : e.ul;
      if (e['hi'+s] > .04 && e['hi'+s] >= wave) {
        delete states[s];
        // With the beat a raise takes two beats, as long as it was recorded, up on one and three.
        const cycle = beat/2-Math.floor(beat/2+.39), me = joins[s] ||= {on:false,last:cycle};
        if (runs?.has('arm-'+side) && !stays) { me.on = false; return {raise:true, phase:cycle, again:true}; }
        const state = e['hiSt'+s], pace = e['hiK'+s] || 1;
        const age = (t-e['hiT'+s])*pace;
        const held = e['hiKey'+s] && t-e['hiKey'+s] >= .3;
        if (stays) me.on = false;
        else if (!me.on && held && state===1 && age >= .2 && me.last < 0 && cycle >= 0) me.on = true;
        me.last = cycle;
        if (me.on) return {raise:true, phase:cycle, again:true};
        const release = state===2 ? (1-e['hiU'+s])/7.2 : .139+(t-e['hiR'+s])*pace;
        if (stays) {
          // Set to stay up, the arm comes up exactly as a stroke with the beat does, over the
          // same share of two beats, and stops at the top. Let go before it is up, it still
          // gets there first and goes down from the top.
          const rise = .78*60/(bpm || 120), up = Math.min(1,Math.max(0,t-e['hiT'+s])/rise);
          if (state===1 || up<1) return {raise:true,phase:-.39+.39*up};
          const down = t-Math.max(t-Math.max(0,release),e['hiT'+s]+rise);
          return {raise:true,phase:.61*Math.min(1,down/.245)};
        }
        const phase = state===1 ? -.39 + .39*Math.min(1,age/.2)
          : .61*Math.min(1,Math.max(0,release)/.245);
        return {raise:true,phase};
      }
      delete joins[s];
      if (runs?.has('wave-'+side)) {
        delete states[s];
        return wave > .04 ? {raise:false,phase:beat} : null;
      }
      return manualWave(states,s,t,e['swT'+s],e['swD'+s] || .42,wave > .04);
    });
    if (!arms.some(Boolean)) return null;
    return {id:arms.map(a=>a ? a.raise?'high':'low':'rest').join('-'), arms,bpm};
  }

  // The picture of a take that stands nearest to where its hips are on average, both feet down:
  // what trunk and legs come back to when they are asked to move less.
  const stands = new WeakMap();
  function standing(clip) {
    if (!stands.has(clip)) {
      const count = clip.count-1, down = [];
      const low = clip.feet.map(row => { let least = Infinity; for (let i=0; i<count; i++) least = Math.min(least,row[3*i+1]); return least; });
      for (let i=0; i<count; i++) if (clip.feet.every((row,k) => row[3*i+1] < low[k]+.01)) down.push(i);
      const mean = [0,1,2].map(k => down.reduce((sum,i) => sum+clip.hips[3*i+k],0)/down.length);
      let best = down[0], least = Infinity;
      for (const i of down) {
        const off = Math.hypot(clip.hips[3*i]-mean[0],clip.hips[3*i+1]-mean[1],clip.hips[3*i+2]-mean[2]);
        if (off < least) { least = off; best = i; }
      }
      stands.set(clip,{clip,i:best,u:0,mirror:false});
    }
    return stands.get(clip);
  }
  // An asymmetric pulse: lead with the elbow, flick the wrist, then let the
  // hand travel back more slowly. Track the tip separately on the return.
  function pulse(phase, peak, rise, fall) {
    const d = phase-peak+rise;
    const x = d-Math.floor(d)-rise;
    return 1-smoothstep(Math.abs(x),0,x<0 ? rise : fall);
  }
  function get(request) {
    if (!request || !library) return null;
    const {id,beat,arms} = request;
    if (id==='ovation') {
      // The cheer after a song, in seconds since it began: the raise once, then the round of
      // waving again and again, its end led back into its beginning. One light in one hand
      // plays the take recorded with one, turned over for the left.
      const one = request.held===1 || request.held===2, take = library[one ? 'ovation_one' : 'ovation'];
      if (!take) return null;
      const [from,to] = take.loop, at = beat<to ? Math.max(0,beat) : from+(beat-from)%(to-from);
      const still = seconds => { const t = seconds*take.rate, i = Math.min(take.count-2,Math.floor(t)); return {clip:take,i,u:t-i,mirror:request.held===1}; };
      const body = still(at);
      if (at > to-take.join) body.join = {...still(at-(to-from)),share:smoothstep(at,to-take.join,to)};
      return {body,clear:null,change:.22};
    }
    if (!arms) {
      // 裏打ち plays the recorded take whole: beat zero here is the hit, on 2/4.
      const base = library[id+'_'+BASES[id]] ? id+'_'+BASES[id] : id, take = library[base];
      // 快挥 winds up first: beat zero is where the lights are furthest back, and .475 later (windUp in
      // wotagei.js) they are furthest forward. So a single tap swings as well.
      const body = sample(take,beat+{strike:1, strike_a1:.9, hop:1.30, quick:.61, quick_2:.5}[base]);
      // The take keeps its size at any tempo, so legs and trunk get faster and faster. They are
      // whole up to 120 and keep less and less from there to 180, 57 % in the end. Faster songs
      // keep that. The arms keep all of it at any tempo.
      const tempo = Math.min(180,60000/request.beatMs);
      const calm = 1-Math.min(1,120/tempo)**1.386;
      if (calm > .005) Object.assign(body,{rest:standing(take),damping:calm,free:true});
      return {body,clear:id==='strike' ? STRIKE_WAY || (base==='strike' ? 'push' : 'none') : base==='quick_2' ? 'over' : null};
    }
    const both = arms.every(Boolean);
    const source = both ? library.double : library.single;
    const tracks = arms.map((a,n) => {
      if (!a) return null;
      const time = a.raise ? (both ? 1.23 : 1.14)+2*a.phase : (both ? .45 : .33)+2*(a.phase+.03);
      const track = sample(source,time,!both && !n);
      if (a.raise) {
        track.center = sample(source,both ? .90 : .78,track.mirror);
        // With the beat the stroke begins again where it ends, at the chest. The take goes on
        // into its next, slightly different stroke there, so the last of it is led back into
        // its own beginning.
        if (a.again && a.phase > .46) track.join = {...sample(source,time-2,track.mirror),share:smoothstep(a.phase,.46,.61)};
      } else {
        // Release the two wrists a fraction apart, with the same beat accent.
        const delay = both && n===0 ? .022 : 0;
        track.low = {
          elbow:pulse(a.phase-delay,-.065,.25,.59), fore:pulse(a.phase-delay,-.015,.25,.51),
          tip:pulse(a.phase-delay,.045,.24,.45), back:pulse(a.phase-delay,.66,.25,.22)
        };
        // Keep the arm twist of the folded, chest-height pose.
        track.base = sample(source,(both ? .48 : .37)+.16*track.low.elbow,track.mirror);
      }
      return track;
    });
    const lead = arms[1] && (!arms[0] || (arms[1].raise && !arms[0].raise)) ? 1 : 0;
    const body = tracks[lead];
    // Blend local rotations and foot targets, never the two clocks. Averaging
    // times would jump across the clip boundary when one hand starts again.
    if (both && arms[0].raise===arms[1].raise && arms[0].phase!==arms[1].phase)
      body.other = tracks[1];
    if (body.low) {
      // The knees follow the downstroke even for an isolated tap. The original
      // two-beat rise would otherwise continue while the wrists pull back.
      const force = body.other ? (body.low.elbow+body.other.low.elbow)*.5 : body.low.elbow;
      const support = sample(source,(both ? .84 : .74)-.26*force,body.mirror);
      return {body:{...support,force,rest:sample(source,both ? .84 : .74,body.mirror),damping:.69},arms:tracks};
    }
    // Keep the heels low and soften the bounce further as the tempo rises.
    const clip = raisedSupport(source);
    const rest = sample(clip,both ? .82 : .71,body.mirror);
    const damping = lerp(.61,.88,smoothstep(request.bpm ?? 120,120,190));
    return {body:{...body,clip,rest,damping},arms:tracks};
  }
  function create(pose, joints) {
    const at = {}, turn = {}, before = Q(), after = Q(), local = V(), along = V(), offset = V(), scale = V(), half = Q(), swing = Q(), middle = V();
    const offsetQ = Q(), goal = V(), line = V(), bow = V(), newKnee = V(), facingTurn = Q();
    for (const name of joints) { at[name] = V(); turn[name] = Q(); }
    const sticks = [V(), V()], palms = [V(), V()], ankles = [V(), V()];
    const STRAIGHTEST = .9976; // Of the leg from hip to ankle: a knee bent by eight degrees.
    let rest, size, grip, shoes, head;
    function wear(model, large) { rest = model.rest; grip = model.grip; shoes = model.shoes; head = model.head; size = large; }
    function place(name) {
      const m = pose[name];
      m.compose(offset.set(0, 0, 0), turn[name], scale.setScalar(size));
      m.setPosition(offset.copy(at[name]).sub(local.copy(rest[name]).applyMatrix4(m)));
    }
    const mix3 = (row, i, u, out) => out.set(lerp(row[3 * i], row[3 * i + 3], u), lerp(row[3 * i + 1], row[3 * i + 4], u), lerp(row[3 * i + 2], row[3 * i + 5], u));

    const blended = Q(), extra = V();
    function bodyPoint(row,body,out) {
      mix3(row,body.i,body.u,out);
      for (const part of [body.other,body.rest,body.join]) {
        if (part) out.lerp(mix3(row,part.i,part.u,extra),part===body.rest ? body.damping : part===body.join ? part.share : .5);
      }
    }
    // Where the ankles belong. The ball of the foot stands where the performer's does, for legs of
    // this length, and the lowest point of this sole as high as theirs. With other hips, shins and
    // shoes the turns alone would let feet glide or sink, or the body tremble to keep them down.
    // Where a leg is too short for that, the whole body stands lower, so that no leg gets
    // straighter than a performer's ever is.
    function stand(body, root, leg) {
      let lower = 0;
      for (const [n, s] of ['L', 'R'].entries()) {
        const hip = at[s + 'UpLeg'], foot = turn[s + 'Foot'], toe = rest[s + 'Toe'], high = rest[s + 'Foot'].y;
        const ball = local.copy(toe).sub(rest[s + 'Foot']).applyQuaternion(foot);
        const low = Math.min(ball.y + along.set(0, -toe.y, 0).applyQuaternion(foot).y,
          ball.y + along.set(0, -toe.y, shoes.front - toe.z + rest[s + 'Foot'].z).applyQuaternion(turn[s + 'Toe']).y,
          along.set(0, -high, -shoes.back).applyQuaternion(foot).y);
        bodyPoint(body.clip.feet[body.mirror ? 1-n : n],body,goal);
        if (body.mirror) goal.x *= -1;
        ankles[n].copy(goal).multiplyScalar(leg).applyQuaternion(facingTurn).add(root).addScaledVector(ball.setY(low), -size);
        const most = leg * STRAIGHTEST, lack = hip.y - ankles[n].y - Math.sqrt(Math.max(0, most * most - (hip.x - ankles[n].x) ** 2 - (hip.z - ankles[n].z) ** 2));
        lower = .5 * (lower + lack + Math.hypot(lower - lack, .02 * leg)); // The larger one, without a corner.
      }
      for (const name of ORDER) at[name].y -= lower;
    }
    // The whole body at a beat. `root` is where the person stands, on the floor.
    function whole({body, arms, clear}, root, facing) {
      const {clip} = body;
      const leg = (rest.LUpLeg.distanceTo(rest.LLeg) + rest.LLeg.distanceTo(rest.LFoot)) * size;
      swing.copy(facingTurn.setFromAxisAngle(along.set(0, 1, 0), Math.PI - facing));
      const standing = !!arms;
      if (standing) pose.Spine2.decompose(offset,turn.Spine2,scale);
      if (standing) at.Spine2.copy(rest.Spine2).applyMatrix4(pose.Spine2);
      for (const name of ORDER) {
        const parent = PARENT[name];
        const track = arms && /^[LR](Clav|Arm|ForeArm|Hand)$/.test(name) ? arms[+(name[0] === 'R')] : null;
        if (standing && !track) continue;
        const source = track?.base || track || body;
        const key = source.mirror ? name.replace(/^[LR]/, s => s === 'L' ? 'R' : 'L') : name;
        const data = source.clip.turns[key];
        before.fromArray(data, 4 * source.i).slerp(after.fromArray(data, 4 * source.i + 4), source.u);
        const join = track ? track.join : body.join;
        if (join) {
          blended.fromArray(data,4*join.i).slerp(after.fromArray(data,4*join.i+4),join.u);
          before.slerp(blended,join.share);
        }
        if (track?.center) {
          const mid = track.center;
          blended.fromArray(data,4*mid.i).slerp(after.fromArray(data,4*mid.i+4),mid.u);
          before.slerp(blended,.10);
        }
        if (!track && !(body.free && /^[LR](Clav|Arm|ForeArm|Hand)$/.test(name))) {
          for (const part of [body.other,body.rest]) {
            if (!part) continue;
            blended.fromArray(data,4*part.i).slerp(after.fromArray(data,4*part.i+4),part.u);
            before.slerp(blended,part===body.rest ? body.damping : .5);
          }
        }
        if (name==='Spine2' && body.force!=null) {
          const push = body.force;
          before.multiply(offsetQ.setFromAxisAngle(local.set(1,0,0),.055*push-.012));
        }
        if (source.mirror) { before.y *= -1; before.z *= -1; }
        if (parent) {
          turn[name].multiplyQuaternions(turn[parent], before);
          at[name].copy(rest[name]).sub(rest[parent]).multiplyScalar(size).applyQuaternion(turn[parent]).add(at[parent]);
        } else {
          turn[name].multiplyQuaternions(swing, before);
          bodyPoint(clip.hips,body,at[name]);
          if (body.mirror) at[name].x *= -1;
          at[name].set(at[name].x * leg, at[name].y * rest.Hips.y * size, at[name].z * leg).applyQuaternion(swing).add(root);
        }
        // Only temper the raised wrist in the single-stick take. Apply the
        // shortest swing toward vertical so the grip follows without extra roll.
        if (track?.center && track.clip===library.single && name.endsWith('Hand')) {
          along.fromArray(clip.sticks[name[0]==='L' ? 0 : 1]).normalize().applyQuaternion(turn[name]);
          offsetQ.setFromUnitVectors(along,local.set(0,1,0));
          turn[name].premultiply(blended.identity().slerp(offsetQ,.24));
        }
        if (track?.low && /^[LR](Arm|ForeArm|Hand)$/.test(name)) {
          const sign = name[0] === 'L' ? 1 : -1;
          const hand = name.endsWith('Hand'), fore = name.endsWith('ForeArm');
          if (hand) along.fromArray(clip.sticks[+(sign < 0)]);
          else along.set(sign,0,0);
          const {elbow,fore:reach,tip,back} = track.low;
          if (hand) local.set(sign*(.13-.09*tip),1-.26*tip,.26+.48*tip-.14*back);
          else if (fore) local.set(-sign*(.18-.11*reach),1-.98*reach,.45+.70*reach-.07*back);
          else local.set(sign*(.29+.09*elbow),-.94+.28*elbow,.47+.33*elbow-.05*back);
          local.normalize().applyQuaternion(turn.Spine2);
          along.applyQuaternion(turn[name]).normalize();
          turn[name].premultiply(offsetQ.setFromUnitVectors(along,local));
        }
      }
      if (!standing) stand(body, root, leg);
      for (const [n, s] of ['L', 'R'].entries()) {
        if (standing) {
          if (!arms[n]) continue;
          ease(n,s,n ? -1 : 1);
          sticks[n].fromArray(clip.sticks[n]).applyQuaternion(turn[s+'Hand']);
          for (const joint of ['Clav','Arm','ArmTwist','ForeArm','ForeTwist','Hand']) place(s+joint);
          continue;
        }
        const hip = at[s + 'UpLeg'], knee = at[s + 'Leg'], ankle = at[s + 'Foot'], a = rest[s + 'UpLeg'].distanceTo(rest[s + 'Leg']) * size, b = leg - a;
        goal.copy(ankles[n]);
        line.subVectors(goal, hip);
        const far = Math.min(line.length(), leg * .9995), share = (a * a - b * b + far * far) / (2 * far);
        line.normalize();
        // The knee points to the front of the thigh, as in the recordings. Where it lies beside the
        // line of the leg would tell too, but not for a leg that is nearly straight.
        bow.set(0, 0, 1).applyQuaternion(turn[s + 'UpLeg']);
        bow.addScaledVector(line, -bow.dot(line)).normalize();
        newKnee.copy(hip).addScaledVector(line, share).addScaledVector(bow, Math.sqrt(Math.max(0, a * a - share * share)));
        goal.copy(hip).addScaledVector(line, far);
        swing.setFromUnitVectors(local.subVectors(knee, hip).normalize(), along.subVectors(newKnee, hip).normalize());
        turn[s + 'UpLeg'].premultiply(swing);
        swing.setFromUnitVectors(local.subVectors(ankle, knee).normalize(), along.subVectors(goal, newKnee).normalize());
        turn[s + 'Leg'].premultiply(swing);
        knee.copy(newKnee);
        ankle.copy(goal);
        at[s + 'Toe'].copy(rest[s + 'Toe']).sub(rest[s + 'Foot']).multiplyScalar(size).applyQuaternion(turn[s + 'Foot']).add(ankle);
        if (clear && clear!=='none' && head) keepClear(n, s, clip, clear);
        ease(n, s, n ? -1 : 1);
        sticks[n].fromArray(clip.sticks[n]).applyQuaternion(turn[s + 'Hand']);
      }
      if (standing) return;
      for (const name of ORDER) place(name);
      for (const s of ['L', 'R']) { place(s + 'ArmTwist'); place(s + 'ForeTwist'); }
    }
    // How far the head reaches at a point given from its middle, in the model's own measure and
    // with room to spare: to the side, (ahead) to the front, or ('over') upwards. Hair hangs lower than the chin,
    // so the room closes slowly below.
    function headReach(p, room, ahead, hair = .13) {
      const tall = head.r.y * (p.y < 0 ? 2.2 : 1.25), deep = head.r.z + (p.z < 0 ? hair : .13);
      if (ahead==='over') return (head.r.y + room) * Math.max(0, 1 - (p.x / (head.r.x + .10)) ** 2 - (p.z / deep) ** 2);
      return ahead ? (head.r.z + room) * Math.max(0, 1 - (p.y / tall) ** 2 - (p.x / (head.r.x + .12)) ** 2)
        : (head.r.x + room) * Math.max(0, 1 - (p.y / tall) ** 2 - (p.z / deep) ** 2);
    }
    // The larger of two, without a corner where one takes over.
    const over = (a, b) => .5 * (a + b + Math.hypot(a - b, .03));
    const WRIST = .25;
    const headAt = V(), fromHead = Q(), gripAt = V(), probe = V(), aim = V(), away = V();
    // Keeps fists and lights out of the head: the recorded turns alone would put them in it. Height and timing of the stroke stay as recorded.
    function keepClear(n, s, clip, way) {
      const stick = clip.sticks[n], side = n ? -1 : 1, hand = s + 'Hand', [out, back] = grip ? grip.at : [.055, -.019];
      fromHead.copy(turn.Head).conjugate();
      headAt.copy(head.c).sub(rest.Head).multiplyScalar(size).applyQuaternion(turn.Head).add(at.Head);
      const held = () => gripAt.set(side * out, back, 0).multiplyScalar(size).applyQuaternion(turn[hand]).add(at[hand]);
      // What a point lacks to be clear of the head, to the side or to the front, in the model's measure.
      const lack = (point, room, hair, ahead) => {
        probe.copy(point).sub(headAt).applyQuaternion(fromHead).divideScalar(size);
        const now = ahead==='over' ? probe.y : ahead ? probe.z : side * probe.x;
        return over(now, headReach(probe, room, ahead, hair)) - now;
      };
      // How far the arm has to carry the recorded light out for all of it to graze past the
      // hair, which is widest behind the ears. Where the wrist snaps forward the light is out of
      // the way within three pictures, and the arm would jump back in. So the light is also
      // asked for as it lay a moment before, leaning back further, for less.
      const outward = (ahead = false) => {
        let wide = lack(held(), .04, undefined, ahead);
        aim.fromArray(stick).applyQuaternion(turn[hand]).normalize();
        probe.copy(aim).applyQuaternion(fromHead);
        const lean = Math.atan2(probe.z, probe.y);
        bow.set(1, 0, 0).applyQuaternion(turn.Head);
        held();
        for (const [earlier, share] of ahead ? [[0, 1]] : [[0, 1], [.5, .75], [1, .5], [1.5, .25]]) {
          line.copy(aim).applyQuaternion(offsetQ.setFromAxisAngle(bow, -Math.min(earlier, Math.max(0, lean + 1.75))));
          for (let a = .05; a < .36; a += .03)
            wide = Math.max(wide, share * lack(local.copy(gripAt).addScaledVector(line, a), ahead ? .05 : .03, ahead ? .25 : .13, ahead));
        }
        return wide;
      };
      if (way==='over') {
        // A light swung back flat over the crown: the arms lift it just clear of the hair there,
        // and only while it is there. It swings on within a few pictures, with the arms.
        const high = outward('over');
        if (high > .0005) bendArm(s, goal.copy(at[hand]).addScaledVector(away.set(0, 1, 0).applyQuaternion(turn.Head), high * size));
        return;
      }
      if (way==='arm') {
        // The other way: the stroke as recorded, the arm carrying it that far out and no more.
        const wide = outward();
        if (wide > .0005) bendArm(s, goal.copy(at[hand]).addScaledVector(away.set(side, 0, 0).applyQuaternion(turn.Head), wide * size));
        return;
      }
      // Struck from before the face. The arms still open as far as they would to let the recorded
      // light past the ears. They close as the hands go out, and are back where the stroke itself
      // puts them by the time it lands.
      const forth = probe.copy(held()).sub(headAt).applyQuaternion(fromHead).z / size;
      const wide = outward() * (1 - smoothstep(forth, .20, .36));
      // The fist before the face, not on it.
      const more = lack(held(), .10, undefined, true);
      if (more > .0005) bendArm(s, goal.copy(at[hand]).addScaledVector(away.set(0, 0, 1).applyQuaternion(turn.Head), more * size));
      if (wide > .0005) {
        // They open at the shoulder: the whole arm swings out about the upright through it,
        // elbow, hand and light as one, until the hand is that much further out.
        const shoulder = at[s + 'Arm'];
        const reach = local.subVectors(at[hand], shoulder).applyQuaternion(fromHead).z;
        offsetQ.setFromAxisAngle(bow.set(0, 1, 0).applyQuaternion(turn.Head), side * Math.min(.3, wide * size / Math.max(.12, reach)));
        for (const joint of ['ForeArm', 'Hand']) at[s + joint].sub(shoulder).applyQuaternion(offsetQ).add(shoulder);
        for (const joint of ['Arm', 'ForeArm', 'Hand']) turn[s + joint].premultiply(offsetQ);
      }
      // Hardly any wrist. With the hand sat on the forearm as it is at the hit, the light leans
      // as the forearm does, a little behind it: upright before the face while the forearm
      // stands, forward and up as the arm goes out. A quarter of what the recorded wrist does
      // besides is kept, so the hand is not cast in one piece.
      const fore = turn[s + 'ForeArm'];
      away.set(1, 0, 0).applyQuaternion(turn.Head);
      after.copy(fore).conjugate().multiply(turn[hand]);
      before.fromArray(clip.turns[hand], 4 * Math.round(clip.rate));
      probe.fromArray(stick).applyQuaternion(half.multiplyQuaternions(fore, before)).applyQuaternion(fromHead);
      const set = Math.atan2(probe.z, probe.y);
      probe.subVectors(at[hand], at[s + 'ForeArm']).applyQuaternion(fromHead);
      offsetQ.setFromAxisAngle(away, Math.atan2(probe.z, probe.y) - .15 - set);
      turn[hand].multiplyQuaternions(fore, before.slerp(after, WRIST)).premultiply(offsetQ);
      // Should the light still reach back into the face, it comes up by the least turn about
      // the line through the ears that leaves all of it before the face.
      aim.fromArray(stick).applyQuaternion(turn[hand]).normalize();
      held().sub(at[hand]);
      const short = angle => {
        offsetQ.setFromAxisAngle(away, angle);
        line.copy(aim).applyQuaternion(offsetQ);
        bow.copy(gripAt).applyQuaternion(offsetQ).add(at[hand]);
        let most = 0;
        for (let a = .05; a < .36; a += .03) {
          probe.copy(bow).addScaledVector(line, a).sub(headAt).applyQuaternion(fromHead).divideScalar(size);
          most = Math.max(most, headReach(probe, .06, true) - probe.z);
        }
        return most;
      };
      if (short(0) <= 0) return;
      let low = 0, high = .2;
      while (high < 2.6 && short(high) > 0) { low = high; high += .2; }
      for (let k = 0; k < 9; k++) { const mid = (low + high) / 2; if (short(mid) > 0) low = mid; else high = mid; }
      turn[hand].premultiply(offsetQ.setFromAxisAngle(away, high));
    }
    // Shoulder and elbow turn so that the wrist comes to `to`. The hand keeps facing as it did.
    function bendArm(s, to) {
      const shoulder = at[s + 'Arm'], elbow = at[s + 'ForeArm'], wrist = at[s + 'Hand'];
      const a = shoulder.distanceTo(elbow), b = elbow.distanceTo(wrist);
      line.subVectors(to, shoulder);
      const far = Math.min(line.length(), (a + b) * .9995), share = (a * a - b * b + far * far) / (2 * far);
      line.normalize();
      bow.subVectors(elbow, shoulder);
      bow.addScaledVector(line, -bow.dot(line)).normalize();
      newKnee.copy(shoulder).addScaledVector(line, share).addScaledVector(bow, Math.sqrt(Math.max(0, a * a - share * share)));
      to.copy(shoulder).addScaledVector(line, far);
      swing.setFromUnitVectors(local.subVectors(elbow, shoulder).normalize(), along.subVectors(newKnee, shoulder).normalize());
      turn[s + 'Arm'].premultiply(swing);
      swing.setFromUnitVectors(local.subVectors(wrist, elbow).normalize(), along.subVectors(to, newKnee).normalize());
      turn[s + 'ForeArm'].premultiply(swing);
      elbow.copy(newKnee);
      wrist.copy(to);
    }
    // The parts of an arm that only turn along its length, near the shoulder half as far, and the palm.
    function ease(n, s, w) {
      along.set(w, 0, 0);
      half.setFromUnitVectors(local.copy(along).applyQuaternion(turn[s + 'Clav']), offset.copy(along).applyQuaternion(turn[s + 'Arm'])).multiply(turn[s + 'Clav']);
      at[s + 'ArmTwist'].copy(at[s + 'Arm']);
      turn[s + 'ArmTwist'].copy(turn[s + 'Arm']);
      swing.copy(half).slerp(turn[s + 'Arm'], .5);
      half.copy(turn[s + 'ForeArm']).conjugate().multiply(turn[s + 'Hand']);
      let twist = 2 * Math.atan2(half.x, half.w);
      if (twist > Math.PI) twist -= 2 * Math.PI; else if (twist < -Math.PI) twist += 2 * Math.PI;
      at[s + 'ForeTwist'].copy(at[s + 'ForeArm']);
      turn[s + 'ForeTwist'].copy(turn[s + 'ForeArm']).multiply(half.setFromAxisAngle(along.set(1, 0, 0), .85 * twist));
      turn[s + 'Arm'].copy(swing);
      const [out, back] = grip ? grip.at : [.055, -.019];
      palms[n].copy(middle.set(w * out, back, 0)).multiplyScalar(size).applyQuaternion(turn[s + 'Hand']).add(at[s + 'Hand']);
    }
    return {wear, whole, sticks, palms};
  }
  return Object.assign(create, {ready, get, hands, settle, pulse, skull, headSize, loaded:() => !!library, resetHands:e=>waveStarts.delete(e), ADDED, CARRIED, complete, articulate});
})();
