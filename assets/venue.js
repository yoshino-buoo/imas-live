// The hall round the stage, an invented one: foam on both side walls, lighting bridges,
// hanging speakers and a worn floor, with a little light from the screen on them. The
// people take on a trace of its hue and a faint outline, see audience-avatars.js.
(() => {
  'use strict';
  const T = window.THREE;
  if (!T) return;
  const {radial, white} = window.__glowTextures;

  // ---- What the screen shows, as three colours -------------------------------------
  const light = window.__screenLight = {
    left:{value:new T.Vector3()}, mid:{value:new T.Vector3()}, right:{value:new T.Vector3()},
    at:{value:new T.Vector3(0, 2.8, -2.6)}
  };
  const goal = [new T.Vector3(), new T.Vector3(), new T.Vector3()], unreadable = new Set();
  const COLUMNS = 6, ROWS = 4;
  let small = null, sampled = -1;
  function paper() {
    const canvas = document.createElement('canvas');
    canvas.width = COLUMNS;
    canvas.height = ROWS;
    return canvas.getContext('2d', {willReadFrequently:true});
  }
  function sample(sign, time) {
    const video = window.__biliOn ? document.querySelector('#biliScreen video') : null;
    const source = window.__biliOn ? video : sign, name = video ? video.currentSrc || 'stream' : '';
    if (source && !(video && (video.readyState < 2 || unreadable.has(name)))) {
      try {
        small ??= paper();
        small.drawImage(source, 0, 0, COLUMNS, ROWS);
        const pixels = small.getImageData(0, 0, COLUMNS, ROWS).data;
        for (const [side, colour] of goal.entries()) {
          let r = 0, g = 0, b = 0;
          for (let y = 0; y < ROWS; y++) for (let x = side * 2; x < side * 2 + 2; x++) {
            const i = (y * COLUMNS + x) * 4;
            r += pixels[i]; g += pixels[i + 1]; b += pixels[i + 2];
          }
          colour.set(r, g, b).multiplyScalar(1 / (ROWS * 2 * 255));
          // A picture is seldom vivid on average. Bring its hue out a little.
          const grey = (colour.x + colour.y + colour.z) / 3;
          colour.set(grey + (colour.x - grey) * 1.7, grey + (colour.y - grey) * 1.7, grey + (colour.z - grey) * 1.7).clampScalar(0, 1);
        }
        return;
      } catch {
        // Players of other sites keep their picture to themselves.
        if (video) unreadable.add(name);
        small = null;
      }
    }
    const drift = .5 + .5 * Math.sin(time * .11);
    for (const [side, colour] of goal.entries()) colour.set(.30 + .05 * drift, .34 + .03 * side, .46 - .05 * drift);
  }
  const POOL = `
    vec3 screenAt(float x) {
      return x < 0. ? mix(screenMid, screenLeft, clamp(-x*.22, 0., 1.)) : mix(screenMid, screenRight, clamp(x*.22, 0., 1.));
    }`;
  // Lets the screen light a Lambert or Phong surface: the sides turned to it, and the outline.
  function lit(material, strength = 1, edge = 1) {
    // Materials of one kind would otherwise all share the first one's strength.
    material.customProgramCacheKey = () => `hall ${strength} ${edge}`;
    material.onBeforeCompile = program => {
      Object.assign(program.uniforms, {screenLeft:light.left, screenMid:light.mid, screenRight:light.right, screenFrom:light.at});
      program.vertexShader = 'varying vec3 vHallNormal, vHallAt, vHallView;\n' + program.vertexShader
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 hallAt = vec4(transformed, 1.); vec3 hallNormal = normal;
          #ifdef USE_INSTANCING
            hallAt = instanceMatrix * hallAt; hallNormal = mat3(instanceMatrix) * hallNormal;
          #endif
          vHallAt = (modelMatrix * hallAt).xyz; vHallNormal = mat3(modelMatrix) * hallNormal; vHallView = -mvPosition.xyz;`);
      program.fragmentShader = `varying vec3 vHallNormal, vHallAt, vHallView;
        uniform vec3 screenLeft, screenMid, screenRight, screenFrom;${POOL}
        ` + program.fragmentShader.replace('#include <envmap_fragment>', `#include <envmap_fragment>
          {
            vec3 toScreen = screenFrom - vHallAt;
            float far = length(toScreen); toScreen /= far;
            vec3 hallNormal = normalize(vHallNormal);
            float turned = max(dot(hallNormal, toScreen), 0.);
            float rim = pow(1. - abs(dot(normalize((viewMatrix*vec4(hallNormal,0.)).xyz), normalize(vHallView))), 3.);
            float reach = 1. / (1. + .018*far*far);
            outgoingLight += screenAt(vHallAt.x) * reach * ${strength.toFixed(2)} * (turned*(.10 + diffuseColor.rgb*.9) + rim*smoothstep(-.5,.4,dot(hallNormal,toScreen))*${(.34 * edge).toFixed(2)});
          }`);
    };
    return material;
  }

  // The stage lights as they are on average, for what stands beside a video: metal keeps its
  // shape and its shine, but it does not flash. `lamps` are two colours with their places.
  function steady(material, lamps, specular, shininess, strength, edge) {
    lit(material, strength, edge);
    const before = material.onBeforeCompile, key = [specular, shininess, strength, edge].join(' ');
    material.customProgramCacheKey = () => 'steady ' + key;
    material.onBeforeCompile = program => {
      before(program);
      lamps.forEach(({colour, at}, i) => { program.uniforms['steadyColour' + i] = {value:colour}; program.uniforms['steadyAt' + i] = {value:at}; });
      program.fragmentShader = `uniform vec3 steadyColour0, steadyColour1, steadyAt0, steadyAt1;
        void steadyLamp(vec3 at, vec3 colour, float reach, vec3 where, vec3 n, vec3 eye, inout vec3 diffuse, inout vec3 shine) {
          vec3 way = (viewMatrix*vec4(at - where, 0.)).xyz;
          float far = length(way); way /= far;
          vec3 light = colour*max(dot(n, way), 0.)*max(0., 1. - far/reach);
          diffuse += light;
          shine += light*pow(max(dot(n, normalize(way + eye)), 0.), ${shininess.toFixed(1)});
        }
      ` + program.fragmentShader.replace('#include <envmap_fragment>', `{
          vec3 n = normalize((viewMatrix*vec4(normalize(vHallNormal), 0.)).xyz), eye = normalize(vHallView);
          vec3 diffuse = mix(vec3(.024, .019, .038), vec3(.212, .185, .282), normalize(vHallNormal).y*.5 + .5), shine = vec3(0.);
          steadyLamp(steadyAt0, steadyColour0*1.15, 13., vHallAt, n, eye, diffuse, shine);
          steadyLamp(steadyAt1, steadyColour1*1.15, 13., vHallAt, n, eye, diffuse, shine);
          steadyLamp(vec3(0., 4.6, -.6), vec3(1.15, 1.03, 1.08), 16., vHallAt, n, eye, diffuse, shine);
          steadyLamp(vec3(0., 4.6, 4.5), (steadyColour0 + steadyColour1)*.32, 18., vHallAt, n, eye, diffuse, shine);
          outgoingLight = outgoingLight*diffuse + shine*vec3(${specular.map(v => (v * (shininess / 8 + .25)).toFixed(3)).join(',')});
        }
        #include <envmap_fragment>`);
    };
    return material;
  }

  // The light setting's stand-in for a material: the same paint, lit at the corners only,
  // without shine, relief or the screen's glow. What it cannot do, it keeps as it is.
  const stand = new Map();
  function plain(material) {
    if (!material.isMeshPhongMaterial && !material.isMeshLambertMaterial) return material;
    if (!stand.has(material)) {
      const cheap = new T.MeshLambertMaterial({color:material.color, map:material.map, vertexColors:material.vertexColors, side:material.side});
      // Metal without its shine would be too dark.
      if (material.specular) cheap.color.multiplyScalar(1 + material.specular.g);
      stand.set(material, cheap);
    }
    return stand.get(material);
  }

  // ---- Shapes ------------------------------------------------------------------------
  // Several simple solids as one, so each kind of thing is a single draw.
  function join(list, pictured) {
    const parts = list.map(item => (item.geometry || item).toNonIndexed ? {g:(item.geometry || item), c:item.colour} : item);
    const position = [], normal = [], colour = [], uv = [];
    for (const {g, c} of parts) {
      const flat = g.index ? g.toNonIndexed() : g;
      for (const [name, into] of [['position', position], ['normal', normal]]) for (const v of flat.attributes[name].array) into.push(v);
      if (pictured) for (const v of flat.attributes.uv.array) uv.push(v);
      for (let i = 0; i < flat.attributes.position.count; i++) colour.push(...(c || [1, 1, 1]));
    }
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    out.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
    out.setAttribute('color', new T.Float32BufferAttribute(colour, 3));
    if (pictured) out.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    return out;
  }
  const box = (w, h, d, x, y, z, colour, turn = [0, 0, 0]) => {
    const g = new T.BoxGeometry(w, h, d);
    g.rotateX(turn[0]); g.rotateY(turn[1]); g.rotateZ(turn[2]);
    g.translate(x, y, z);
    return {geometry:g, colour};
  };

  // ---- The hall ----------------------------------------------------------------------
  const STEEL = [.170, .195, .265], SIDE = 9.4;
  function bridge(parts, lamps, y, z, width) {
    for (const [dy, dz] of [[0, -.17], [0, .17], [.3, 0]]) parts.push(box(width, .045, .045, 0, y + dy, z + dz, STEEL));
    for (let x = -width / 2, up = 1; x < width / 2 - .01; x += .42, up = -up) {
      for (const dz of [-.17, .17]) parts.push(box(.52, .022, .022, x + .21, y + .15, z + dz * .5, STEEL, [0, 0, up * .62]));
    }
    for (let x = -width / 2 + .7; x < width / 2; x += 1.35) {
      parts.push(box(.17, .2, .2, x, y - .2, z, STEEL, [.5, 0, 0]));
      lamps.push([x, y - .28, z - .08]);
    }
  }
  function speakers(parts, x, z) {
    for (let i = 0; i < 9; i++) {
      const bend = i * i * .013, y = 6.35 - i * .265;
      parts.push(box(.92, .245, .46, x, y, z + bend * .9, [.040, .046, .064], [bend, 0, 0]));
      parts.push(box(.80, .17, .02, x, y, z + bend * .9 + .235, [.075, .084, .108], [bend, 0, 0]));
    }
    parts.push(box(.05, 1.3, .05, x - .3, 7.1, z, STEEL), box(.05, 1.3, .05, x + .3, 7.1, z, STEEL));
  }

  // A worn surface: seams, scuffs and dust, painted here.
  function worn(size, base, draw) {
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
    canvas.width = canvas.height = size;
    g.fillStyle = base;
    g.fillRect(0, 0, size, size);
    let seed = 11;
    draw(g, () => (seed = seed * 16807 % 2147483647) / 2147483647);
    const map = new T.CanvasTexture(canvas);
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = 4;
    return map;
  }
  const floorMap = () => worn(512, '#8d8d8d', (g, random) => {
    for (let i = 0; i < 900; i++) {
      const tone = 110 + random() * 80 | 0;
      g.fillStyle = `rgba(${tone},${tone},${tone + 6},.10)`;
      g.fillRect(random() * 512, random() * 512, 2 + random() * 26, 1 + random() * 3);
    }
    for (let i = 0; i < 46; i++) {
      g.strokeStyle = `rgba(${random() < .5 ? '40,40,46' : '205,205,214'},${.10 + random() * .16})`;
      g.lineWidth = .6 + random() * 1.8;
      const x = random() * 512, y = random() * 512, a = random() * 6.3, l = 8 + random() * 46;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * .6, y + Math.sin(a) * l * .4, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    g.strokeStyle = 'rgba(26,26,32,.85)';
    g.lineWidth = 3;
    g.strokeRect(0, 0, 512, 512);
  });
  const metalMap = () => worn(256, '#c9ccd2', (g, random) => {
    for (let i = 0; i < 420; i++) {
      g.strokeStyle = `rgba(${random() < .62 ? '96,100,112' : '255,255,255'},${.08 + random() * .22})`;
      g.lineWidth = .5 + random();
      const x = random() * 256, y = random() * 256;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (random() - .5) * 12, y + 3 + random() * 26); g.stroke();
    }
  });
  const railMaterial = () => lit(new T.MeshPhongMaterial({color:0x7f8898, map:metalMap(), specular:0x2c3444, shininess:30}), .45, .5);

  // The sound-deadening walls of a small club: charcoal foam in square panels, the wedges
  // of one lying across those of the next, above boards that are painted black.
  const PANEL = .6, SHEET = 4; // metres a panel is wide, panels in one picture each way
  function foam() {
    const size = 1024, tile = size / SHEET, sheet = draw => {
      const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
      canvas.width = canvas.height = size;
      draw(g);
      const map = new T.CanvasTexture(canvas);
      map.wrapS = map.wrapT = T.RepeatWrapping;
      map.anisotropy = 8;
      return map;
    };
    let seed = 23;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const each = action => { for (let y = 0; y < SHEET; y++) for (let x = 0; x < SHEET; x++) action(x * tile, y * tile, (x + y) % 2); };
    const WEDGES = 7, gap = 3;
    const wedges = (g, x, y, across, stops) => {
      const step = (tile - 2 * gap) / WEDGES;
      for (let k = 0; k < WEDGES; k++) {
        const from = (across ? y : x) + gap + k * step, fade = across ? g.createLinearGradient(0, from, 0, from + step) : g.createLinearGradient(from, 0, from + step, 0);
        for (const [at, colour] of stops) fade.addColorStop(at, colour);
        g.fillStyle = fade;
        if (across) g.fillRect(x + gap, from, tile - 2 * gap, step + .5); else g.fillRect(from, y + gap, step + .5, tile - 2 * gap);
      }
    };
    const height = sheet(g => {
      g.fillStyle = '#000';
      g.fillRect(0, 0, size, size);
      each((x, y, across) => wedges(g, x, y, across, [[0, '#1c1c1c'], [.5, '#ffffff'], [1, '#1c1c1c']]));
    });
    const colour = sheet(g => {
      g.fillStyle = '#101012';
      g.fillRect(0, 0, size, size);
      each((x, y, across) => {
        const tone = 118 + random() * 26 | 0, low = tone * .42 | 0;
        wedges(g, x, y, across, [[0, `rgb(${low},${low},${low + 2})`], [.5, `rgb(${tone},${tone},${tone + 4})`], [1, `rgb(${low},${low},${low + 2})`]]);
      });
      // Open pores, a little dust.
      for (let i = 0; i < 26000; i++) {
        g.fillStyle = random() < .7 ? 'rgba(0,0,0,.20)' : 'rgba(210,210,220,.07)';
        g.fillRect(random() * size, random() * size, 1 + random() * 1.6, 1 + random() * 1.6);
      }
    });
    return {height, colour};
  }
  function walls() {
    const LENGTH = 25.2, LOW = 1.2, HIGH = 7.8, {height, colour} = foam(), made = [];
    const panels = new T.PlaneGeometry(LENGTH, HIGH, 20, 6), uv = panels.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * LENGTH / PANEL / SHEET, uv.getY(i) * HIGH / PANEL / SHEET);
    // Foam has no shine at all; the wedges only show where light falls across them.
    const soft = new T.MeshPhongMaterial({color:0x4a4c55, map:colour, bumpMap:height, bumpScale:.035, specular:0x000000, shininess:1});
    const boards = [], strip = LENGTH / 10;
    for (let k = 0; k < 10; k++) boards.push(box(strip - .012, LOW - .06, .04, -LENGTH / 2 + (k + .5) * strip, LOW / 2 - .02, 0, k % 2 ? [.052, .054, .062] : [.046, .048, .056]));
    boards.push(box(LENGTH, .07, .075, 0, LOW, .01, [.075, .078, .09]));
    const wood = new T.MeshPhongMaterial({color:0xffffff, vertexColors:true, specular:0x14161c, shininess:18}), base = join(boards);
    for (const side of [-1, 1]) for (const [g, material, y] of [[panels, soft, LOW + HIGH / 2], [base, wood, 0]]) {
      const m = new T.Mesh(g, material);
      m.rotation.y = -side * Math.PI / 2;
      m.position.set(side * SIDE, y, 3.4);
      m.updateMatrix();
      m.matrixAutoUpdate = false;
      m.name = 'Club wall';
      made.push(m);
    }
    return made;
  }

  // ---- Beams of light: a bright core in a soft cone, with haze drifting through -------
  const beamTime = {value:0}, soft = {value:1}, hazy = {value:1}, beamWall = {value:-2.6};
  function beam(program) {
    Object.assign(program.uniforms, {beamTime, soft, hazy, beamWall});
    program.vertexShader = 'varying vec3 vBeamNormal, vBeamView, vBeamAt, vBeamAxis; varying float vBeam;\n' + program.vertexShader
      .replace('#include <project_vertex>', `#include <project_vertex>
        vBeamNormal = normalMatrix*normal; vBeamView = -mvPosition.xyz; vBeam = clamp(-position.y/10., 0., 1.);
        vBeamAt = (modelMatrix*vec4(position, 1.)).xyz; vBeamAxis = normalMatrix*vec3(0., 1., 0.);`);
    program.fragmentShader = `varying vec3 vBeamNormal, vBeamView, vBeamAt, vBeamAxis; varying float vBeam;
      uniform float beamTime, soft, hazy, beamWall;
      float haze(vec3 p) {
        return .5 + .25*sin(p.x*1.9 + p.y*1.3 + beamTime*.31) * sin(p.y*2.3 - p.z*1.7 - beamTime*.23)
          + .25*sin(p.x*4.1 - p.y*3.3 + p.z*2.9 - beamTime*.47);
      }
    ` + program.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        if (soft > .5) {
          float across = abs(dot(normalize(vBeamNormal), normalize(vBeamView)));
          float body = across*across, core = body*body*body*body;
          float along = pow(1. - vBeam, 1.25) * smoothstep(0., .02, vBeam);
          // Looking along a beam there is no side to see, only a round patch. Let it go.
          float end = abs(dot(normalize(vBeamAxis), normalize(vBeamView)));
          along *= 1. - .9*smoothstep(.86, .995, end);
          // It thins out before the back wall, the deck and the floor instead of being cut off there.
          float ground = .95*smoothstep(-1.2, -1.7, vBeamAt.z)*smoothstep(6.6, 6., abs(vBeamAt.x));
          along *= smoothstep(0., .9, vBeamAt.z - beamWall) * smoothstep(0., .7, vBeamAt.y - ground);
          diffuseColor.a *= (.60*body + 1.15*core) * along * (hazy > .5 ? .45 + 1.1*haze(vBeamAt) : 2.) * smoothstep(.2, 1.6, vBeamView.z);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.), .5*core*(1. - vBeam)*(1. - vBeam));
        }`);
  }
  // The lamp itself, seen through the same haze.
  let halo = null;
  function flare() {
    // Worked out as numbers, see glow-textures.js: Safari adds grain to a canvas picture.
    halo ??= radial(128, 128, white([0, 1], [.08, .72], [.2, .3], [.45, .09], [1, 0]));
    const sprite = new T.Sprite(new T.SpriteMaterial({map:halo, transparent:true, depthWrite:false, blending:T.AdditiveBlending, fog:false}));
    sprite.scale.setScalar(1.5);
    // Where the lamp shines to. The picture always faces the camera and the lamp does not, so it
    // would cut through the glass and leave half of it dark. It counts as nearer than the whole
    // head instead. From behind, only some of the glow is left.
    const aim = sprite.userData.aim = new T.Vector3(0, -1, 0);
    sprite.material.onBeforeCompile = program => {
      program.uniforms.aim = {value:aim};
      program.vertexShader = 'uniform vec3 aim; varying float vFacing;\n' + program.vertexShader
        .replace('gl_Position = projectionMatrix * mvPosition;', `gl_Position = projectionMatrix * mvPosition;
          vec4 middle = modelViewMatrix*vec4(0., 0., 0., 1.);
          vec3 way = normalize((modelViewMatrix*vec4(aim, 0.)).xyz);
          vec4 nearer = projectionMatrix*(middle + vec4(0., 0., .17 + .42*max(0., -way.z), 0.));
          gl_Position.z = nearer.z/nearer.w*gl_Position.w;
          vFacing = mix(.3, 1., smoothstep(-.55, .1, dot(way, normalize(-middle.xyz))));`);
      program.fragmentShader = 'varying float vFacing;\n' + program.fragmentShader
        .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.a *= vFacing;');
    };
    return sprite;
  }

  // Light in the haze about something bright, in that thing's own colour. It fades across
  // x or y, and towards the ends.
  function glow(source, strength, across) {
    const [a, b] = across === 'x' ? ['v.x', 'v.y'] : ['v.y', 'v.x'];
    return new T.ShaderMaterial({
      transparent:true, depthWrite:false, blending:T.AdditiveBlending, side:T.DoubleSide,
      uniforms:{colour:{value:source.color}},
      vertexShader:'varying vec2 v; void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`uniform vec3 colour; varying vec2 v; void main(){float d=1.-abs(${a}); gl_FragColor=vec4(colour*d*d*d*smoothstep(1.,.86,abs(${b}))*${strength.toFixed(2)},1.);}`
    });
  }
  // The front of a lamp: rings of glass, brightest in the middle.
  let glass = null;
  function lens() {
    return glass ??= radial(128, 128, [[0, 255], [.35, 255], [.6, 190], [.62, 120], [.68, 200], [.82, 130], [.84, 80], [.9, 150], [1, 70]].map(([at, tone]) => [at, tone, tone, tone, 1]));
  }

  window.__venue = {light, lit, plain, steady, join, box, worn, glow, lens, railMaterial, beam, flare,
    create({scene, sign, screen, deep}) {
      const root = new T.Group(), parts = [], lamps = [];
      root.name = 'Hall';
      for (const [z, width] of [[1.6, 15], [5.6, 17], [9.8, 17]]) bridge(parts, lamps, 7.1, z, width);
      // Outside the corners of the front truss, which end at 6.9.
      for (const x of [-8.15, 8.15]) speakers(parts, x, deep ? -4.4 : -2.2);
      const hall = new T.Mesh(join(parts), lit(new T.MeshLambertMaterial({color:0xffffff, vertexColors:true}), .7, .3));
      hall.matrixAutoUpdate = false;
      // Lamps on the bridges, only just glowing.
      const bulbs = new T.InstancedMesh(new T.CircleGeometry(.062, 10).rotateX(Math.PI / 2 + .5), new T.MeshBasicMaterial({color:0x2a2f3c}), lamps.length);
      const place = new T.Object3D();
      lamps.forEach((at, i) => { place.position.set(...at); place.updateMatrix(); bulbs.setMatrixAt(i, place.matrix); });

      // As dull and as dark as the old floor: scuffs and seams, but nothing is mirrored in it.
      const floor = new T.MeshLambertMaterial({color:0x0d172d, map:floorMap()});
      floor.map.repeat.set(12, 12);
      root.add(hall, bulbs, ...walls());
      const solids = root.children.filter(m => m !== bulbs).map(m => [m, m.material]);
      scene.add(root);

      let full = true, on = true;
      return {root, floor,
        // The light setting leaves out what costs most on a phone.
        detail(value) {
          full = value;
          bulbs.visible = full;
          hazy.value = full ? 1 : 0;
          for (const [m, material] of solids) m.material = full ? material : plain(material);
        },
        // The old scene has none of this, and no light from the screen either.
        show(value) {
          on = value;
          soft.value = on ? 1 : 0;
          if (!on) for (const side of ['left', 'mid', 'right']) light[side].value.set(0, 0, 0);
        },
        update(time, delta, shown) {
          root.visible = shown && on;
          if (!on) return;
          beamTime.value = time;
          if (time - sampled > (full ? .16 : .4) || time < sampled) { sampled = time; sample(sign, time); }
          const ease = 1 - Math.exp(-delta * 3);
          light.left.value.lerp(goal[0], ease);
          light.mid.value.lerp(goal[1], ease);
          light.right.value.lerp(goal[2], ease);
          light.at.value.copy(screen.position);
          beamWall.value = screen.position.z;
        }};
    }};
})();
