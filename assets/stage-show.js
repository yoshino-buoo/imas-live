// A song danced on the stage while no video is on. The shows are exported on this
// machine by scripts/export-mltd-show.py; the server adds their songs to the music
// list. The members follow the music, so pausing, seeking and rooms need nothing
// of their own. Cameras are the page's usual ones.
(() => {
  'use strict';
  const T = window.THREE;
  const L = (zh, ja) => window.__I18N?.lang === 'ja' ? ja : zh;
  const WARM = 6; // Pictures drawn before the song starts.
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
    const now = track(list.map((entry, i) => [entry[0], i])), out = [0, 0, 0];
    return time => {
      const found = now(time);
      if (!found) return out.fill(0);
      const [start, seconds, to] = list[found[1]], from = found[1] ? list[found[1] - 1][2] : to, u = seconds > 0 ? Math.min(1, (time - start) / seconds) : 1;
      for (let k = 0; k < 3; k++) out[k] = from[k] + (to[k] - from[k]) * u;
      return out;
    };
  };

  let scene, wanted = null, loading = null, stage = null, failed = null, files = 0;

  function plan(show) {
    return {
      faces:show.faces.map(track), lips:track(show.lips), singers:track(show.singers),
      light:show.light.map(fade), lamps:show.lamps.map(fade), screen:track(show.screen.map((entry, i) => [entry[0], i])),
      sticks:track(show.sticks), orange:track(show.orange)
    };
  }

  // The game changes places behind a cut of the camera. Here everybody is seen all the time,
  // so they walk over beforehand, arrive with the beat, and only move while their feet do.
  const WALK = 3.6;
  function walks(places, dancer) {
    const steps = places.slice(1).map(([time], i) => {
      const from = Math.max(places[i][0], time - WALK), pace = dancer.pace(from, time), sum = [0];
      // The first and last moments count less, or they would start and stop with a jerk.
      pace.forEach((v, k) => sum.push(sum[k] + v * Math.sin(Math.PI * (k + .5) / pace.length) ** .6));
      return {from, time, sum};
    });
    const now = track(places.map((entry, i) => [entry[0], i]));
    return time => {
      const i = now(time)[1], here = places[i][1], step = steps[i];
      if (!step || time <= step.from) return here;
      const at = (time - step.from) / (step.time - step.from) * (step.sum.length - 1), k = Math.min(step.sum.length - 2, Math.floor(at));
      const u = (step.sum[k] + (step.sum[k + 1] - step.sum[k]) * (at - k)) / step.sum[step.sum.length - 1];
      return here.map((place, n) => place.map((v, c) => v + (places[i + 1][1][n][c] - v) * u));
    };
  }

  const shadowMap = () => window.__glowTextures.radial(64, 64, [[0, 0, 0, 0, .62], [.35, 0, 0, 0, .42], [.75, 0, 0, 0, .1], [1, 0, 0, 0, 0]]);

  // As the game draws it: soft shades in the shape of an X, one for each corner's lights,
  // thin at the feet, wide and gone an arm's length away.
  const crossMaterial = () => new T.ShaderMaterial({
    transparent:true, depthWrite:false, uniforms:{corners:{value:new T.Vector4()}},
    vertexShader:'varying vec2 at;varying vec3 spot;void main(){at=uv*2.-1.;vec4 w=modelMatrix*vec4(position,1.);spot=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader:`varying vec2 at;varying vec3 spot;uniform vec4 corners;
      void main(){
        if(spot.z>-1.52||spot.z<-7.4||abs(spot.x)>6.1)discard;
        vec2 q=abs(at);
        float along=(q.x+q.y)*.7071,across=(q.x-q.y)*.7071/(.035+.17*along);
        float arm=exp(-across*across)*(1.-smoothstep(.12,1.05,along))*min(1.,.35+along*5.);
        // Which corner this is, without an edge between two of them.
        vec2 side=smoothstep(-.06,.06,at);
        float weight=mix(mix(corners.x,corners.y,side.x),mix(corners.z,corners.w,side.x),side.y);
        float middle=.2*exp(-dot(at,at)*9.);
        gl_FragColor=vec4(0.,0.,.012,arm*weight+middle*(1.-arm*weight));
      }`
  });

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
      // Where a shoe touches the floor no light gets in at all.
      const map = shadowMap(), plane = new T.PlaneGeometry(.34, .4).rotateX(-Math.PI / 2), dark = new T.MeshBasicMaterial({map, transparent:true, depthWrite:false, fog:false});
      const shadows = new T.InstancedMesh(plane, dark, cast.dancers.length * 2);
      shadows.frustumCulled = false;
      shadows.renderOrder = -8;
      root.add(shadows);
      const wide = new T.PlaneGeometry(2.3, 2.3).rotateX(-Math.PI / 2);
      const crosses = cast.dancers.map(() => { const mesh = new T.Mesh(wide, crossMaterial()); mesh.position.y = DECK + .005; mesh.renderOrder = -9; root.add(mesh); return mesh; });
      for (const dancer of cast.dancers) { dancer.uniforms.deck.value = DECK; for (const mesh of dancer.floor) mesh.visible = full; }
      stage = {entry, show, root, cast, pictures, shadows, crosses, drawn:0, cue:{...plan(show), places:walks(show.places, cast.dancers[0])}, dispose() { cast.dispose(); map.dispose(); wide.dispose(); crosses.forEach(c => c.material.dispose()); plane.dispose(); dark.dispose(); scene.remove(root); }};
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
    window.__paintCrowd?.();
  }

  let full = true;
  const spot = new T.Matrix4(), bright = [0, 0];
  let crowd = '', sticks = null, idle = 0, stopping = false;
  const lamps = [new T.Color(), new T.Color()];
  let lampsOn = false;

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
    // that is done out of sight while the song waits.
    if (!on && next && stage?.entry === next && stage.drawn < WARM) {
      stage.drawn++;
      stage.root.visible = true;
      for (const dancer of stage.cast.dancers) dancer.pose(0, 0, [0, -90, 0, 0]);
    }
    if (!on) { if (sticks) { sticks = null; crowd = ''; window.__paintCrowd?.(); } return; }

    stage.drawn++;
    const {show, cue, cast, shadows, crosses} = stage, time = Math.min(show.length, music.time);
    const places = cue.places(time), singers = cue.singers(time)?.[1], vowel = cue.lips(time)?.[1] ?? -1;
    cue.lamps.forEach((lamp, i) => { const c = lamp(time); lamps[i].setRGB(...c); });
    lampsOn = true;
    // Each shade is as dark as the lamps opposite are bright. The front lights do not change.
    lamps.forEach((c, i) => { bright[i] += (Math.max(c.r, c.g, c.b) - bright[i]) * Math.min(1, dt * 9); });
    const turn = Math.sin(time * Math.PI * show.bpm / 480) * .09;
    const upright = innerWidth < innerHeight * .8 ? .72 : 1, screen = window.__screenLight?.mid.value;
    cast.dancers.forEach((dancer, i) => {
      const [wide, z, degrees] = places[i], x = wide * upright; // Nobody out of the picture on an upright phone.
      const face = cue.faces[i](time), light = cue.light[i](time);
      dancer.pose(time, dt, [x, DECK, DEPTH + z, degrees * Math.PI / 180]);
      dancer.express(face ? face[1] : 0, face?.[2], singers?.[i] ? vowel : -1, dt);
      const {uniforms} = dancer;
      // Never a black figure: the hall's own lights are always on.
      uniforms.light.value.set(...light.map(v => Math.min(1, .15 + v * .8)));
      uniforms.glowA.value.set(lamps[0].r, lamps[0].g, lamps[0].b);
      uniforms.glowB.value.set(lamps[1].r, lamps[1].g, lamps[1].b);
      if (screen) uniforms.back.value.copy(screen);
      const cross = crosses[i], [middle, height, depth] = dancer.middle, held = Math.max(.35, 1 - Math.max(0, height - .95) * 1.2);
      cross.position.x = middle;
      cross.position.z = depth;
      cross.rotation.y = turn;
      // Front left, front right, back left, back right.
      cross.material.uniforms.corners.value.set(.26 + .42 * bright[1], .26 + .42 * bright[0], .44, .44).multiplyScalar(held);
      dancer.feet.forEach(([a, height, b], k) => {
        const near = Math.max(0, 1 - Math.max(0, height - DECK - .05) * 4);
        shadows.setMatrixAt(i * 2 + k, spot.makeScale(near, 1, near).setPosition(a, DECK + .008, b));
      });
    });

    shadows.instanceMatrix.needsUpdate = true;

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
    const {show, cue, pictures} = stage, time = Math.min(show.length, window.practiceMusic.time), found = cue.screen(time);
    context.save();
    context.shadowBlur = 0;
    context.globalAlpha = 1;
    context.fillStyle = '#04060c';
    context.fillRect(0, 0, width, height);
    if (found) {
      const [start, seconds, sheet, tint, flash, columns, rows, speed] = show.screen[found[1]], image = pictures[sheet];
      const css = c => `rgb(${c.slice(0, 3).map(v => Math.round(Math.min(1, v) * 255)).join()})`, bright = Math.max(...tint);
      if (image && bright > .01) {
        if (image.width >= columns * 16) {
          // The pictures change sixteen times a second. Let each one melt into the next.
          const w = image.width / columns, h = image.height / rows, at = time * speed, count = columns * rows;
          for (const [frame, share] of [[Math.floor(at) % count, 1], [Math.floor(at + 1) % count, at % 1]]) {
            context.globalAlpha = share;
            context.drawImage(image, frame % columns * w + 1, Math.floor(frame / columns) * h + 1, w - 2, h - 2, 0, 0, width, height);
          }
          context.globalAlpha = 1;
        } else { context.fillStyle = '#fff'; context.fillRect(0, 0, width, height); }
        context.globalCompositeOperation = 'multiply';
        context.fillStyle = css(tint.map(v => v * .6)); // White at full light would outshine the members.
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

  // One button for each show, beside the music in the video panel.
  const opener = document.getElementById('bgmOpen'), buttons = new Map();
  const list = () => { for (const track of window.BGM_LIST || []) {
    if (!track.show || window.SITE_CONFIG?.concertPack) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'showOpen';
    button.addEventListener('click', () => {
      if (window.__biliOn) { window.__toast(L('先停止视频，才能看舞台演出', '動画を止めるとステージを見られます')); return; }
      if (!window.practiceMusic?.start(track.file)) window.__toast(L('由房主选歌', '曲はホストが選びます'));
    });
    buttons.set(button, track);
    opener?.before(button);
  } };
  const label = () => buttons.forEach((track, button) => { button.textContent = L('舞台演出：', 'ステージ：') + track.title; });
  document.addEventListener('DOMContentLoaded', () => { list(); label(); }); // The songs are listed further down the page.
  window.addEventListener('langchange', label);

  window.stageShow = {
    start(into) { scene = into; },
    update, paint,
    // The light setting leaves out what is drawn on the floor, apart from the feet's own shade.
    detail(on) { full = on; stage?.cast.dancers.forEach(d => d.floor.forEach(mesh => { mesh.visible = on; })); },
    // How much of a show is there, from 0 to 1. One that cannot be had holds nobody up.
    loaded(track) {
      if (failed === track || window.__biliOn) return 1;
      if (stage?.entry === track) return stage.drawn >= WARM ? 1 : .95 + .04 * stage.drawn / WARM;
      return Math.min(.94, files / 50);
    },
    get on() { return lent; },
    get lamps() { return lampsOn ? lamps : null; },
    get sticks() { return sticks; }
  };
})();
