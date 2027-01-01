// A song danced on the stage while no video is on. The shows are exported on this
// machine by scripts/export-mltd-show.py and export-cgss-show.py; the server adds their songs to the music
// list. The members follow the music, so pausing, seeking and rooms need nothing
// of their own. Cameras are the page's usual ones.
(() => {
  'use strict';
  const T = window.THREE;
  const L = (zh, ja) => window.__I18N?.lang === 'ja' ? ja : zh;
  const WARM = 6; // Pictures drawn before the song starts.
  const BEAM = .34, TOP = .3; // How much of a lamp's light its beam shows.
  const DEPTH = -3.5, DECK = 1.045; // Where the front pair stands on the far stage. They end up a metre and a half before it.
  // The last entry at or before a time. Songs run forwards, so start from the last answer.
  const track = list => {
    let i = 0;
    return time => {
      if (!list.length) return null;
      if (i && list[i][0] > time) i = 0;
      while (i + 1 < list.length && list[i + 1][0] <= time) i++;
      return list[i][0] <= time ? list[i] : null;
    };
  };
  // Colours that fade over from the one before: [time, seconds, [r, g, b]].
  const fade = list => {
    const now = track(list.map((entry, i) => [entry[0], i])), out = [0, 0, 0, 0];
    return time => {
      const found = now(time);
      if (!found) return out.fill(0);
      const [start, seconds, to] = list[found[1]], from = found[1] ? list[found[1] - 1][2] : to, u = seconds > 0 ? Math.min(1, (time - start) / seconds) : 1;
      for (let k = 0; k < to.length; k++) out[k] = from[k] + (to[k] - from[k]) * u;
      return out;
    };
  };

  let scene, wanted = null, loading = null, stage = null, failed = null, files = 0;

  // A show with "wash" keeps the hall lit between two beats: what the script switches off falls
  // back to part of its last colour, and a deep blue or red turns a little paler.
  const pale = (c, wash) => { const most = Math.max(...c); return c.map(v => v + (most - v) * .22 * wash); };
  function kept(list, place, share, wash) {
    let last = null;
    return list.map(entry => {
      const colour = entry[place].slice(0, 3), lit = Math.max(...colour) > .05, next = [...entry];
      if (lit) last = pale(colour, wash);
      if (last) next[place] = lit ? last : last.map(v => v * share * wash);
      return next;
    });
  }

  // A show with a "peak" is held back where it is brightest and stays as it is where it is dark.
  const calm = (show, top) => show.peak ? 1 / (1 + (1 / show.peak - 1) * Math.min(1, top) ** 3) : 1;

  function plan(show) {
    const wash = show.wash || 0;
    if (wash) show = {...show, lamps:show.lamps.map(lamp => kept(lamp, 2, .5, wash)), screen:kept(show.screen, 3, .6, wash)};
    return {
      tints:show.screen.map(entry => entry[3]),
      faces:show.faces.map(track), lips:track(show.lips), mouths:show.mouths?.map(track), singers:track(show.singers),
      spots:show.spots?.map(fade), beams:show.beams && Object.fromEntries(Object.entries(show.beams).map(([name, list]) => [name, fade(list)])), tubes:show.tubes?.map(fade),
      tint:show.beams && fade(show.screen.map(entry => [entry[0], entry[1], entry[3]])),
      light:show.light.map(fade), rim:show.rim?.map(fade), lamps:show.lamps.map(fade), screen:track(show.screen.map((entry, i) => [entry[0], i])),
      sticks:track(show.sticks), orange:track(show.orange)
    };
  }

  // The game changes places behind a cut of the camera. Here everybody is seen all the time,
  // so each one moves over beforehand, a little with every step, and is there by the beat.
  function walks(places, dancers) {
    const turned = place => [place[0], 0, place[1], place[2] * Math.PI / 180];
    const steps = places.slice(1).map(([time, next], i) => dancers.map((dancer, n) => {
      const here = places[i][1][n], [old, far] = [here, next[n]].map(place => dancer.stand(time, turned(place)));
      const metres = Math.max(...old.map((f, k) => Math.hypot(f[0] - far[k][0], f[2] - far[k][2])));
      return dancer.steps(places[i][0], time, metres, true);
    }));
    const now = track(places.map((entry, i) => [entry[0], i]));
    return time => {
      const i = now(time)[1], here = places[i][1];
      return steps[i] ? here.map((place, n) => { const u = steps[i][n](time); return place.map((v, c) => v + (places[i + 1][1][n][c] - v) * u); }) : here;
    };
  }

  // Everything on the boards ends where they do.
  const BOARDS = 'if(spot.z>-1.52||spot.z<-7.4||abs(spot.x)>6.1)discard;';
  // A flat square on the floor for each of them, with a value of its own.
  function floor(count, size, each, order, material) {
    const plane = new T.PlaneGeometry(size, size).rotateX(-Math.PI / 2), value = new T.InstancedBufferAttribute(new Float32Array(count * each), each);
    plane.setAttribute('value', value);
    const mesh = new T.InstancedMesh(plane, new T.ShaderMaterial({
      transparent:true, depthWrite:false, blending:T.CustomBlending, ...material,
      vertexShader:`attribute ${each > 1 ? 'vec' + each : 'float'} value;varying vec2 at;varying vec3 spot;varying ${each > 1 ? 'vec' + each : 'float'} own;
        void main(){at=uv*2.-1.;own=value;vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);spot=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`
    }), count);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    return {mesh, value, dispose() { plane.dispose(); mesh.material.dispose(); mesh.dispose(); }};
  }
  // As the game has it: the lamps from four corners leave a soft X under each foot, thin and dark at
  // the ankle, wide and gone half a metre away. It keeps its way when the member turns, and where the
  // two meet it is darker. A lifted foot lets go of it: the arms move outwards and fade.
  const crosses = count => floor(count, 1.2, 1, -8, {
    blendSrc:T.ZeroFactor, blendDst:T.SrcColorFactor,
    fragmentShader:`varying vec2 at;varying vec3 spot;varying float own;
      void main(){
        ${BOARDS}
        vec2 q=abs(at)-.4*own;
        float along=(q.x+q.y)*.5,across=(q.x-q.y)*.7071/(.036+.22*min(max(along,0.),.45));
        float dark=min(.4,.44*pow(max(0.,1.-along/.82),1.3))*smoothstep(-.05,.02,along)*exp(-across*across);
        gl_FragColor=vec4(vec3(1.-dark*(1.-own)),1.);
      }`
  });
  // The pool of a member's own light around both.
  const pools = count => floor(count, 2.3, 3, -9, {
    blendSrc:T.OneFactor, blendDst:T.OneFactor,
    fragmentShader:`varying vec2 at;varying vec3 spot;varying vec3 own;
      void main(){${BOARDS}float lit=1.-smoothstep(.1,1.,length(at));gl_FragColor=vec4(own*lit*lit,0.);}`
  });

  // What the boards mirror is drawn into a picture of its own, once for everybody, and laid on them.
  // Drawn right onto the boards, a coat, the dress below it and the skin below that would all be at
  // the same depth, and which of them is in front would change from one picture to the next.
  function mirror(dancers) {
    const below = new T.Scene(), size = new T.Vector2(), colour = new T.Color();
    for (const dancer of dancers) if (dancer.floor.length) below.add(...dancer.floor);
    let picture = null;
    const boards = new T.PlaneGeometry(12.2, 5.88).rotateX(-Math.PI / 2);
    const mesh = new T.Mesh(boards, new T.ShaderMaterial({
      transparent:true, depthWrite:false, blending:T.CustomBlending, blendSrc:T.OneFactor, blendDst:T.OneFactor, uniforms:{picture:{value:null}},
      vertexShader:'varying vec4 at;void main(){at=gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'varying vec4 at;uniform sampler2D picture;void main(){gl_FragColor=vec4(texture2D(picture,at.xy/at.w*.5+.5).rgb,0.);}'
    }));
    mesh.position.set(0, DECK + .008, -4.46);
    mesh.renderOrder = -5;
    return {mesh, dispose() { picture?.dispose(); boards.dispose(); mesh.material.dispose(); },
      draw(renderer, camera) {
        mesh.visible = full && camera.matrixWorld.elements[13] - DECK > .08;
        if (!mesh.visible) return;
        renderer.getSize(size);
        if (!picture) {
          // With a stencil it gets 24 bits of depth instead of 16.
          picture = new T[renderer.capabilities.isWebGL2 ? 'WebGLMultisampleRenderTarget' : 'WebGLRenderTarget'](size.x, size.y, {stencilBuffer:true});
          mesh.material.uniforms.picture.value = picture.texture;
        }
        if (size.x !== picture.width || size.y !== picture.height) picture.setSize(size.x, size.y);
        // Not to be counted as a picture of the page: the bones are sent once for both.
        const {info} = renderer, clear = renderer.getClearAlpha(), counts = info.autoReset, target = renderer.getRenderTarget();
        renderer.getClearColor(colour);
        info.autoReset = false;
        renderer.setClearColor(0, 0);
        renderer.setRenderTarget(picture);
        renderer.render(below, camera);
        renderer.setRenderTarget(target);
        renderer.setClearColor(colour, clear);
        info.autoReset = counts;
      }};
  }

  // Lamps of a show that brings its own: three colours of beams from the rig and from the boards,
  // hung much as on the stage it was made for but never crossing before a member, and one from
  // above for every member, the middle first.
  const RIG = [-1, 1].flatMap(s => [
    [s < 0 ? 'A' : 'C', [s * 6, 5.15, -6.5], [s * 2.3, 1.2, -5.2], .1, .85],
    ['B', [s * 6.1, 5.15, -4.9], [s * 2.6, 1.2, -5.6], .1, .85],
    [s < 0 ? 'C' : 'A', [s * 6, 5.15, -1.9], [s * 4.6, 1.2, -2.6], .1, .6],
    ['A', [s * 3.3, 1.1, -7.1], [s * .7, 5.4, -5.4], .1, .75],
    ['C', [s * 4.4, 1.1, -7], [s * 5.6, 5.4, -6], .1, .7],
    ['B', [s * 5.7, 1.1, -2.6], [s * 5.9, 5, -4.2], .1, .6]
  ]);
  const ABOVE = ['D', 'E', 'E', 'F', 'F'];
  function beams(count) {
    const all = [...RIG, ...ABOVE.slice(0, count).map(name => [name, [0, 6.9, 0], [0, DECK, 0], .22, .72])], plane = new T.PlaneGeometry(2, 1, 1, 12), g = new T.InstancedBufferGeometry();
    g.index = plane.index;
    g.setAttribute('position', plane.attributes.position);
    const own = (name, size, values) => { const a = new T.InstancedBufferAttribute(new Float32Array(values), size); g.setAttribute(name, a); return a; };
    const from = own('from', 3, all.flatMap(b => b[1])), to = own('to', 3, all.flatMap(b => b[2])), colour = own('colour', 3, all.flatMap(() => [0, 0, 0]));
    own('wide', 2, all.flatMap(b => b.slice(3)));
    g.instanceCount = all.length;
    const mesh = new T.Mesh(g, new T.ShaderMaterial({
      transparent:true, depthWrite:false, side:T.DoubleSide, blending:T.CustomBlending, blendSrc:T.OneFactor, blendDst:T.OneFactor,
      // Flat strips that turn about their own line towards the eye. Seen end on there is nothing to turn.
      vertexShader:`attribute vec3 from,to,colour;attribute vec2 wide;varying vec2 at;varying vec3 own;
        void main(){
          float along=position.y+.5;vec3 way=to-from,p=mix(from,to,along),eye=cameraPosition-p,across=cross(way,eye);
          at=vec2(position.x,along);
          own=colour*smoothstep(.08,.4,length(across)/(length(way)*length(eye)));
          gl_Position=projectionMatrix*viewMatrix*vec4(p+normalize(across)*position.x*mix(wide.x,wide.y,along),1.);
        }`,
      fragmentShader:`varying vec2 at;varying vec3 own;
        void main(){
          float edge=1.-at.x*at.x,far=1.-at.y;
          gl_FragColor=vec4(own*edge*edge*edge*(.12+.88*far*far)*smoothstep(0.,.03,at.y)*smoothstep(0.,.25,far),0.);
        }`
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    return {mesh, dispose() { plane.dispose(); g.dispose(); mesh.material.dispose(); },
      paint(cue, time, dancers) {
        all.forEach(([name], i) => colour.setXYZ(i, ...(cue[name]?.(time) || [0, 0, 0]).slice(0, 3).map(v => v * (i < RIG.length ? BEAM : TOP))));
        dancers.slice(0, ABOVE.length).forEach(({middle:[x, , z]}, i) => { from.setXYZ(RIG.length + i, x, 6.9, z); to.setXYZ(RIG.length + i, x, DECK, z); });
        from.needsUpdate = to.needsUpdate = colour.needsUpdate = true;
      }};
  }

  // Hair or clothes change in the middle of a song. The game does it behind a cut of the camera,
  // here fountains shoot up along the front of the stage and hide everybody. They are lit in the
  // members' colours, in the order they stand in.
  function changing(show, dancers) {
    return show.changes.map(time => {
      const across = dancers.map((dancer, i) => {
        const [x, z, turn] = show.places.filter(([from]) => from <= time).pop()[1][i], feet = dancer.stand(time, [x, 0, z, turn * Math.PI / 180]);
        return [feet[0][0] + feet[1][0], dancer.about.color || '#9fdcff'];
      });
      return [time, across.sort((a, b) => a[0] - b[0]).map(([, colour]) => colour)];
    });
  }

  async function open(entry) {
    files = 0;
    const stop = loading = new AbortController(), folder = `./assets/local-shows/${entry.show}/`, version = entry.version || '0';
    const root = new T.Group();
    try {
      const show = await fetch(`${folder}show.json?v=${version}`, {signal:stop.signal}).then(r => { if (!r.ok) throw new Error('show.json ' + r.status); return r.json(); });
      const [cast, ...pictures] = await Promise.all([
        window.loadStageDancers(folder, show, version, root, stop.signal, () => files++),
        ...Array.from({length:show.pictures}, (_, i) => new Promise(resolve => {
          const image = new Image();
          image.onload = () => { files++; resolve(image); };
          image.onerror = () => resolve(null); // The screen can do without one.
          image.src = `${folder}screen${i}.webp?v=${version}`;
        }))]);
      if (loading !== stop) { cast.dispose(); return; }
      const shades = crosses(cast.dancers.length * 2), glow = pools(cast.dancers.length);
      const mirrored = mirror(cast.dancers);
      root.add(glow.mesh, shades.mesh, mirrored.mesh);
      const lit = show.beams && beams(cast.dancers.length);
      if (lit) root.add(lit.mesh);
      const changes = show.changes && changing(show, cast.dancers), water = changes && window.stageWater(cast.dancers.length, DECK);
      if (water) root.add(water.group);
      for (const dancer of cast.dancers) dancer.uniforms.deck.value = DECK;
      stage = {entry, show, root, cast, pictures, shades, glow, mirrored, lit, changes, water, drawn:0, time:0, cue:{...plan(show), places:walks(show.places, cast.dancers)}, dispose() { cast.dispose(); shades.dispose(); glow.dispose(); mirrored.dispose(); lit?.dispose(); water?.dispose(); scene.remove(root); }};
      root.visible = false;
      scene.add(root);
    } catch (error) {
      if (loading !== stop || error.name === 'AbortError') return;
      failed = entry;
      console.warn('The stage show could not be loaded', error);
      window.__toast?.(L('演出加载失败，只播放音乐', 'ステージを読み込めませんでした。音楽だけ再生します'));
    } finally {
      if (loading === stop) loading = null;
    }
  }

  function close() {
    loading?.abort();
    loading = null;
    stage?.dispose();
    stage = null;
  }

  // The near stage has no room for anybody, so the far one is lent for the song.
  let lent = false;
  function lend(on) {
    if (lent === on) return;
    lent = on;
    window.__stageMode.lend(on ? 'deep' : null);
    document.body.classList.toggle('stage-show', on);
    mark(on);
    window.__paintCrowd?.();
  }

  let full = true;
  const spot = new T.Matrix4();
  let crowd = '', sticks = null, idle = 0, stopping = false;
  const lamps = [new T.Color(), new T.Color()];
  let lampsOn = false;
  const tubes = []; // The strips of light beside the screen, for shows that have such.

  // Browsers tell the time of a song up to a hundredth of a second too early or too late, which
  // makes a fast arm tremble. Go by the clock of the page and follow the song slowly.
  let at = 0, heard = -1, looked = 0, still = 0;
  function follow(told) {
    const now = performance.now() / 1000, gone = now - looked;
    looked = now;
    still = told === heard ? still + gone : 0;
    heard = told;
    at += gone;
    if (still > .05 || Math.abs(told - at) > .08) at = told; // Paused, or somewhere else in the song.
    else at += (told - at) * Math.min(1, gone * 2);
    return at;
  }

  function update(dt) {
    dt = Math.max(0, dt);
    const music = window.practiceMusic;
    // A video takes the hall over: the song stops with the show.
    if (!window.__biliOn || !music?.show) stopping = false;
    else if (!stopping) { stopping = true; music.stop(); }
    const entry = window.__biliOn ? null : music?.show || null, next = entry || (window.__biliOn ? null : music?.upcoming || null);
    if (next !== wanted) {
      wanted = next;
      idle = 0;
      if (next && stage?.entry !== next) { close(); if (failed !== next) open(next); }
      if (!next) loading?.abort();
    }
    if (!next) {
      failed = null;
      // Keep the members for a while: the same song is often played again.
      if (stage && (idle += dt) > 60) close();
    }
    const on = !!entry && stage?.entry === entry;
    lend(on);
    lampsOn = false;
    if (stage) stage.root.visible = on;
    // The first pictures take long, everything has to reach the graphics card. In a room
    // that is done out of sight while the song waits. What is put on later has to be there
    // in time as well, so it goes with the first picture even where nobody waits.
    const warm = next && stage?.entry === next && (on ? stage.changes && !stage.drawn : stage.drawn < WARM);
    if (warm) {
      stage.drawn++;
      stage.root.visible = true;
      for (const dancer of stage.cast.dancers) {
        stage.changes?.forEach((_, k) => dancer.wear(k, null));
        dancer.pose(0, 0, [0, -90, 0, 0]);
      }
      stage.water?.warm();
      if (on) return;
    }
    if (!on) { if (sticks) { sticks = null; crowd = ''; window.__paintCrowd?.(); } return; }

    stage.drawn++;
    const {show, cue, cast, shades, glow} = stage, time = stage.time = Math.min(show.length, follow(music.time)), lift = show.lift || 0, wash = show.wash || 0;
    const places = cue.places(time), singers = cue.singers(time)?.[1], vowel = cue.lips(time)?.[1] ?? -1;
    cue.lamps.forEach((lamp, i) => { const c = lamp(time), k = calm(show, Math.max(...c)) ** 2; lamps[i].setRGB(...c.map(v => v * k)); });
    lampsOn = true;
    cast.dancers.forEach((dancer, i) => {
      const [x, z, degrees] = places[i];
      const face = cue.faces[i](time), light = cue.light[i](time);
      dancer.pose(time, dt, [x, DECK, DEPTH + z, degrees * Math.PI / 180]);
      dancer.express(face ? face[1] : 0, face?.[2], singers?.[i] ? cue.mouths?.[i](time)?.[1] ?? vowel : -1, dt);
      const {uniforms} = dancer;
      // As the script has it, which is made for a camera close by. From the audience a strongly
      // coloured light hides who is who and black figures vanish: a part of white is mixed in there.
      const top = Math.max(...light.slice(0, 3)), gain = 1 + Math.max(0, 1 - top) * wash * .7 / Math.max(.05, top);
      const [r, g, b] = light.map(v => v * gain), pool = light[3] || 0;
      const most = Math.max(r, g, b), fill = Math.max(0, .72 + lift * .6 - most) * .7;
      const lit = [r, g, b].map(v => (v + (most - v) * (.35 + wash * .2) + fill) * (1 + lift * .4)), held = calm(show, Math.max(...lit));
      uniforms.light.value.set(...lit.map(v => v * held));
      const rim = cue.rim?.[i](time);
      uniforms.rim.value.set(...(rim ? rim.slice(0, 3) : [.5, .5, .5]));
      const [middle, , depth] = dancer.middle, glows = pool * .16, own = cue.spots?.[i](time);
      glow.mesh.setMatrixAt(i, spot.makeTranslation(middle, DECK + .005, depth));
      if (own) glow.value.setXYZ(i, own[0], own[1], own[2]);
      else glow.value.setXYZ(i, r * glows, g * glows, b * glows);
      dancer.feet.forEach(([a, height, b], k) => {
        shades.mesh.setMatrixAt(i * 2 + k, spot.makeTranslation(a, DECK + .008, b));
        shades.value.setX(i * 2 + k, Math.min(1, Math.max(0, (height - DECK - .26) / .167)));
      });
    });

    if (stage.changes) {
      for (const dancer of cast.dancers) stage.changes.forEach(([when], k) => dancer.wear(k, time < when ? 0 : 1));
      const [when, colours] = stage.changes.reduce((a, b) => Math.abs(time - b[0]) < Math.abs(time - a[0]) ? b : a);
      stage.water.paint(time - when, colours);
    }

    stage.lit?.paint(cue.beams, time, cast.dancers);
    cue.tubes?.forEach((tube, i) => { const [r, g, b] = tube(time); (tubes[i] ||= new T.Color()).setRGB(Math.min(1, r), Math.min(1, g), Math.min(1, b)); });
    for (const {mesh, value} of [glow, shades]) mesh.instanceMatrix.needsUpdate = value.needsUpdate = true;

    // The crowd's sticks: the members' colours, and more orange ones towards the end.
    const colours = cue.sticks(time)?.[1], share = cue.orange(time)?.[1] || 0, name = (colours || []).join() + share;
    if (name !== crowd) {
      crowd = name;
      const plain = Math.round(40 * (1 - share / 100));
      sticks = colours?.length ? Array.from({length:40}, (_, i) => parseInt((i < plain ? colours[Math.floor(i / plain * colours.length)] : '#ff7a1e').slice(1), 16)) : null;
      window.__paintCrowd?.();
    }
  }

  // The big screen: a sheet of moving pictures, tinted and flashed by the script.
  function paint(context, width, height) {
    if (!lampsOn) return false;
    const {show, cue, pictures} = stage, time = stage.time, found = cue.screen(time);
    context.save();
    context.shadowBlur = 0;
    context.globalAlpha = 1;
    context.fillStyle = '#04060c';
    context.fillRect(0, 0, width, height);
    if (found) {
      const [start, seconds, sheet, , flash, columns, rows, speed, since = 0] = show.screen[found[1]], tint = cue.tint?.(time).slice(0, 3) || cue.tints[found[1]], wash = show.wash || 0, image = pictures[sheet];
      const css = c => `rgb(${c.slice(0, 3).map(v => Math.round(Math.min(1, v) * 255)).join()})`, bright = Math.max(...tint);
      // What is white takes the colour of the lamps in a hall kept lit, or a cool one. It would be plain grey.
      const both = ['r', 'g', 'b'].map(k => lamps[0][k] + lamps[1][k]), most = Math.max(...both);
      const hue = most > .05 && (most - Math.min(...both)) / most > .3 ? both.map(v => v / most) : [.4, .55, 1];
      const dim = calm(show, bright) ** 1.5; // The largest light of all.
      const full = stage.lit ? .84 : .6 + (show.lift || 0) * .4; // Films in bright colours look dull any darker.
      let paint = tint;
      if (image && bright > .01) {
        if (image.width >= columns * 16) {
          // The pictures change sixteen times a second. Let each one melt into the next.
          const w = image.width / columns, h = image.height / rows, at = (time - since) * speed, count = columns * rows;
          for (const [frame, share] of [[Math.floor(at) % count, 1], [Math.floor(at + 1) % count, at % 1]]) {
            context.globalAlpha = share;
            context.drawImage(image, frame % columns * w + 1, Math.floor(frame / columns) * h + 1, w - 2, h - 2, 0, 0, width, height);
          }
          context.globalAlpha = 1;
        } else { // One plain colour.
          context.drawImage(image, 0, 0, width, height);
          paint = tint.map((v, k) => v + (v * hue[k] - v) * wash * .8);
        }
        context.globalCompositeOperation = 'multiply';
        context.fillStyle = css(paint.map(v => v * full * dim)); // White at full light would outshine the members.
        context.fillRect(0, 0, width, height);
        context.globalCompositeOperation = 'source-over';
      }
      if (wash && bright > .01) {
        // Coloured light rising from the foot of the screen, behind the members.
        const own = Math.min(1, (bright - Math.min(...tint)) / bright * 2);
        const wall = tint.map((v, k) => (v * own + hue[k] * bright * (1 - own)) * wash * dim);
        const rise = context.createLinearGradient(0, height, 0, 0);
        rise.addColorStop(0, css(wall.map(v => v * .62)));
        rise.addColorStop(.55, css(wall.map(v => v * .3)));
        rise.addColorStop(1, css(wall.map(v => v * .16)));
        context.globalCompositeOperation = 'lighter';
        context.fillStyle = rise;
        context.fillRect(0, 0, width, height);
        context.globalCompositeOperation = 'source-over';
      }
      const before = found[1] ? show.screen[found[1] - 1][4] : flash, u = seconds > 0 ? Math.min(1, (time - start) / seconds) : 1;
      context.globalAlpha = Math.max(0, Math.min(.55, before[3] + (flash[3] - before[3]) * u));
      if (context.globalAlpha > .01) { context.fillStyle = css(flash); context.fillRect(0, 0, width, height); }
    }
    context.restore();
    return true;
  }

  // The songs have a tab of their own beside video and music (panels.js), however many there are.
  const opener = document.getElementById('showOpen'), box = document.getElementById('showList'), buttons = new Map();
  const categories = [
    {names:['偶像大师', 'アイドルマスター'], series:{
      '765':['本家', '本家'], million:['剧场', 'シアター'], cinderella:['346', '346'], shiny:['283', '283']
    }},
    {names:['其他', 'その他'], series:{other:null}}
  ];
  const list = () => {
    if (window.SITE_CONFIG?.concertPack) return;
    const groups = window.concertCatalog.stageGroups(window.BGM_LIST || []);
    const labels = [];
    const nav = document.createElement('div');
    nav.className = 'showCategories';
    const pages = [];
    function select(current) {
      for (const page of pages) {
        page.content.hidden = page !== current;
        page.tab.setAttribute('aria-pressed', String(page === current));
      }
    }
    for (const {names, series} of categories) {
      const entries = groups.filter(([id]) => Object.hasOwn(series, id));
      if (!entries.length) continue;
      const tab = document.createElement('button'), content = document.createElement('div');
      tab.type = 'button';
      content.className = 'showSongs';
      const page = {tab, content};
      pages.push(page);
      labels.push([tab, names]);
      tab.addEventListener('click', () => select(page));
      nav.append(tab);
      for (const [id, tracks] of entries) {
        if (series[id]) {
          const heading = document.createElement('h3');
          labels.push([heading, series[id]]);
          content.append(heading);
        }
        for (const track of tracks) content.append(songButton(track));
      }
    }
    if (!pages.length) return;
    const translate = () => {
      for (const [node, names] of labels) node.textContent = L(...names);
    };
    translate();
    window.addEventListener('langchange', translate);
    if (pages.length > 1) box.append(nav);
    box.append(...pages.map(page => page.content));
    select(pages[0]);
    opener.hidden = false;
  };
  function songButton(track) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'showItem';
    const cover = document.createElement('span'), name = document.createElement('span'), tempo = document.createElement('span');
    cover.className = 'showCover';
    if (track.cover) {
      const image = new Image();
      image.loading = 'lazy'; // None is fetched before the list is opened.
      image.decoding = 'async';
      image.alt = '';
      image.src = `./assets/local-shows/${track.show}/cover.webp?v=${track.cover}`;
      cover.append(image);
    }
    tempo.textContent = window.concertCatalog.tempoText(track);
    if (tempo.textContent) cover.append(tempo);
    name.className = 'showName';
    name.textContent = track.title;
    button.append(cover, name);
    button.addEventListener('click', () => {
      if (window.__biliOn) { window.__toast(L('先停止视频，才能看舞台演出', '動画を止めるとステージを見られます')); return; }
      if (window.practiceMusic?.start(track.file)) window.panels?.closeOthers();
      else window.__toast(L('由房主选歌', '曲はホストが選びます'));
    });
    buttons.set(button, track);
    return button;
  }
  function mark(on) {
    const playing = on ? window.practiceMusic?.show?.file : null;
    for (const [button, track] of buttons) {
      if (track.file === playing) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    }
  }
  opener.addEventListener('click', () => mark(lent));
  document.addEventListener('DOMContentLoaded', list); // The songs are listed further down the page.

  window.stageShow = {
    start(into) { scene = into; },
    update, paint,
    // The light setting leaves out what is drawn on the floor, apart from the feet's own shade.
    detail(on) { full = on; },
    // How much of a show is there, from 0 to 1. One that cannot be had holds nobody up.
    loaded(track) {
      if (failed === track || window.__biliOn) return 1;
      if (stage?.entry === track) return stage.drawn >= WARM ? 1 : .95 + .04 * stage.drawn / WARM;
      return Math.min(.94, files / 50);
    },
    // Sends the dancers' bones, and draws what the boards mirror, before anything else is drawn. In the middle of a picture each of them holds the graphics card up.
    prepare(renderer, camera) {
      if (!stage?.root.visible) return;
      for (const {skeleton} of stage.cast.dancers) {
        if (!skeleton.boneTexture || skeleton.frame === renderer.info.render.frame) continue;
        skeleton.update();
        skeleton.frame = renderer.info.render.frame;
        renderer.initTexture(skeleton.boneTexture);
      }
      stage.mirrored.draw(renderer, camera);
    },
    get on() { return lent; },
    get lamps() { return lampsOn ? lamps : null; },
    get tubes() { return lampsOn && stage.cue.tubes ? tubes : null; },
    // Shows with beams of their own leave little to those that swing about in this hall.
    get ownBeams() { return lampsOn && !!stage.lit; },
    get sidesOff() { return lampsOn && !!stage.show.sidesOff; },
    // White light that stays on the boards when the lamps go out, in a show that is dark for long.
    get white() { return (stage?.show.lift || 0) * 2; },
    get sticks() { return sticks; }
  };
})();
