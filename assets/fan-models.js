// Audience avatars imported on this machine by scripts/import-fan-model.py,
// and chosen on the page in character-select.js. They stand in the crowd area, so they
// work with a background video. A model is only downloaded once somebody in
// view wears it, and the least recently worn ones are released again.
(async () => {
  'use strict';
  const T = window.THREE, $ = id => document.getElementById(id);
  if (!T || !window.createAudienceAvatars || !window.createCharacterSelect || window.SITE_CONFIG?.concertPack) return;
  // Only the project's own server lists imported models. Static hosts have none.
  await window.__mygoBackendProbe?.catch?.(() => {});
  if (!window.__mygoBackend) return;
  const ROOT = './assets/local-models/', KEEP = matchMedia('(pointer: coarse)').matches ? 6 : 10;
  const list = await fetch(ROOT + 'index.json', {cache:'no-cache'}).then(r => r.ok ? r.json() : []).catch(() => []);
  const models = new Map(list.filter(m => /^[a-z0-9]{1,32}$/.test(m?.id)).map(m => [m.id, m]));
  if (!models.size) return;
  const L = (zh, ja) => window.__I18N?.lang === 'ja' ? ja : zh;
  const PLAIN = '#94abc4';

  const abortError = () => new DOMException('Aborted', 'AbortError');
  const delay = (ms, signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortError()); return; }
    const onAbort = () => { clearTimeout(timer); reject(abortError()); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal?.addEventListener('abort', onAbort, {once: true});
  });
  async function fetchRetry(url, init, retries = 1) {
    const signal = init?.signal;
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await fetch(url, init);
        if (response.ok) return response;
        if (response.status >= 500 && attempt < retries && !signal?.aborted) {
          await delay(300, signal);
          continue;
        }
        throw new Error(url + ' ' + response.status);
      } catch (error) {
        if (signal?.aborted || error?.name === 'AbortError' || attempt >= retries) throw error;
        await delay(300, signal);
      }
    }
  }

  const metaCache = new Map();
  function warm(id) {
    if (!models.has(id) || loaded.has(id) || metaCache.has(id)) return;
    // Ask each time whether it changed. The way a hand holds the stick has to match the page.
    const promise = fetchRetry(ROOT + id + '/model.json', {cache: 'no-cache', priority: 'low'}).then(r => r.json());
    metaCache.set(id, promise);
    promise.catch(() => { if (metaCache.get(id) === promise) metaCache.delete(id); });
  }

  // `priority`: whom one is with can wait for one's own character, and for the video.
  async function load(id, signal, priority) {
    const base = ROOT + id + '/';
    const metaPromise = metaCache.get(id) || fetchRetry(base + 'model.json', {cache: 'no-cache', signal, priority}).then(r => r.json());
    const model = await metaPromise;
    if (signal?.aborted) throw abortError();
    const created = [];
    const bufPromise = fetchRetry(base + 'geometry.bin' + (model.version || model.bytes ? '?v=' + (model.version || model.bytes) : ''), {signal, priority}).then(r => r.arrayBuffer());
    bufPromise.catch(() => {});
    const textures = new Map();
    const texture = file => {
      if (!textures.has(file)) textures.set(file, (async () => {
        const blob = await fetchRetry(base + file, {signal, priority}).then(r => r.blob());
        if (signal?.aborted) throw abortError();
        const objectUrl = URL.createObjectURL(blob);
        const img = await new Promise((resolve, reject) => {
          const image = new Image();
          image.decoding = 'async';
          image.onload = () => { URL.revokeObjectURL(objectUrl); resolve(image); };
          image.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error(file + ' decode failed')); };
          image.src = objectUrl;
        });
        const map = new T.Texture(img);
        map.format = /\.jpe?g($|\?)/i.test(file) ? T.RGBFormat : T.RGBAFormat;
        map.anisotropy = 4;
        map.wrapS = map.wrapT = T.RepeatWrapping;
        map.needsUpdate = true;
        created.push(map);
        return map;
      })());
      return textures.get(file);
    };
    try {
      for (const part of model.meshes) for (const file of [part.map, part.shade, part.sheen, part.halo?.picture]) if (file) texture(file).catch(() => {});
      const buffer = await bufPromise;
      if (signal?.aborted) throw abortError();
      const read = ([offset, size], Type = Float32Array) => new Type(buffer, offset, size);
      const byName = {}, bones = [];
      for (const [name, position] of Object.entries(model.joints)) {
        const bone = byName[name] = new T.Object3D();
        bone.name = name;
        bone.position.fromArray(position);
        bone.updateMatrixWorld(true);
        bones.push(bone);
      }
      const faces = [];
      const skins = await Promise.all(model.meshes.map(async part => {
        const [map, shade, sheen, halo] = await Promise.all([texture(part.map), texture(part.shade), part.sheen && texture(part.sheen), part.halo && texture(part.halo.picture)]);
        if (halo) { halo.minFilter = T.LinearFilter; halo.generateMipmaps = false; halo.anisotropy = 1; }
        // Rows of light, one for each kind of cloth. They must not run into each other.
        if (sheen) { sheen.wrapS = sheen.wrapT = T.ClampToEdgeWrapping; sheen.minFilter = T.LinearFilter; sheen.generateMipmaps = false; sheen.anisotropy = 1; }
        const geometry = new T.BufferGeometry();
        const attribute = (name, view, size) => geometry.setAttribute(name, new T.BufferAttribute(view, size));
        attribute('position', read(part.position), 3);
        attribute('normal', read(part.normal), 3);
        attribute('uv', read(part.uv), 2);
        attribute('skinIndex', read(part.joints, Uint8Array), 4);
        attribute('skinWeight', read(part.weights), 4);
        // Which way and how far the outline goes at each point, and how far it stays in front.
        if (part.edge) geometry.setAttribute('edge', new T.BufferAttribute(read(part.edge, Int8Array), 4, true));
        // The colour of the outline there, then two numbers in one byte: light along the edge, and a row of the sheen.
        if (part.ink) geometry.setAttribute('ink', new T.BufferAttribute(read(part.ink, Uint8Array), 4, true));
        // Along which strand the light on the hair is broken up.
        if (part.strand) attribute('strand', read(part.strand), 2);
        geometry.setIndex(new T.BufferAttribute(read(part.index, Uint16Array), 1));
        // An iris is painted on in two layers: itself with soft edges, then its light.
        const layer = part.mode === 'eye' || part.mode === 'glint';
        const material = new T.MeshBasicMaterial({
          map, side:part.double ? T.DoubleSide : T.FrontSide, alphaTest:part.mode === 'cutout' ? .5 : 0,
          transparent:layer, depthWrite:!layer, blending:part.mode === 'glint' ? T.AdditiveBlending : T.NormalBlending
        });
        // Some models bring the colour of their outline, and the middle of the head for the light on the hair.
        // Others say which game's way of shading they are made for.
        if (part.line || part.ring || part.style) material.userData.look = {line:part.line, ring:part.ring, style:part.style, skin:part.skin, plain:part.plain, sheen, ink:!!part.ink, halo:halo && {...part.halo, picture:halo}};
        // createAudienceAvatars reads the painted shadow map through this hook.
        material.onBeforeCompile = program => {
          program.uniforms.inkTone = {value:shade};
          program.uniforms.skinTint = {value:1};
        };
        const skin = {name:part.name, geometry, material, skeleton:{bones}};
        if (part.blink || part.cheer) {
          const zero = new Float32Array(part.count * 3);
          // The avatar blinks with channel 0 and opens the mouth with channel 14.
          geometry.morphAttributes.position = [part.blink, part.cheer]
            .map(shape => new T.BufferAttribute(shape ? read(shape) : zero, 3));
          faces.push({skin, active:[0, 14]});
        }
        return skin;
      }));
      const maps = await Promise.all(textures.values());
      if (signal?.aborted) throw abortError();
      // The gameplay skeleton has one height. Scale each idol to it as a whole,
      // so tall and short figures keep their own proportions.
      return {mesh:new T.Object3D(), byName, skins, faces, neck:new T.Vector3().fromArray(model.neck),
        scale:1.256 / model.neck[1], grip:model.grip, cloth:model.cloth, cheer:model.cheer, maps, release() { for (const map of maps) map.dispose(); }};
    } catch (error) {
      for (const map of created) map.dispose();
      throw error;
    }
  }

  // The page opens on the character once it has been drawn, see the curtain in index.html.
  const shown = () => requestAnimationFrame(() => requestAnimationFrame(() => window.__curtain?.('look')));
  const loaded = new Map(), inFlight = new Map(), pending = new Set(), failed = new Set(), used = new Map();
  const wanted = () => window.__playerRig.avatar;
  // Sending a character's pictures to the graphics card and building its shaders takes a tenth of a second and
  // more, and in a room several arrive one after the other, just as the video begins. So it is done a little on
  // every picture. Behind the curtain nobody sees it, and all at once is sooner.
  const arriving = [];
  function* unpack(id, actor) {
    for (const map of actor.maps) { yield; painter.initTexture(map); }
    yield;
    yield* fans.bring(id, actor);
  }
  function settle(id, actor, signal) {
    if (document.querySelector('#loader:not(.off)')) { fans.add(id, actor); return true; }
    return new Promise((done, fail) => arriving.push({steps:unpack(id, actor), signal, done, fail}));
  }
  let painter;
  function unpackSome(renderer) {
    painter = renderer;
    const until = performance.now() + 4;
    while (arriving.length) {
      const {steps, signal, done, fail} = arriving[0];
      try {
        const step = signal.aborted ? steps.return() : steps.next();
        if (step.done) { arriving.shift(); done(!signal.aborted); }
        if (step.value || performance.now() > until) return;
      } catch (error) { arriving.shift(); fail(error); }
    }
  }
  function request(id, own = false) {
    if (!models.has(id) || loaded.has(id) || failed.has(id)) return;
    if (inFlight.has(id)) {
      if (!own) inFlight.get(id).peer = true;
      return;
    }
    const controller = new AbortController();
    inFlight.set(id, {controller, peer: !own});
    pending.add(id);
    mark();
    load(id, controller.signal, own || id === wanted() ? 'high' : 'low').then(async actor => {
      let there = false;
      try { there = !controller.signal.aborted && await settle(id, actor, controller.signal); }
      finally { if (!there) actor.release(); }
      if (!there) return;
      loaded.set(id, actor);
      used.set(id, performance.now());
      evict();
    }).catch(error => {
      if (controller.signal.aborted || error?.name === 'AbortError') return;
      failed.add(id);
      if (id === wanted()) window.__toast?.(L('模型加载失败，再选一次可以重试', 'モデルを読み込めませんでした。もう一度選ぶと再試行します'));
      console.warn('Audience avatar unavailable: ' + id, error.message);
    }).finally(() => {
      if (id === wanted()) shown();
      if (inFlight.get(id)?.controller === controller) {
        inFlight.delete(id);
        pending.delete(id);
      }
      mark();
    });
  }
  function evict() {
    const now = performance.now();
    const idle = [...loaded.keys()].filter(id => id !== wanted() && now - used.get(id) > 3000)
      .sort((a, b) => used.get(a) - used.get(b));
    while (loaded.size > KEEP && idle.length) {
      const id = idle.shift();
      fans.remove(id);
      loaded.get(id).release();
      loaded.delete(id);
    }
  }

  const fans = window.createAudienceAvatars(T, {}, {
    personal:true, first:'haruka', request, open:() => page.toggle(),
    members:Object.fromEntries([...models.values()].map(m => [m.id, [m.name, m.color || PLAIN, m.name]]))
  });
  // The crowd goes with the player's own figure: real people beside a character, simple figures beside the simple one.
  // Who wants simple figures beside a character too can choose so in the settings.
  const scene = window.__scene;
  let audience;
  scene?.traverse(x => { if (x.userData.avatars) audience = x; });
  const crowd = audience && window.createAudiencePeople?.(T, audience, ROOT + 'crowd/');
  const PEOPLE_KEY = 'imas.people.v1', peopleSwitch = $('crowdPeople');
  const offer = on => { for (const id of ['crowdPeopleRow', 'crowdPeopleHint']) if ($(id)) $(id).hidden = !on; };
  if (crowd && peopleSwitch) {
    try { peopleSwitch.checked = localStorage.getItem(PEOPLE_KEY) !== '0'; } catch {}
    peopleSwitch.addEventListener('change', () => { try { localStorage.setItem(PEOPLE_KEY, peopleSwitch.checked ? '1' : '0'); } catch {} });
    offer(true);
  }
  let crowdLoad, crowdOver = false;
  const loadCrowd = () => crowdLoad ??= Promise.resolve(crowd?.load()).catch(error => { offer(false); console.warn('Crowd people unavailable: ' + error.message); }).finally(() => { crowdOver = true; });
  const cues = {house:.5, front:.7, rim:.45, side:.3, phase:0};
  window.imasFans = {
    player(rig, facing, pid) {
      if (loaded.has(rig.avatar)) used.set(rig.avatar, performance.now());
      fans.player(rig, facing, pid);
    },
    draw(scene, camera, audience, clock, renderer) {
      cues.phase = clock;
      unpackSome(renderer);
      const real = peopleSwitch?.checked !== false && loaded.has(wanted());
      if (real) loadCrowd();
      crowd?.show(real && crowd.ready);
      if (crowd?.shown) crowd.draw(scene, camera, renderer);
      fans.draw(scene, camera, audience, clock, cues, renderer);
    },
    crowd,
    // Whether any of these characters, or the people around them, are still to come.
    busy: ids => ids.some(id => models.has(id) && !loaded.has(id) && !failed.has(id)) || !!crowdLoad && !crowdOver,
    rest() { crowd?.show(false); } // A concert with its own audience.
  };

  const page = window.createCharacterSelect([...models.values()], {
    root:ROOT, current:wanted, warm,
    state:id => pending.has(id) ? 'loading' : failed.has(id) ? 'failed' : '',
    wear(id) {
      for (const [oldId, entry] of inFlight) {
        if (oldId !== id && !entry.peer) {
          entry.controller.abort();
          inFlight.delete(oldId);
          pending.delete(oldId);
        }
      }
      failed.delete(id);
      fans.select(id);
      if (id) request(id, true);
      mark();
    }
  });
  function mark() { page?.paint(); }
  if (wanted()) request(wanted(), true);
  mark();
  return inFlight.has(wanted());
})().then(coming => { if (!coming) window.__curtain?.('look'); }, error => { window.__curtain?.('look'); throw error; });
