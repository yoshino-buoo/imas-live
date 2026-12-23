// Audience avatars imported on this machine by scripts/import-fan-model.py,
// with a menu to choose between them. They stand in the crowd area, so they
// work with a background video. A model is only downloaded once somebody in
// view wears it, and the least recently worn ones are released again.
(async () => {
  'use strict';
  const T = window.THREE, $ = id => document.getElementById(id);
  if (!T || !window.createAudienceAvatars || window.SITE_CONFIG?.concertPack) return;
  // Only the project's own server lists imported models. Static hosts have none.
  await window.__mygoBackendProbe?.catch?.(() => {});
  if (!window.__mygoBackend) return;
  const ROOT = './assets/local-models/', KEEP = 4;
  const list = await fetch(ROOT + 'index.json', {cache:'no-cache'}).then(r => r.ok ? r.json() : []).catch(() => []);
  const models = new Map(list.filter(m => /^[a-z0-9]{1,32}$/.test(m?.id)).map(m => [m.id, m]));
  if (!models.size) return;
  const L = (zh, ja) => window.__I18N?.lang === 'ja' ? ja : zh;
  const nameOf = model => L(model.zh, model.name);
  const PLAIN = '#94abc4';

  async function load(id) {
    const base = ROOT + id + '/';
    const get = async file => {
      const response = await fetch(base + file, {cache:'no-cache'});
      if (!response.ok) throw new Error(file + ' ' + response.status);
      return response;
    };
    const [model, buffer] = await Promise.all([get('model.json').then(r => r.json()), get('geometry.bin').then(r => r.arrayBuffer())]);
    const read = ([offset, size], Type = Float32Array) => new Type(buffer, offset, size);
    const loader = new T.TextureLoader(), textures = new Map();
    const texture = file => {
      if (!textures.has(file)) textures.set(file, loader.loadAsync(base + file).then(map => {
        map.anisotropy = 4;
        map.wrapS = map.wrapT = T.RepeatWrapping;
        return map;
      }));
      return textures.get(file);
    };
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
      const [map, shade] = await Promise.all([texture(part.map), texture(part.shade)]);
      const geometry = new T.BufferGeometry();
      const attribute = (name, view, size) => geometry.setAttribute(name, new T.BufferAttribute(view, size));
      attribute('position', read(part.position), 3);
      attribute('normal', read(part.normal), 3);
      attribute('uv', read(part.uv), 2);
      attribute('skinIndex', read(part.joints, Uint8Array), 4);
      attribute('skinWeight', read(part.weights), 4);
      geometry.setIndex(new T.BufferAttribute(read(part.index, Uint16Array), 1));
      const material = new T.MeshBasicMaterial({
        map, side:part.double ? T.DoubleSide : T.FrontSide, alphaTest:part.mode === 'cutout' ? .5 : 0
      });
      // createAudienceAvatars reads the painted shadow map through this hook.
      material.onBeforeCompile = program => {
        program.uniforms.inkTone = {value:shade};
        program.uniforms.celInfo = {value:new T.Vector4(-.1, .05, .3, .85)};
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
    // The gameplay skeleton has one height. Scale each idol to it as a whole,
    // so tall and short figures keep their own proportions.
    return {mesh:new T.Object3D(), byName, skins, faces, neck:new T.Vector3().fromArray(model.neck),
      scale:1.256 / model.neck[1], release() { for (const map of maps) map.dispose(); }};
  }

  const loaded = new Map(), pending = new Set(), failed = new Set(), used = new Map();
  const wanted = () => window.__playerRig.avatar;
  function request(id) {
    if (!models.has(id) || loaded.has(id) || pending.has(id) || failed.has(id)) return;
    pending.add(id);
    mark();
    load(id).then(actor => {
      loaded.set(id, actor);
      used.set(id, performance.now());
      fans.add(id, actor);
      evict();
    }).catch(error => {
      failed.add(id);
      console.warn('Audience avatar unavailable: ' + id, error.message);
    }).finally(() => { pending.delete(id); mark(); });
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
    personal:true, request, open:() => toggle(),
    members:Object.fromEntries([...models.values()].map(m => [m.id, [m.name, m.color || PLAIN, m.zh]]))
  });
  const cues = {house:.5, front:.7, rim:.45, side:.3, phase:0};
  window.imasFans = {
    player(rig, facing, pid) {
      if (loaded.has(rig.avatar)) used.set(rig.avatar, performance.now());
      fans.player(rig, facing, pid);
    },
    draw(scene, camera, audience, clock) {
      cues.phase = clock;
      fans.draw(scene, camera, audience, clock, cues);
    }
  };

  // ---- Menu --------------------------------------------------------------
  const button = $('audienceAvatar'), panel = document.createElement('div');
  panel.id = 'avatarPanel';
  panel.className = 'sheet';
  panel.dataset.nosnippet = '';
  panel.setAttribute('role', 'dialog');
  $('vidPanel').after(panel);
  window.panels?.decorate(panel);
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', panel.id);
  button.setAttribute('aria-expanded', 'false');
  const cards = [];
  function card(id) {
    const node = document.createElement('button'), face = document.createElement('i'), label = document.createElement('span');
    node.type = 'button';
    node.className = 'avCard';
    if (id) {
      const image = new Image(96, 96);
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      image.src = ROOT + id + '/portrait.webp';
      face.append(image);
    } else face.textContent = '👤';
    node.style.setProperty('--ring', id && models.get(id).color || PLAIN);
    node.append(face, label);
    node.addEventListener('click', () => {
      failed.delete(id);
      fans.select(id);
      if (id) request(id);
      mark();
    });
    cards.push({id, node, label});
    return node;
  }
  const grid = document.createElement('div');
  grid.className = 'avGrid';
  grid.append(card(undefined), ...[...models.keys()].map(card));
  panel.append(grid);
  function mark() {
    const current = wanted();
    button.style.setProperty('--face', current ? `url("${new URL(ROOT + current + '/portrait.webp', document.baseURI)}")` : 'none');
    panel.setAttribute('aria-label', L('选择人物', 'キャラクターを選択'));
    for (const {id, node, label} of cards) {
      const name = id ? nameOf(models.get(id)) : L('简易人物', 'シンプル');
      label.textContent = failed.has(id) ? L('加载失败，点此重试', '読み込み失敗・再試行') : name;
      node.title = name;
      node.classList.toggle('on', id === current);
      node.classList.toggle('loading', pending.has(id));
      node.setAttribute('aria-pressed', String(id === current));
    }
    button.classList.toggle('loading', pending.has(current));
  }
  function toggle(open = !panel.classList.contains('open')) {
    // Their buttons also close this panel, so clear the others before opening.
    if (open) window.panels?.closeOthers(panel.id);
    panel.classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
    if (open) mark();
  }
  for (const id of ['setBtn', 'vidBtn', 'bgmBtn', 'roomBtn', 'hudBtn', 'cPenCol']) $(id)?.addEventListener('click', () => toggle(false));
  // Space and Enter press cards instead of jumping. Escape is left to panels.js.
  panel.addEventListener('keydown', event => { if (event.key !== 'Escape') event.stopPropagation(); });
  window.addEventListener('langchange', mark);
  if (wanted()) request(wanted());
  mark();
})();
