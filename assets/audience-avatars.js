// The original rigs still solve contacts, equipment and gameplay.
// Each visible person gets a row of joint matrices, shared by all their mesh parts.
// options.members names the cast as [Japanese name, colour, Chinese name].
// With options.personal only players who chose a model wear it, everyone else and
// the crowd keep the simple figures, and actors arrive later through add().
window.createAudienceAvatars = function (T, cast, options) {
  'use strict';
  const V = (...args) => new T.Vector3(...args), Q = () => new T.Quaternion();
  const personal = !!options?.personal;
  const members = options?.members || {
    Tomori: ['高松燈', '#77bbdd'], Anon: ['千早愛音', '#ff8899'],
    Soyo: ['長崎そよ', '#ffdd88'], Raana: ['要楽奈', '#77dd77'], Taki: ['椎名立希', '#9999cc']
  };
  const ids = Object.keys(members);
  const byKey = new Map(ids.map(id => [id.toLowerCase(), id]));
  const me = window.__playerRig;
  const button = document.getElementById('audienceAvatar');
  const storageKey = 'masai.avatar.v1';
  const linkKey = new URLSearchParams(location.search).get('avatar')?.toLowerCase();
  let saved;
  try { saved = localStorage.getItem(storageKey); } catch {}
  me.avatar = byKey.has(linkKey) ? linkKey : byKey.has(saved) ? saved :
    saved == null && byKey.has(options?.first) ? options.first : undefined; // Who never chose starts with this one.

  // Keep the player's costume independent of the performer they are cheering for.
  let shown;
  function labelChoice() {
    const ja=window.__I18N?.lang==='ja', member=members[shown];
    const name=!member ? ja ? 'シンプル' : '简易人物' : !ja && member[2] || window.__T(member[0]);
    button.textContent=name;
    button.title=window.__T('切换角色');
    button.setAttribute('aria-label',ja?'キャラクターを切り替える（現在は'+name+'）':'切换角色，当前'+name);
  }
  function showChoice(id) {
    if (shown===id) return;
    shown=id;
    button.style.setProperty('--member-color',id ? members[id][1] : '#94abc4');
    labelChoice();
  }
  showChoice(byKey.get(me.avatar) || (personal ? null : ids[0]));
  window.addEventListener('langchange',labelChoice);
  button.onclick = options?.open || (() => select(ids[(ids.indexOf(shown)+1)%ids.length]));
  function select(id) {
    me.avatar=id?.toLowerCase();
    showChoice(id ?? null);
    try { localStorage.setItem(storageKey,me.avatar || 'none'); } catch {}
    const url = new URL(location.href);
    if (url.searchParams.has('avatar')) {
      if (me.avatar) url.searchParams.set('avatar',me.avatar);
      else url.searchParams.delete('avatar');
      history.replaceState(history.state,'',url);
    }
    window.__syncPres?.();
  }
  button.hidden=false;
  // A fast room join can finish before the local concert pack decodes.
  if (me.avatar && window.__inRoom?.()) window.__syncPres?.();
  const sides = ['L', 'R'], digits = ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb'];
  const joints = ['Hips', 'Spine2', 'Head'];
  for (const side of sides) {
    for (const bone of ['Arm','ForeArm','Hand','UpLeg','Leg','Foot']) joints.push(side + bone);
    for (const digit of digits) for (let i = 1; i <= 3; i++) joints.push(side + digit + i);
  }
  const Clips = window.createMotionClips;
  joints.push(...Clips.ADDED);
  // Loose cloth and hair, for the models that bring its bones. See swing().
  const CLOTHS = 56, bodyJoints = joints.length;
  for (let i=0; i<CLOTHS; i++) joints.push('Cloth'+i);
  const index = Object.fromEntries(joints.map((name,i) => [name,i]));
  // Collapse secondary chains onto the bone that moves their attachment.
  function joint(bone) {
    for (let b = bone; b; b = b.parent) {
      if (b.name in index) return index[b.name];
      if (['Spine','Spine1','Neck'].includes(b.name)) return index.Spine2;
    }
    return index.Hips;
  }
  const root = new T.Group();
  root.name = 'MyGO audience';
  const rows = 256, width = (joints.length+1) * 4;
  // The whole picture is sent every frame, so it only grows as tall as the crowd in view.
  let tall = personal ? 16 : rows, data = new Float32Array(tall * width * 4);
  const palette = new T.DataTexture(data, width, tall, T.RGBAFormat, T.FloatType);
  function makeRoom(count) {
    if (count<=tall || tall>=rows) return;
    while (tall<count && tall<rows) tall*=2;
    data = new Float32Array(tall * width * 4);
    palette.image = {data, width, height:tall};
  }
  palette.magFilter = palette.minFilter = T.NearestFilter;
  palette.generateMipmaps = false;

  // A small screen-facing halo follows the projected length of the light stick.
  // Depth testing keeps it behind nearer rows, and the stage needs no extra lights.
  const lights = [0,1].map(()=>({center:V(), axis:V(), color:new T.Color(), strength:0, glow:1}));
  const halos = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1));
  const haloAttribute = name => {
    const attr = new T.InstancedBufferAttribute(new Float32Array(rows*2*3),3);
    attr.setUsage(T.DynamicDrawUsage);
    halos.setAttribute(name,attr);
    return attr;
  };
  const centers = haloAttribute('centerPos'), axes = haloAttribute('stickAxis'), colors = haloAttribute('tint');
  const glow = new T.Mesh(halos,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec3 centerPos, stickAxis, tint;
      varying vec3 glowColor;
      varying vec2 offset;
      varying float span;
      void main(){
        vec4 p=modelViewMatrix*vec4(centerPos,1.);
        vec3 facing=mat3(modelViewMatrix)*stickAxis;
        vec2 a=facing.xy;
        span=.127*length(a);
        vec2 y=span>.0001?normalize(a):vec2(0.,1.);
        offset=position.xy*vec2(.55,.55+2.*span);
        p.xy+=vec2(y.y,-y.x)*offset.x+y*offset.y;
        // Follow the rod's depth as it tilts towards and away from the camera.
        float along=clamp(offset.y/max(.001,length(a)),-.13,.13);
        p.z+=.034+facing.z*along+.06*abs(facing.z);
        gl_Position=projectionMatrix*p;
        glowColor=tint;
      }`,
    fragmentShader:`
      varying vec3 glowColor;
      varying vec2 offset;
      varying float span;
      void main(){
        vec2 r=vec2(offset.x,max(0.,abs(offset.y)-span));
        float d=dot(r,r);
        float opacity=.40*exp(-d*800.)+.14*exp(-d*83.);
        gl_FragColor=vec4(glowColor,opacity);
      }`
  }));
  glow.name='Penlight halos';
  glow.frustumCulled=false;
  glow.renderOrder=2;
  const wash = new T.Vector4();
  const floor = new T.Mesh(new T.PlaneGeometry(17,10),new T.ShaderMaterial({
    uniforms:{wash:{value:wash}},
    vertexShader:`varying vec2 v;void main(){
      v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader:`varying vec2 v;uniform vec4 wash;
    void main(){
      float x=v.x*2.-1., z=1.-v.y;
      float pool=exp(-3.2*z*z)*(1.-smoothstep(.55,1.,abs(x)));
      float streak=pow(.5+.5*cos((x*(1.-.15*z)+.06*z)*27.),6.);
      vec3 tint=mix(vec3(.03,.27,.44),vec3(.21,.14,.43),v.x);
      vec3 light=tint*pool*(.16+.045*streak)*wash.x;
      gl_FragColor=vec4(light,1.);
    }`,transparent:true,blending:T.AdditiveBlending,depthWrite:false
  }));
  floor.rotation.x=-Math.PI/2;
  floor.position.set(0,.002,4.);
  floor.renderOrder=-3;
  floor.name='House spill';
  const shadows = new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 p;
      void main(){p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p;
      void main(){gl_FragColor=vec4(.005,.009,.028,.72*exp(-18.*dot(p,p)));}`
  }),rows);
  shadows.renderOrder=-2;
  shadows.name='Audience contact shadows';
  shadows.frustumCulled=false;
  shadows.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const shadow = new T.Object3D();
  shadow.rotation.x=-Math.PI/2;
  // Haze behind the last row. The single-sided plane is invisible to the
  // camera at the back of the room, so it cannot veil the band.
  const haze = new T.Mesh(new T.PlaneGeometry(24,9),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{wash:{value:wash}},
    vertexShader:`varying vec2 v;
      void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 v;uniform vec4 wash;
      void main(){
        float x=2.*v.x-1., y=v.y;
        float spread=exp(-11.*(y-.27)*(y-.27))*smoothstep(.0,.16,y);
        float beam=x*(1.22-.37*y)+.024*sin(.51*wash.w);
        float streak=pow(.5+.5*cos(26.*beam),9.);
        vec3 tint=mix(vec3(.21,.18,.56),vec3(.035,.34,.54),v.x);
        float mist=spread*(.11+.12*streak)*(1.-smoothstep(.65,1.,abs(x)));
        gl_FragColor=vec4(tint*mist*wash.z,1.);
      }`
  }));
  haze.rotation.y=Math.PI;
  haze.position.set(0,4.5,8.3);
  haze.name='Rear wash';
  haze.renderOrder=-4;
  root.add(glow,shadows,floor,haze);
  function beginLight() {
    lights[0].strength=lights[1].strength=0;
    lights[0].glow=lights[1].glow=1;
  }
  function writeLight(k, parent) {
    for (const light of lights) {
      const {center,axis,color,strength,glow:shine}=light;
      if (strength>0) {
        if (parent) {
          center.applyMatrix4(parent);
          axis.transformDirection(parent);
        }
        const j=halos.instanceCount++;
        centers.setXYZ(j,center.x,center.y,center.z);
        axes.setXYZ(j,axis.x,axis.y,axis.z);
        colors.setXYZ(j,color.r*shine,color.g*shine,color.b*shine);
      }
      center.toArray(data,k);
      data[k+3]=strength;
      color.toArray(data,k+4);
      k+=8;
    }
    shadow.position.copy(sphere.center);
    const stretch = 1+Math.min(.6,Math.max(0,shadow.position.y-1.1));
    shadow.position.y=.004;
    shadow.position.z+=.08;
    shadow.scale.set(1.15*stretch,.71*stretch,1);
    shadow.updateMatrix();
    shadows.setMatrixAt(used-1,shadow.matrix);
  }

  // Half the picture's height is 1. Set before each outline is drawn.
  const lineWidth = {value:.0021}, drawing = new T.Vector2();
  const fitLine = renderer => { lineWidth.value = Math.max(.0021, 2.3/renderer.getDrawingBufferSize(drawing).y); };

  function materialFor(src, part, morph, outline, drawn) {
    const mat = new T.MeshBasicMaterial({
      map:src.map, side:src.side, transparent:src.transparent,
      depthWrite:src.depthWrite, alphaTest:src.alphaTest, blending:src.blending
    });
    if (!src.alphaTest && !src.transparent) mat.defines = { AUDIENCE_OPAQUE:1 };
    if (morph) mat.defines = {...mat.defines, AUDIENCE_EXPRESSION:1};
    if (/^eye|^face_m_(eye|ehl)/i.test(part)) mat.defines = {...mat.defines, AUDIENCE_EYES:1};
    if (!/^body/i.test(part)) mat.defines = {...mat.defines, AUDIENCE_HEAD:1};
    if (src.blending===T.AdditiveBlending) mat.defines = {...mat.defines, AUDIENCE_GLINT:1};
    const {look} = src.userData;
    if (look) mat.defines = {...mat.defines, AUDIENCE_LOOK:1, [/^face/.test(part) ? 'LOOK_FACE' : /skin/.test(part) ? 'LOOK_SKIN' : /^hair/.test(part) ? 'LOOK_HAIR' : 'LOOK_CLOTH']:1};
    if (look?.ring && !outline) mat.defines = {...mat.defines, AUDIENCE_RING:1};
    if (look?.style==='prism') mat.defines = {...mat.defines, AUDIENCE_PRISM:1, ...(look.halo && !outline && {PRISM_HALO:1})};
    if (look?.style==='campus') mat.defines = {...mat.defines, AUDIENCE_CAMPUS:1, ...(look.ink && {CAMPUS_INK:1}), ...(look.plain && {CAMPUS_SHINE:1}), ...(look.sheen && look.ink && !outline && {CAMPUS_SHEEN:1})};
    if (outline) {
      mat.defines = {...mat.defines, AUDIENCE_OUTLINE:1};
      if (drawn) {
        mat.defines.OUTLINE_DRAWN = 1;
        // Steep places stay further behind, so folds are not filled with dark.
        mat.polygonOffset = true;
        mat.polygonOffsetFactor = 1;
        mat.polygonOffsetUnits = -1;
      }
      mat.side = T.BackSide;
    }
    // Share the stage's painted shadow map without
    // modifying its material or creating duplicate textures for each row.
    const native = {uniforms:{},fragmentShader:''};
    src.onBeforeCompile(native);
    const tone = native.uniforms;
    mat.onBeforeCompile = program => {
      program.uniforms.inkTone = tone.inkTone || {value:src.map};
      program.uniforms.skinTint = tone.skinTint || {value:1};
      program.uniforms.house = {value:wash};
      // The colours on the big screen, all black in the old scene and where there is no hall.
      for (const side of ['left','mid','right']) program.uniforms['screen_'+side] = window.__screenLight?.[side] || {value:new T.Vector3()};
      if (look) {
        program.uniforms.lineColour = {value:look.line || [.25,.16,.11]};
        program.uniforms.lineWidth = lineWidth;
        program.uniforms.ringMiddle = {value:look.ring || [0,0,0]};
        if (look.halo) {
          const {at,radius,tilt,bright,picture} = look.halo;
          program.uniforms.haloAt = {value:new T.Vector4(...at,radius)};
          program.uniforms.haloLook = {value:new T.Vector2(tilt,bright)};
          program.uniforms.haloMap = {value:picture};
        }
        if (look.style==='campus') {
          program.uniforms.skinShade = {value:look.skin || [.97,.74,.69]};
          program.uniforms.hairPlain = {value:look.plain || [1,1,1]};
          program.uniforms.sheenRows = {value:look.sheen || null};
        }
      }
      program.uniforms.audienceBones = {value:palette};
      program.vertexShader = `
        attribute vec4 fanJoints, fanWeights;
        attribute vec4 fanInfo;
        #ifdef AUDIENCE_EXPRESSION
          attribute vec3 fanBlink, fanCheer;
        #endif
        uniform highp sampler2D audienceBones;
        varying vec3 fanPosition, fanNormal, fanSpill;
        varying float fanLevel;
        #ifdef OUTLINE_DRAWN
          attribute vec4 fanEdge;
        #endif
        #ifdef AUDIENCE_LOOK
          uniform float lineWidth;
        #endif
        #ifdef PRISM_HALO
          attribute vec2 fanStrand;
          uniform vec4 haloAt;
          varying vec4 haloSphere;
          varying vec3 haloUp;
          varying vec2 fanGrain;
        #endif
        #ifdef CAMPUS_INK
          attribute vec4 fanInk;
          varying vec3 fanLine;
        #endif
        #ifdef AUDIENCE_RING
          uniform vec3 ringMiddle;
          varying vec3 fanRing;
        #endif
        vec3 stickSpill(vec4 src,vec3 color,vec3 n,vec3 p){
          if (src.w<=0.) return vec3(0.);
          vec3 d=src.xyz-p;
          float r2=max(.001,dot(d,d));
          float incidence=.29+.71*max(0.,dot(n,d*inversesqrt(r2)));
          return color*(src.w*incidence/(1.+15.*r2));
        }
        mat4 jointAt(float joint) {
          vec2 p = vec2((joint*4.0 + 0.5) / ${width}.0, fanInfo.x);
          vec2 stepX = vec2(1.0 / ${width}.0,0.0);
          return mat4(texture2D(audienceBones,p),texture2D(audienceBones,p+stepX),
                      texture2D(audienceBones,p+stepX*2.),texture2D(audienceBones,p+stepX*3.));
        }
      ` + program.vertexShader.replace('#include <begin_vertex>', `
        mat4 pose = jointAt(fanJoints.x)*fanWeights.x;
        if (fanWeights.y>0.) pose += jointAt(fanJoints.y)*fanWeights.y;
        if (fanWeights.z>0.) pose += jointAt(fanJoints.z)*fanWeights.z;
        if (fanWeights.w>0.) pose += jointAt(fanJoints.w)*fanWeights.w;
        vec3 p = position;
        #ifdef AUDIENCE_EXPRESSION
          p += fanBlink*fanInfo.z + fanCheer*fanInfo.w;
        #endif
        vec3 transformed = (pose * vec4(p,1.)).xyz;
        #ifdef AUDIENCE_EYES
          if (fanInfo.z > .78) transformed = vec3(0.,-50.,0.);
        #endif
        #ifdef AUDIENCE_HEAD
          if (fanInfo.z < 0.) transformed = vec3(0.,-50.,0.);
        #endif
        // Joint transforms include non-uniform stretch. The cofactors
        // transform normals like an inverse transpose, up to normalization.
        mat3 m = mat3(pose);
        vec3 n = normal.x*cross(m[1],m[2]) + normal.y*cross(m[2],m[0]) + normal.z*cross(m[0],m[1]);
        n *= inversesqrt(max(dot(n,n),1.e-8));
        fanNormal = n;
        fanPosition = transformed;
        fanLevel = fanInfo.y;
        #ifdef PRISM_HALO
          // A ball around the head, and which way the head stands, both as the camera sees them.
          mat4 headPose = jointAt(${joints.indexOf('Head')}.0);
          haloSphere = vec4((viewMatrix*vec4((headPose*vec4(haloAt.xyz,1.)).xyz,1.)).xyz,haloAt.w*length(headPose[1].xyz));
          haloUp = normalize(mat3(viewMatrix)*headPose[1].xyz);
          fanGrain = fanStrand;
        #endif
        #ifdef CAMPUS_INK
          #ifdef AUDIENCE_OUTLINE
            fanLine = fanInk.rgb;
          #else
            float packed2 = floor(fanInk.a*255.+.5);
            fanLine = vec3(floor(packed2/16.)/15.,mod(packed2,16.)/15.,0.);
          #endif
        #endif
        #ifdef AUDIENCE_RING
          fanRing = position-ringMiddle;
        #endif
        #ifndef AUDIENCE_OUTLINE
          mat4 sticks = jointAt(${joints.length}.0);
          fanSpill = stickSpill(sticks[0],sticks[1].rgb,n,transformed)
                   + stickSpill(sticks[2],sticks[3].rgb,n,transformed);
        #endif
      `);
      // A line about one pixel wide at 800 lines, at any distance or zoom.
      program.vertexShader = program.vertexShader.replace('#include <project_vertex>', `
        #include <project_vertex>
        #ifdef OUTLINE_DRAWN
          // Some games paint the width at every point, nothing on brows and folds. Their 2.8 mm
          // are for a stage seen from afar, so here it is about half. The widest is kept at a
          // pixel, or it breaks into dashes.
          vec2 aside = (viewMatrix*vec4(m*fanEdge.xyz,0.)).xy;
          #ifdef AUDIENCE_CAMPUS
            float drawnReach = .0011;
          #else
            float drawnReach = .0015;
          #endif
          float reach = max(drawnReach,lineWidth*.75*gl_Position.w/projectionMatrix[1][1]);
          gl_Position.xy += aside*reach*vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
          // Where it should not cover what is in front, it stays behind, further so from afar.
          float back = mvPosition.z*(1.+.0025*(1.-fanEdge.w))-.0004;
          gl_Position.z = (projectionMatrix[2][2]*back+projectionMatrix[3][2])*mvPosition.z/back;
        #elif defined(AUDIENCE_OUTLINE)
          vec2 out2 = (mat3(viewMatrix)*fanNormal).xy*vec2(projectionMatrix[0][0]/projectionMatrix[1][1],1.);
          #ifdef AUDIENCE_LOOK
            // The same width all along, also where a rounded face normal points at the
            // camera, and never under a pixel: a thinner line breaks into dashes.
            out2 *= lineWidth/(.0026*max(length((mat3(viewMatrix)*fanNormal).xy),.3));
          #endif
          gl_Position.xy += out2*.0026*min(gl_Position.w,4.);
          gl_Position.z += .0006*gl_Position.w;
        #endif
      `);
      program.fragmentShader = `
        varying vec3 fanPosition, fanNormal, fanSpill;
        varying float fanLevel;
        uniform vec4 house;
        uniform vec3 screen_left, screen_mid, screen_right;
        uniform sampler2D inkTone;
        uniform float skinTint;
        #ifdef AUDIENCE_LOOK
          uniform vec3 lineColour;
        #endif
        #ifdef AUDIENCE_RING
          varying vec3 fanRing;
        #endif
        #ifdef PRISM_HALO
          uniform vec2 haloLook;
          uniform sampler2D haloMap;
          varying vec4 haloSphere;
          varying vec3 haloUp;
          varying vec2 fanGrain;
        #endif
        #ifdef CAMPUS_INK
          varying vec3 fanLine;
        #endif
        #ifdef AUDIENCE_CAMPUS
          uniform vec3 skinShade, hairPlain;
          uniform sampler2D sheenRows;
        #endif
      ` + program.fragmentShader.replace('#include <envmap_fragment>', `
          #ifdef AUDIENCE_OPAQUE
            float hidden = diffuseColor.a*2.-1.;
            diffuseColor.a = 1.0;
          #endif
          vec3 n = normalize(fanNormal);
          #ifdef DOUBLE_SIDED
            if (!gl_FrontFacing) n = -n;
          #endif
          float frontRow = 1.-smoothstep(.65,7.,fanPosition.z);
          float top = smoothstep(.07,1.8,fanPosition.y);
          float level = (.76+.24*frontRow)*(.86+.14*top)*fanLevel;
          #ifdef AUDIENCE_OUTLINE
            #ifdef CAMPUS_INK
              outgoingLight = fanLine*level;
            #elif defined(OUTLINE_DRAWN)
              // The colour the surface has beside it, darkened: here that is its shade.
              outgoingLight = texture2D(inkTone,vUv).rgb*.65*vec3(.945,.925,.93)*(.85+.15*house.x)*level;
            #elif defined(AUDIENCE_LOOK)
              outgoingLight = lineColour*level;
            #else
              outgoingLight = vec3(.25,.16,.11)*level;
            #endif
          #elif defined(AUDIENCE_GLINT)
            #ifdef AUDIENCE_CAMPUS
              outgoingLight *= 1.6*level;
            #else
              outgoingLight *= .9*level;
            #endif
          #else
            // Drawn like the characters' own game: the light hangs beside the
            // camera, so any side shows the painted colours, and one narrow
            // step leads to the shade colour near the outline. Volume comes
            // from the painting. Soft gradients or shine would look like plastic.
            // Work in camera space: three.js leaves cameraPosition at zero here.
            vec3 seen = mat3(viewMatrix)*n;
            vec3 eye = -normalize((viewMatrix*vec4(fanPosition,1.)).xyz);
            float facing = dot(seen,vec3(.268,.358,.894));
            #if defined(AUDIENCE_PRISM) && defined(AUDIENCE_OPAQUE)
              // Song for Prism: how brightly light runs along the edge here.
              float glowing = clamp(texture2D(inkTone,vUv).a*2.-1.,0.,1.);
            #endif
            float edge = 1.-abs(dot(seen,eye));
            float wing = smoothstep(-4.,4.,fanPosition.x);
            vec3 tint = mix(vec3(.62,.84,1.),vec3(.88,.76,1.),wing);
            #ifdef AUDIENCE_CAMPUS
              // Gakuen. Each spot is painted with how early it falls into shade, so folds and
              // creases keep theirs, and the warm shade of skin ends in a thin glow. Worked
              // out on squared colours, which is close to how light adds up.
              vec4 under = texture2D(inkTone,vUv);
              #ifdef AUDIENCE_OPAQUE
                float early = hidden, what = clamp(under.a*2.-1.,0.,1.);
              #else
                float early = .5, what = .3;
              #endif
              vec3 paint = outgoingLight*outgoingLight, dark = under.rgb*under.rgb;
              float lit = dot(seen,vec3(-.235,.42,.876))*.5-.17+early;
              float shade = 1.-.88*smoothstep(.44,.5,lit)-.12*smoothstep(.5,.7,lit);
              float half2 = max(0.,dot(seen,vec3(-.121,.217,.969)));
              const vec3 DIM = vec3(.76,.74,.82);
              #if defined(LOOK_HAIR)
                #ifdef CAMPUS_SHINE
                  paint = mix(paint,hairPlain*hairPlain,what*(1.-smoothstep(.6,.72,half2)));
                #endif
                float skin = 0., gloss = 0.;
              #else
                float skin = 1.-smoothstep(.05,.18,what), gloss = max(0.,what-.25);
              #endif
              #ifdef CAMPUS_SHEEN
                vec3 sheen = texture2D(sheenRows,vec2(clamp(dot(seen,eye)+early*2.-1.,.01,.99),fanLine.y)).rgb;
                paint += sheen*sheen;
              #endif
              vec3 base = mix(paint,dark*DIM,shade);
              base = mix(base,paint*mix(vec3(1.)-vec3(0.,.05,.14)*(1.-smoothstep(.5,.56,lit)),skinShade*skinShade*DIM,shade),skin);
              float metal = smoothstep(.55,.7,gloss);
              float spot = half2*half2; spot *= spot; spot *= spot; spot *= spot;
              base += (mix(vec3(.5),paint*2.,metal)*spot*spot*gloss+mix(vec3(.05),paint,metal)*gloss*smoothstep(-.2,.8,seen.y)*.5)*(1.-shade*.6);
              base = sqrt(base);
              base = max(vec3(0.),mix(vec3(dot(base,vec3(.299,.587,.114))),base,1.1));
              // As bright as the game's own stages at night, which are a little cool.
              vec3 light = vec3(.86,.865,.89)*(.88+.12*house.x);
              light = min(light,vec3(.88,.885,.905)/level);
              #ifdef CAMPUS_INK
                float along = fanLine.x;
              #else
                float along = .5;
              #endif
              vec3 rim = tint*mix(vec3(1.),base,.8)*smoothstep(.62,.9,edge)*smoothstep(-.1,.5,dot(seen,vec3(-.5,.35,.2)))*early*along*.9*house.z;
            #else
            #ifdef AUDIENCE_LOOK
              // Two flat tones with a drawn edge between them. A wide gradient is what
              // makes a surface look moulded. Cloth folds take a little more shade.
              #if defined(LOOK_CLOTH)
                float shade = smoothstep(.36,.43,facing);
              #elif defined(LOOK_HAIR) && defined(AUDIENCE_PRISM)
                // Its shade is painted in, strand by strand. Only what looks down gets more.
                float shade = smoothstep(-.12,.02,facing);
              #elif defined(LOOK_HAIR)
                float shade = smoothstep(.27,.37,facing);
              #else
                float shade = smoothstep(.26,.34,facing);
              #endif
            #else
              float shade = clamp((facing-.25)*5.,0.,1.);
            #endif
            #if defined(AUDIENCE_PRISM) && defined(AUDIENCE_OPAQUE)
              shade *= smoothstep(.35,.6,hidden);
            #endif
            vec3 base = mix(outgoingLight,texture2D(inkTone,vUv).rgb,(1.-shade)*skinTint);
            #if defined(LOOK_SKIN) || defined(LOOK_FACE)
              // Light passes through skin a little: it is reddest right beside the shade.
              float beside = smoothstep(.27,.33,facing)*(1.-smoothstep(.34,.5,facing));
              base *= mix(vec3(1.),vec3(1.,.93,.915),beside*.7);
            #endif
            #ifdef PRISM_HALO
              // The light on the hair is a picture around a ball in the head. It turns to
              // whoever looks and leans towards them, and grain in the strands breaks it up.
              vec3 here = (viewMatrix*vec4(fanPosition,1.)).xyz-haloSphere.xyz;
              vec3 across = here-max(dot(eye,here),0.)*eye;
              vec3 hit = across+sqrt(max(haloSphere.w*haloSphere.w-dot(across,across),0.))*eye;
              vec3 sideways = normalize(cross(haloUp,-haloSphere.xyz));
              vec3 leaning = normalize(mix(haloUp,cross(sideways,haloUp),haloLook.x));
              vec3 at = vec3(dot(hit,sideways),dot(hit,leaning),dot(hit,cross(sideways,leaning)));
              at.xz *= .9+.2*texture2D(haloMap,fanGrain).g;
              at = normalize(at);
              float halo = texture2D(haloMap,vec2(at.x,-at.z)/(1.+max(at.y,-.3))*.5+.5).r;
              base += halo*haloLook.y*step(.5,fanGrain.y)*step(-.3,at.y);
            #endif
            #ifdef AUDIENCE_RING
              // The ring of light drawn around the crown, broken up as if by strands.
              // Whole numbers of waves, so it closes at the back of the head.
              vec3 around = normalize(fanRing);
              float turn = atan(around.x,around.z);
              float jag = .55*sin(turn*11.+.4)+.3*sin(turn*29.+1.3)+.15*sin(turn*53.);
              float thick = max(0.,.05+.035*sin(turn*7.+.6)+.03*sin(turn*19.+2.));
              float ring = 1.-smoothstep(thick*.25,thick+.012,abs(asin(clamp(around.y,-1.,1.))-.72-.035*jag));
              base = mix(base,vec3(.97,.97,1.),.34*ring*shade*smoothstep(.25,.7,dot(seen,eye)));
            #endif
            vec3 light = vec3(.89,.865,.88)*(.85+.15*house.x);
            vec3 rim = tint*edge*edge*edge*edge*clamp(facing*2.-.2,0.,1.)*.75*house.z;
            #ifdef AUDIENCE_LOOK
              // Light at the edge brings out the colour there. White on everything is gloss.
              rim *= mix(vec3(.22),base*1.05,.75);
              #if defined(AUDIENCE_PRISM) && defined(AUDIENCE_OPAQUE)
                rim = tint*smoothstep(.5,.86,edge)*smoothstep(-.25,.6,dot(seen,vec3(-.55,.55,.1)))*glowing*.6*house.z;
              #endif
              float grey = dot(base,vec3(.299,.587,.114));
              base = max(vec3(0.),mix(vec3(grey),base,1.07));
              light = vec3(.945,.925,.93)*(.85+.15*house.x);
              #ifdef AUDIENCE_PRISM
                light = min(light,vec3(.935,.92,.925)/level); // White stays short of blinding when the lights go up.
              #endif
            #endif
            #endif
            // A trace of the picture's hue on whoever stands before the screen, which is down
            // -z. On the painted colours it changes the hue only: the brightness is put back.
            vec3 shine = fanPosition.x<0. ? mix(screen_mid,screen_left,min(1.,-fanPosition.x*.22)) : mix(screen_mid,screen_right,min(1.,fanPosition.x*.22));
            const vec3 LUMA = vec3(.299,.587,.114);
            float glow = dot(shine,LUMA);
            vec3 tinted = base*shine/max(glow,.02);
            tinted *= dot(base,LUMA)/max(dot(tinted,LUMA),.001);
            base = mix(base,tinted,.055*min(1.,glow*4.)*(.35+.65*max(0.,-n.z)));
            // And a faint line of that light along the outline.
            rim += shine*edge*edge*edge*.11*(.6+.4*clamp(-n.z,-1.,1.));
            vec3 spill = fanSpill/(vec3(1.)+1.35*fanSpill);
            outgoingLight = min(vec3(.98),(base*light+rim)*level + spill*(base*.42+.03));
          #endif
        `);
    };
    return mat;
  }

  // How far a hanging arm has to open so that it only brushes the skirt on its side: every point of the
  // figure below the elbow, near the way of the arm and within its reach, asks for its own angle.
  // Hair lies over the arm and sleeves go with it: they ask for nothing.
  // Past WIDEST it looks like spread wings: a big tail or bag is touched instead.
  const HANG = Math.atan(.2), BRUSH = .02, WIDEST = .5;
  function besideArm(cloth) {
    const names = new Set(['Spine2','Spine','Hips','LUpLeg','RUpLeg','LLeg','RLeg']);
    for (const s of cloth?.springs || []) if (names.has(s.parent)) names.add(s.joint);
    return joints.map(name => names.has(name));
  }
  function armRoom(room, rest, beside, at, joint, weight) {
    const upper = rest.LArm.distanceTo(rest.LForeArm), reach = upper+rest.LForeArm.distanceTo(rest.LHand)+.1;
    const centre = (rest.LArm.x+rest.RArm.x)/2, half = rest.LArm.x-centre, {y,z} = rest.LArm;
    for (let i=0; i<at.length/3; i++) {
      const x = (at[3*i]-centre)*Math.sign(half), out = Math.abs(x)-Math.abs(half), down = y-at[3*i+1], far = Math.hypot(out,down);
      if (far<upper || far>reach || Math.abs(at[3*i+2]-z+.133*upper-.114*(far-upper))>.07) continue;
      let worn = 0;
      for (let k=4*i; k<4*i+4; k++) if (beside[joint[k]]) worn += weight[k];
      const side = x>0 ? 'L' : 'R';
      if (worn>.5) room[side] = Math.min(WIDEST,Math.max(room[side],Math.atan2(out,down)+BRUSH/far-HANG));
    }
  }

  // Read the T pose once, before the first performance sample. Never modify the cast.
  // A step for each part of the figure, so that it need not all be done at once.
  function* build(id, c, hidden, meshes) {
    const rest = {};
    c.mesh.updateMatrixWorld(true);
    for (const name of joints) if (c.byName[name]) rest[name] = V().setFromMatrixPosition(c.byName[name].matrixWorld);
    const neck = c.neck || V(0,1.259,-.012);
    const shoes = Clips.complete(rest,neck);
    const info = new T.InstancedBufferAttribute(new Float32Array(rows*4),4);
    info.setUsage(T.DynamicDrawUsage);
    const skull = [], beside = besideArm(c.cloth);
    const room = {L:0,R:0};
    for (const skin of c.skins) {
      const src = skin.geometry, attr = src.attributes;
      const g = new T.InstancedBufferGeometry();
      for (const key of ['position','normal','uv']) g.setAttribute(key, attr[key]);
      g.setIndex(src.index);
      const map = skin.skeleton.bones.map(joint);
      const remap = Uint8Array.from(attr.skinIndex.array, j => map[j]), weights = Float32Array.from(attr.skinWeight.array);
      Clips.articulate(rest,shoes,index,skin.name,attr.position.array,remap,weights);
      Clips.skull(skull,rest,index.Head,attr.position.array,remap,weights);
      armRoom(room,rest,beside,attr.position.array,remap,weights);
      g.setAttribute('fanJoints',new T.BufferAttribute(remap,4));
      g.setAttribute('fanWeights',new T.BufferAttribute(weights,4));
      g.setAttribute('fanInfo',info);
      if (attr.edge) g.setAttribute('fanEdge',attr.edge);
      if (attr.ink) g.setAttribute('fanInk',attr.ink);
      if (attr.strand) g.setAttribute('fanStrand',attr.strand);
      g.instanceCount = 0;
      // The face channels are sparse. Combine the two eyelids and keep a
      // separate mouth shape so audience expressions never sample the singer.
      const face = c.faces.find(f => f.skin===skin);
      if (face) {
        for (const [key,channels] of [['fanBlink',[0,1]],['fanCheer',[14,18]]]) {
          const delta = new Float32Array(attr.position.count*3);
          for (const ch of channels) {
            const shape = src.morphAttributes.position[face.active.indexOf(ch)];
            if (shape) for (let i=0; i<delta.length; i++) delta[i]+=shape.array[i];
          }
          g.setAttribute(key,new T.BufferAttribute(delta,3));
        }
      }
      // Solid parts are drawn once more, inside out and slightly larger, as an outline.
      const solid = personal && !skin.material.alphaTest && !skin.material.transparent;
      for (const outline of solid ? [false,true] : [false]) {
        const mesh = new T.Mesh(g, materialFor(skin.material,skin.name,!!face,outline,!!attr.edge));
        mesh.name = id+' · '+skin.name+(outline ? ' · outline' : '');
        mesh.frustumCulled = false;
        // Last, so everything the body covers is skipped by the depth test.
        if (outline) mesh.renderOrder = 1;
        if (outline && skin.material.userData.look) mesh.onBeforeRender = fitLine;
        // Before every glow, which may well hang in front of a face.
        if (skin.material.transparent) mesh.renderOrder = skin.material.blending===T.AdditiveBlending ? -2 : -3;
        mesh.visible = !hidden;
        root.add(mesh);
        meshes.push(mesh);
      }
      yield;
    }
    // Pivot of the neck in bind space. The original five share one height.
    return {rest, shoes, head:Clips.headSize(skull), room, info, meshes, count:0, neck, scale:c.scale || 1, grip:c.grip, cloth:c.cloth && strands(c.cloth,rest), cheer:c.cheer || [.12,.43]};
  }
  function batch(id) {
    const steps = build(id,cast[id],false,[]);
    for (;;) { const {done,value} = steps.next(); if (done) return value; }
  }
  const batches = Object.fromEntries(ids.filter(id => cast[id]).map(id => [id,batch(id)]));
  function add(id, actor) {
    cast[id]=actor;
    batches[id]=batch(id);
  }
  const discard = meshes => {
    for (const mesh of meshes) {
      root.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  };
  // The same in small steps, for a character who comes while the page is in use. Each part is put before the
  // graphics card by itself, with nobody wearing it yet: that is when its shader is built and its points are
  // sent. A step that needs a picture drawn before the next one gives back true. Ended early, it leaves nothing.
  function* bring(id, actor) {
    const meshes = [];
    let made;
    try {
      const ready = yield* build(id,actor,true,meshes);
      for (const mesh of meshes) {
        mesh.visible = true;
        yield true;
        mesh.visible = false;
      }
      cast[id]=actor;
      batches[id]=made=ready;
    } finally { if (!made) discard(meshes); }
  }
  function remove(id) {
    discard(batches[id]?.meshes || []);
    delete batches[id];
    delete cast[id];
  }
  const up = V(0,1,0), right = V(1,0,0), front = V(0,0,1);
  const pose = Object.fromEntries(joints.map(name => [name,new T.Matrix4()]));
  const scale = V(), offset = V(), axis = V(), basis = V(), diff = V();
  const shortest = Q(), rot = Q(), yaw = Q(), torso = Q(), head = Q(), wrist = Q();
  const neck = V(), headPos = V(), origin = V(), shoulder = V(), ankle = V(), palm = V(), elbow = V();
  const tip = V(), dir = V(), bend = V(), world = new T.Matrix4();
  let rest, neckRest, size, hold, now = 0, used = 0;

  // All native vertices are in the same bind coordinates. Position each joint at
  // its target, then rotate and stretch only along the length of the segment.
  function place(name, target, rotation, sx=size, sy=size) {
    const m = pose[name];
    m.compose(offset.set(0,0,0),rotation,scale.set(sx,sy,size));
    m.setPosition(offset.copy(target).sub(diff.copy(rest[name]).applyMatrix4(m)));
    return m;
  }
  function segment(name, child, from, to, frame, horizontal) {
    axis.subVectors(rest[child],rest[name]);
    const length = axis.length();
    axis.normalize().applyQuaternion(frame);
    basis.subVectors(to,from);
    const stretch = basis.length()/length;
    rot.copy(frame);
    if (stretch > .001) rot.premultiply(shortest.setFromUnitVectors(axis,basis.normalize()));
    return place(name,from,rot,horizontal?stretch:size,horizontal?size:stretch);
  }
  const curl = new T.Matrix4(), pivot = new T.Matrix4();
  const thumbFist = [0,.60,-.28,-.08], thumbGrip = [0,.56,-.12,-.11];
  function fingers(side, s, grip, pointing, fist, rail, fitted) {
    for (const digit of digits) {
      let parent = pose[side+'Hand'];
      const thumb = digit==='Thumb';
      const angle = pointing && digit==='Index' ? .035 : fist ? 1.44 : grip||pointing ? 1.10 : .21;
      for (let i=1; i<=3; i++) {
        const name = side+digit+i, p = rest[name];
        if (thumb) {
          curl.makeRotationZ(s*(fitted ? fitted.Thumb[i-1] : grip ? (fist?thumbFist:thumbGrip)[i] : .08));
          curl.multiply(pivot.makeRotationY(-s*(grip ? (i===1?.40:.72) : .14)));
        } else if (fitted) curl.makeRotationZ(s*fitted[digit][i-1]);
        else if (rail) curl.makeRotationZ(s*[0,.54,.72,.62][i]);
        else curl.makeRotationZ(s*angle*(i===1?.81:i===2?1.24:.91));
        pose[name].copy(parent).multiply(pivot.makeTranslation(p.x,p.y,p.z))
          .multiply(curl).multiply(pivot.makeTranslation(-p.x,-p.y,-p.z));
        parent = pose[name];
      }
    }
  }
  // Turn a part so its length runs along y and its left side stays on the
  // body's left. The shortest turn from upright has no answer upside down, so
  // it spins there; this one follows a somersault all the way round.
  const lateral = V(), sideX = V(), sideZ = V(), sideFrame = new T.Matrix4();
  function facingFrame(out, y, x) {
    sideX.copy(x).addScaledVector(y,-x.dot(y)).normalize();
    sideZ.crossVectors(sideX,y);
    return out.setFromRotationMatrix(sideFrame.makeBasis(sideX,y,sideZ));
  }
  const pelvis = Q(), pelvisUp = V(), front3 = V();
  let tilt = 0;
  function body(hip, chest, look, facing, lean, nod, thighs, twist = 0) {
    yaw.setFromAxisAngle(up, Math.PI-facing);
    lateral.copy(right).applyQuaternion(yaw);
    axis.subVectors(chest,hip).normalize();
    facingFrame(torso,axis,lateral);
    if (twist) torso.premultiply(rot.setFromAxisAngle(axis,-twist));
    facingFrame(head,look,lateral);
    pelvis.copy(yaw).slerp(torso,.33);
    tilt = up.angleTo(axis);
    if (thighs && tilt>1.05) {
      // Standing hips stay level under a bow. Off the feet they follow the
      // spine instead, and bend from it only a little towards the legs.
      front3.copy(front).applyQuaternion(torso);
      let flex = Math.atan2(thighs.dot(front3),-thighs.dot(axis));
      if (flex<-1.75) flex += 2*Math.PI;
      flex = T.MathUtils.clamp(.4*flex,-.5,.6);
      pelvisUp.copy(axis).multiplyScalar(Math.cos(flex)).addScaledVector(front3,-Math.sin(flex));
      pelvis.slerp(facingFrame(rot,pelvisUp,lateral),T.MathUtils.smoothstep(tilt,1.05,1.75));
    }
    head.multiply(rot.setFromAxisAngle(up,lean)).multiply(rot.setFromAxisAngle(right,nod));
    // Fit the shorter native torso between the game pelvis and shoulders.
    origin.copy(chest).addScaledVector(axis,-.048*size);
    origin.addScaledVector(diff.copy(front).applyQuaternion(torso),.022*size);
    const center = diff.copy(rest.LArm).lerp(rest.RArm,.5);
    origin.addScaledVector(center.applyQuaternion(torso),-size);
    const spine = pose.Spine2.compose(origin,torso,scale.setScalar(size));
    neck.copy(neckRest).applyMatrix4(spine);
    place('Head',headPos.copy(rest.Head).sub(neckRest)
      .multiplyScalar(size).applyQuaternion(head).add(neck),head);
    place('Hips',hip,pelvis);
  }
  function leg(side, knee, foot, footQ) {
    const hip = tip.copy(rest[side+'UpLeg']).applyMatrix4(pose.Hips);
    knee = shareLeg(side,hip,knee,foot);
    // The knee is a hinge: thigh and shin share its axis, which leaves the
    // body's own sideways only as far as the knee really points outwards.
    thighDir.subVectors(hip,knee).normalize();
    shinDir.subVectors(knee,foot).normalize();
    hinge.copy(right).applyQuaternion(pelvis);
    kneeAxis.crossVectors(thighDir,shinDir);
    const bent = kneeAxis.length();
    if (bent>.05) {
      kneeAxis.divideScalar(bent);
      const along = kneeAxis.dot(hinge);
      hinge.lerp(kneeAxis,T.MathUtils.smoothstep(bent,.05,.45)*T.MathUtils.smoothstep(along,-.4,.1)).normalize();
    }
    segment(side+'UpLeg',side+'Leg',hip,knee,facingFrame(legFrame,thighDir,hinge),false);
    segment(side+'Leg',side+'Foot',knee,foot,facingFrame(legFrame,shinDir,hinge),false);
    // A foot off the ground hangs from the shin. On it, the ankle still has a limit.
    ankleQ.copy(legFrame).multiply(rot.setFromAxisAngle(right,.35))
      .slerp(footQ,T.MathUtils.smoothstep(shinDir.y,.1,.55)*(1-T.MathUtils.smoothstep(tilt,1.5,1.9)));
    const turn = legFrame.angleTo(ankleQ);
    if (turn>1.05) ankleQ.slerp(legFrame,1-1.05/turn);
    place(side+'Foot',foot,ankleQ);
  }
  // The same for a leg drawn too short or too long in some pose.
  const legLine = V(), kneeOut = V(), kneeFixed = V();
  function shareLeg(side, hip, knee, foot) {
    const a = rest[side+'UpLeg'].distanceTo(rest[side+'Leg'])*size, b = rest[side+'Leg'].distanceTo(rest[side+'Foot'])*size;
    const thigh = hip.distanceTo(knee), shin = knee.distanceTo(foot);
    const off = Math.max(Math.abs(Math.log(Math.max(.01,thigh/a))),Math.abs(Math.log(Math.max(.01,shin/b))));
    const weight = T.MathUtils.smoothstep(off,.2,.4);
    if (!weight) return knee;
    legLine.subVectors(foot,hip);
    const d = Math.max(.01,legLine.length());
    legLine.divideScalar(d);
    // Out to where the knee already points, or else to the front of the body.
    kneeOut.copy(right).applyQuaternion(pelvis).cross(legLine).multiplyScalar(-.05*size);
    kneeOut.add(knee).sub(hip);
    kneeOut.addScaledVector(legLine,-kneeOut.dot(legLine)).normalize();
    const total = Math.max(d*1.0005,T.MathUtils.clamp(thigh+shin,(a+b)*.96,(a+b)*1.1));
    const upper = split(total,a/(a+b),d), lower = total-upper, along = (upper*upper-lower*lower+d*d)/(2*d);
    kneeFixed.copy(hip).addScaledVector(legLine,along).addScaledVector(kneeOut,Math.sqrt(Math.max(0,upper*upper-along*along)));
    return kneeFixed.lerp(knee,1-weight);
  }
  const thighDir = V(), shinDir = V(), hinge = V(), kneeAxis = V(), legFrame = Q(), ankleQ = Q();
  // Share the arm's length between its two bones the way this model does, and
  // keep the side its elbow bends to. The game's shoulders are wider.
  const elbowLine = V(), elbowSide = V();
  // Lengths of two bones that add up to total and still close over distance d.
  function split(total, share, d) {
    return total*.5+T.MathUtils.clamp(total*(share-.5),-.35*d,.35*d);
  }
  const reached = V(), elbowCross = V();
  function shareArm(side, l, end, free) {
    const a = rest[side+'Arm'].distanceTo(rest[side+'ForeArm'])*size;
    const b = rest[side+'ForeArm'].distanceTo(rest[side+'Hand'])*size, hand = .06*size;
    elbowLine.subVectors(end,shoulder);
    let d = elbowLine.length();
    if (d<.001) return end;
    elbowLine.divideScalar(d);
    elbowSide.subVectors(elbow,shoulder);
    const wanted = elbowSide.length()+elbow.distanceTo(end);
    // The hand stops short rather than pull the arm long. A drawn pose can also
    // have an arm far too short, as if seen end on. Bend the elbow for that.
    d = Math.min(d,(a+b)*(free?1.32:1.4)+hand);
    end = reached.copy(shoulder).addScaledVector(elbowLine,d);
    const total = Math.max(d*1.0005,T.MathUtils.clamp(wanted,(a+b)*.94+hand,(a+b)*1.25+hand));
    elbowSide.addScaledVector(axis.set(-.6*l.s,-1,-.5).applyQuaternion(torso),.1*size);
    elbowSide.addScaledVector(elbowLine,-elbowSide.dot(elbowLine));
    if (elbowSide.lengthSq()<1e-6) return end;
    elbowSide.normalize();
    // Swing the elbow round to the other side of the arm instead of through it.
    const last = l.elbowSide ||= V();
    last.addScaledVector(elbowLine,-last.dot(elbowLine));
    if (last.lengthSq()>.01) {
      last.normalize();
      const turn = Math.atan2(elbowCross.crossVectors(last,elbowSide).dot(elbowLine),last.dot(elbowSide));
      if (Math.abs(turn)>.5) elbowSide.copy(last).applyAxisAngle(elbowLine,.5*Math.sign(turn));
    }
    last.copy(elbowSide);
    const upper = split(total,(total-hand)*a/(a+b)/total,d), lower = total-upper;
    const along = (upper*upper-lower*lower+d*d)/(2*d);
    elbow.copy(shoulder).addScaledVector(elbowLine,along)
      .addScaledVector(elbowSide,Math.sqrt(Math.max(0,upper*upper-along*along)));
    return end;
  }
  // Turn an arm bone from its starting direction to where it points. Straight
  // behind that start the shortest turn has no answer, so go round by the side.
  const startDir = V(), sideDir = V(), bySide = Q(), turnQ = Q();
  function armTurn(out, frame, s, to) {
    startDir.copy(right).multiplyScalar(-s).applyQuaternion(frame);
    out.setFromUnitVectors(startDir,to).multiply(frame);
    const behind = T.MathUtils.smoothstep(-startDir.dot(to),.6,.92);
    if (!behind) return out;
    sideDir.copy(right).multiplyScalar(-s).applyQuaternion(torso);
    if (Math.abs(sideDir.dot(startDir))>.8) sideDir.copy(front).applyQuaternion(torso);
    bySide.setFromUnitVectors(startDir,sideDir).multiply(frame);
    bySide.premultiply(turnQ.setFromUnitVectors(sideDir,to));
    return out.slerp(bySide,behind);
  }
  const wrap = angle => angle-2*Math.PI*Math.round(angle/(2*Math.PI));
  // Roll between two arm bones about their length, in radians.
  function roll(from, to) {
    turnQ.copy(from).conjugate().multiply(to);
    return wrap(2*Math.atan2(turnQ.x,turnQ.w));
  }
  const upperQ = Q(), foreQ = Q(), boneDir = V();
  // The gameplay wrist describes the front of the fist. Solve to that
  // knuckle from the avatar's own shoulder, keeping both bone lengths.
  const gripOffset = .074, bumpEnd = V(), bumpElbow = V();
  function bump(l, side) {
    const a = rest[side+'Arm'].distanceTo(rest[side+'ForeArm'])*size;
    const b = rest[side+'ForeArm'].distanceTo(rest[side+'Hand'])*size + gripOffset*size;
    dir.subVectors(l.W,shoulder);
    // Side seats aim diagonally across the chest. Ease to the same
    // reach there, leaving about five degrees of flexion at contact.
    const limit = (a+b)*.999;
    const distance = T.MathUtils.lerp(dir.length(),limit,l.bumpReach*l.bumpReach);
    const d = T.MathUtils.clamp(distance,Math.abs(a-b)+.001,limit);
    dir.normalize();
    const along = (a*a-b*b+d*d)/(2*d);
    bend.set(.55*l.s,-1,.05);
    bend.addScaledVector(dir,-bend.dot(dir)).normalize();
    bumpElbow.copy(shoulder).addScaledVector(dir,along)
      .addScaledVector(bend,Math.sqrt(Math.max(0,a*a-along*along)));
    elbow.lerp(bumpElbow,l.bumpWeight);
    bumpEnd.copy(shoulder).addScaledVector(dir,d);
    return bumpEnd.lerp(l.W,1-l.bumpWeight);
  }
  // Start held arms reaching forward, so raising them does not force
  // a half-turn through the wrist or elbow of the skinned mesh.
  const gripFrames = sides.map((_,i) => {
    const s = 2*i-1;
    return Q().setFromAxisAngle(up,s*Math.PI/2).multiply(Q().setFromAxisAngle(right,-1.12));
  });
  const armFrame = Q(), openTurn = Q();
  const handFrame = new T.Matrix4(), handY = V(), handZ = V();
  function arm(side, s, end, grip, pointing, pointingDir, rod, rail = 0, upright = true, clap = 0, keep = null) {
    dir.subVectors(end,elbow).normalize();
    if (pointing) dir.copy(pointingDir).normalize();
    if (rod) {
      // Fold the fingers across the shaft. In bind space they run along ±X
      // and curl towards -Y, with the index finger on the +Z side.
      handZ.copy(rod).normalize();
      const along = dir.dot(handZ);
      dir.addScaledVector(handZ,-along);
      // The forearm may cross the stick axis mid-swing. Keep the back
      // of the hand on the outside while the elbow moves across the chest.
      local.copy(right).applyQuaternion(torso).cross(handZ);
      if (upright && local.lengthSq()>.01) {
        local.normalize();
        dir.addScaledVector(local,Math.max(0,.37-dir.dot(local)));
      } else if (dir.lengthSq()<.24) {
        const bias = .55*(1.-T.MathUtils.smoothstep(dir.lengthSq(),.01,.24));
        local.copy(front).applyQuaternion(torso);
        if (Math.abs(local.dot(handZ))>.9) local.copy(right).multiplyScalar(-s).applyQuaternion(torso);
        local.addScaledVector(handZ,-local.dot(handZ)).normalize();
        dir.addScaledVector(local,bias);
      }
      // Let the hand follow the forearm a little, or the wrist breaks when the arm goes up. A fitted
      // hand holds the stick as measured, and much more than this would fan its fingers out.
      dir.normalize().addScaledVector(handZ,along*(hold?.lean?.3:.79)).normalize();
      handY.crossVectors(handZ,basis.copy(dir).multiplyScalar(-s)).normalize();
      handZ.crossVectors(basis,handY).normalize();
      wrist.setFromRotationMatrix(handFrame.makeBasis(basis,handY,handZ));
    } else {
      // Start empty hands from a forward-reaching pronated frame instead of
      // the sideways palms-down T pose, turning palms inward for claps/idle.
      local.copy(up).applyQuaternion(torso);
      const down = T.MathUtils.smoothstep(-dir.dot(local),-.05,.75);
      const inward = Math.max(down,clap,grip?.75:0);
      const supination = (-.45-.70*inward)*(1-rail);
      armFrame.copy(torso)
        .multiply(rot.setFromAxisAngle(up,s*Math.PI/2))
        .multiply(openTurn.setFromAxisAngle(right,supination));
      basis.copy(right).multiplyScalar(-s).applyQuaternion(armFrame);
      wrist.setFromUnitVectors(basis,dir).multiply(armFrame);
    }
    if (rail) {
      // Lay the palm across the top of the rail and fold the fingers on the stage side.
      wrist.slerp(rot.setFromAxisAngle(up, -s*Math.PI/2),rail);
      dir.lerp(basis.set(0,0,-1),rail).normalize();
    }
    // Imported hands say where a stick crosses their palm. See scripts/fan_grip.py.
    const fitted = rod && hold;
    // The stick crosses their palm aslant, as in a real fist.
    if (fitted?.lean) {
      wrist.multiply(turnQ.setFromUnitVectors(local.set(-s*fitted.lean[0],fitted.lean[1],1).normalize(),front));
      dir.copy(right).multiplyScalar(-s).applyQuaternion(wrist);
      handY.copy(up).applyQuaternion(wrist);
    }
    palm.copy(end).addScaledVector(dir,-size*(fitted?fitted.at[0]:grip?gripOffset:.049));
    if (rail) {
      palm.y+=.048*rail;
      palm.z-=.026*rail;
    }
    if (rod) palm.addScaledVector(handY,(fitted?-fitted.at[1]:.019)*size);
    if (fitted?.at[2]) palm.addScaledVector(local.copy(rod).normalize(),fitted.at[2]*size);
    // A stick that swings freely starts halfway to the side, between both extremes.
    const frame = armFrame;
    if (rod) {
      frame.multiplyQuaternions(torso, gripFrames[s>0?1:0]);
      if (!upright) frame.slerp(torso,.5);
    }
    armTurn(upperQ,frame,s,boneDir.subVectors(elbow,shoulder).normalize());
    if (keep) {
      // Ease the roll of a fast upper arm, so it never spins within one frame.
      const last = keep.armRoll ||= upperQ.clone();
      startDir.copy(right).multiplyScalar(-s).applyQuaternion(last);
      last.premultiply(bySide.setFromUnitVectors(startDir,boneDir));
      const turn = roll(last,upperQ);
      if (Math.abs(turn)>.35) upperQ.copy(last).multiply(bySide.setFromAxisAngle(right,.35*Math.sign(turn)));
      last.copy(upperQ);
    }
    armTurn(foreQ,frame,s,boneDir.subVectors(palm,elbow).normalize());
    // Split what is left between elbow and wrist, so neither wrings the skin.
    // An empty hand gives way before it would have to turn all the way over.
    const atElbow = roll(upperQ,foreQ);
    let wanted = wrap(atElbow+roll(foreQ,wrist));
    if (keep) {
      // Half a turn is the same either way. Stay on the side it came from.
      if (rod && Math.abs(wanted)>2.85 && wanted*keep.wristRoll<0 && Math.abs(keep.wristRoll)>2.85) wanted += 2*Math.PI*Math.sign(keep.wristRoll);
      keep.wristRoll = wanted;
    }
    const whole = rod||rail ? wanted : wanted*(1-T.MathUtils.smoothstep(Math.abs(wanted),2,Math.PI));
    let share = T.MathUtils.lerp(atElbow,whole*.5,T.MathUtils.smoothstep(Math.abs(atElbow),1,2));
    share = T.MathUtils.clamp(T.MathUtils.clamp(share,whole-1.3,whole+1.3),-1.6,1.6);
    foreQ.multiply(turnQ.setFromAxisAngle(right,share-atElbow));
    if (whole!==wanted) wrist.multiply(turnQ.setFromAxisAngle(right,whole-wanted));
    segment(side+'Arm',side+'ForeArm',shoulder,elbow,upperQ,true);
    segment(side+'ForeArm',side+'Hand',elbow,palm,foreQ,true);
    place(side+'Hand',palm,wrist);
    fingers(side,s,grip,pointing,grip&&!rod,rail>.55,fitted&&fitted.bend);
  }

  // Loose cloth and hair as the game does it: every bone has a tip that keeps its speed, is pulled down
  // and back to where the bone above would carry it, and stays outside the round parts of the
  // body. The numbers are the game's own, for sixty steps a second.
  // They say nothing of weight for hair, as nobody bows that deep there. WEIGHT is how much of
  // what holds a lock in place is its weight: no change on an upright head, but it hangs from a
  // lowered one.
  const WEIGHT = .65;
  // Balls far wider than the body are walls that keep hair behind an upright head. A bow takes the
  // hair through them, and they would throw it aside: they give way to a lowered head, and to
  // hair that is deep inside until it has fallen back by itself.
  const WALL = .2, DEEP = .07;
  // The game's drag is for small swings. Hair thrown right over would float back: the farther it is
  // from where it belongs, the harder it falls.
  const FALL = 3;
  function strands({springs, bodies}, rest) {
    const order = new Map(springs.map((s,i) => [s.joint,i])), hair = new Set(['Head']);
    for (const s of springs) if (hair.has(s.parent)) hair.add(s.joint);
    // Cloth between two bones goes along when a leg pushes one of them, and so does a second layer.
    const level = s => order.has(s.parent) ? level(springs[order.get(s.parent)])+1 : 0;
    const round = s => Math.atan2(s.tip[0]-rest.Hips.x,s.tip[2]-rest.Hips.z);
    const beside = s => s.skirt ? springs.flatMap((o,i) => {
      if (o===s || !o.skirt || level(o)!==level(s) || Math.abs(o.tip[1]-s.tip[1])>.1) return [];
      const far = Math.abs(Math.atan2(Math.sin(round(o)-round(s)),Math.cos(round(o)-round(s))));
      return far<1.1 ? [[3*i,1-far/3]] : [];
    }) : [];
    return {
      springs:springs.map(s => {
        const arm = V().fromArray(s.tip).sub(rest[s.joint]), length = arm.length();
        // What hangs by its weight alone slips round the arm. The rest is sewn on.
        const slips = /ForeArm$/.test(s.parent) && s.gravity>=s.stiffness;
        const weight = hair.has(s.joint) && !s.gravity ? WEIGHT : 0, still = arm.divideScalar(length);
        const walls = new Set(hair.has(s.joint) ? s.hits.filter(h => bodies[h].radius>=WALL && !hair.has(bodies[h].joint)) : []);
        const end = V().fromArray(s.tip), out = (s.on || s.skirt) && end.clone().sub(rest[s.on || 'Hips']).setY(0).normalize();
        // A ribbon lies on the slope of the chest: it may only rise from that.
        if (s.on && s.on!=='Hips') out.addScaledVector(still,-out.dot(still)).normalize();
        // Some games carry a strand along with the body by a share, and say how far it may turn.
        // How far each quarter of a skirt's bone is from a leg at rest. It is never asked for more.
        const rooms = s.hits.map(h => {
          const b = bodies[h], from = V().fromArray(b.from), leg = V().fromArray(b.to).sub(from);
          return s.skirt && b.end ? [.25,.5,.75,1].map(part => {
            const at = end.clone().addScaledVector(still,(part-1)*length).sub(from);
            return at.addScaledVector(leg,-T.MathUtils.clamp(at.dot(leg)/leg.lengthSq(),0,1)).length();
          }) : null;
        });
        return {...s, end, out, rooms, beside:beside(s), follow:s.follow || 0, open:s.limit ? Math.cos(s.limit*Math.PI/180) : -1, walls, weight, falls:hair.has(s.joint) ? FALL : 0, pull:still.clone().setY(still.y+weight), above:order.get(s.parent) ?? -1, still, length, slips, keeps:Math.log(1-Math.min(.99,s.drag))};
      }),
      bodies:bodies.map(b => ({...b, from:V().fromArray(b.from), to:V().fromArray(b.to)}))
    };
  }
  const pin = V(), still = V(), hem = V(), free = V(), clear = V(), lain = V(), outward = V(), way = V(), line = V(), near = V(), along = V(), flatA = V(), flatB = V();
  const columnX = V(), columnY = V(), columnZ = V(), spinFrame = new T.Matrix4(), bodyTurn = Q(), bent = Q();
  const clothQ = Array.from({length:CLOTHS}, Q), bodyFrom = [], bodyTo = [];
  // How a joint is turned, without the stretch along its length.
  function turnOf(out, name) {
    pose[name].extractBasis(columnX,columnY,columnZ);
    return out.setFromRotationMatrix(spinFrame.makeBasis(columnX.normalize(),columnY.normalize(),columnZ.normalize()));
  }
  // The angle a sleeve slips round the forearm, so that it hangs down and not to the side.
  function slip(state, s, ease) {
    const side = s.parent[0];
    along.subVectors(rest[side+'Hand'],rest[side+'ForeArm']).normalize().applyQuaternion(bodyTurn);
    flatA.copy(s.still).applyQuaternion(bodyTurn);
    flatA.addScaledVector(along,-flatA.dot(along)).normalize();
    flatB.set(0,-1,0).addScaledVector(along,along.y);
    // An upright arm has no round to go: there the sleeve only folds down.
    const lying = T.MathUtils.smoothstep(flatB.length(),.2,.65), last = state.slip[side];
    flatB.normalize();
    let wanted = Math.atan2(diff.crossVectors(flatA,flatB).dot(along),flatA.dot(flatB));
    // Half a turn is the same either way. Stay on the side it came from.
    if (Math.abs(wanted)>2.6 && wanted*last<0) wanted += 2*Math.PI*Math.sign(last);
    state.slip[side] = last+(wanted*lying-last)*ease;
  }
  function swing(avatar, {cloth:{springs, bodies}}) {
    let state = avatar.cloth;
    if (state?.springs!==springs) state = avatar.cloth = {springs, tips:new Float32Array(springs.length*3), speeds:new Float32Array(springs.length*3), pins:new Float32Array(springs.length*3), pushed:new Float32Array(springs.length*3), slip:{L:0,R:0}, clock:-1};
    const {tips, speeds, pins, pushed} = state, passed = now-state.clock;
    // Someone new, or out of sight for a while: no swing left over from before.
    const fresh = passed<0 || passed>.4;
    if (!fresh && passed<.002) return replace(state);
    state.clock = now;
    const steps = fresh ? 30 : Math.ceil(passed*60/1.3), k = fresh ? 1 : passed*60/steps, ease = fresh ? 1 : 1-Math.exp(-14*passed);
    for (const [i,b] of bodies.entries()) {
      (bodyFrom[i] ||= V()).copy(b.from).applyMatrix4(pose[b.joint]);
      (bodyTo[i] ||= V()).copy(b.to).applyMatrix4(pose[b.joint]);
    }
    const slipped = {L:false,R:false};
    const upright = T.MathUtils.smoothstep(columnY.setFromMatrixColumn(pose.Head,1).normalize().y,.6,.95);
    for (let step=0; step<steps; step++) for (let i=0; i<springs.length; i++) {
      const s = springs[i], j = 3*i, above = springs[s.above];
      let reach = s.length*size;
      if (s.above<0) {
        turnOf(bodyTurn,s.parent);
        if (s.slips) {
          const side = s.parent[0];
          if (!slipped[side]) slip(state,s,ease);
          slipped[side] = true;
          along.subVectors(rest[side+'Hand'],rest[side+'ForeArm']).normalize().applyQuaternion(bodyTurn);
          bodyTurn.premultiply(bent.setFromAxisAngle(along,state.slip[side]));
        }
      } else bodyTurn.copy(clothQ[s.above]);
      if (above?.on) pin.fromArray(tips,3*s.above); else pin.copy(rest[s.joint]).applyMatrix4(pose[s.parent]);
      still.copy(s.still).applyQuaternion(bodyTurn);
      // The hem of a coat lies on the hips, wherever the back above it leans, and gives a little for that.
      let aim = still;
      if (s.out) outward.copy(s.out).applyQuaternion(turnOf(bent,s.on || 'Hips'));
      if (s.on) {
        lain.copy(s.end).applyMatrix4(pose[s.on]);
        aim = hem.subVectors(lain,pin);
        reach = T.MathUtils.clamp(aim.length(),reach*.8,reach*1.35);
        aim.normalize();
      }
      if (fresh && !step) {
        tip.copy(pin).addScaledVector(aim,reach).toArray(tips,j);
        speeds[j]=speeds[j+1]=speeds[j+2]=0;
      } else if (s.follow && !step) {
        const led = s.on ? lain : pin;
        tips[j]+=(led.x-pins[j])*s.follow; tips[j+1]+=(led.y-pins[j+1])*s.follow; tips[j+2]+=(led.z-pins[j+2])*s.follow;
      }
      if (!step) (s.on ? lain : pin).toArray(pins,j);
      if (s.on) way.copy(aim); else way.copy(s.pull).applyQuaternion(bodyTurn);
      const stay = Math.exp(s.keeps*k);
      let push = s.stiffness*size*k;
      if (s.falls) {
        diff.set(way.x,way.y-s.weight,way.z).normalize();
        const off = Math.min(1,1-diff.dot(tip.fromArray(tips,j).sub(pin).normalize()));
        push *= 1+s.falls*off;
      }
      const vx = speeds[j]*stay+way.x*push, vy = speeds[j+1]*stay+(way.y-s.weight)*push-s.gravity*size*k, vz = speeds[j+2]*stay+way.z*push;
      way.set(tips[j]+vx*k,tips[j+1]+vy*k,tips[j+2]+vz*k).sub(pin).setLength(reach);
      if (s.open>-1) {
        // Turned too far: back to the edge of the cone around where it belongs. A leg may still push it further.
        const share = way.dot(aim)/reach;
        if (share<s.open) {
          line.copy(way).addScaledVector(aim,-share*reach);
          const across = line.length();
          if (across>1e-6) way.copy(aim).multiplyScalar(s.open*reach).addScaledVector(line,Math.sqrt(1-s.open*s.open)*reach/across);
        }
      }
      if (s.skirt) free.copy(way);
      for (let n=0; n<s.hits.length; n++) {
        const hit = s.hits[n], b = bodies[hit], from = bodyFrom[hit];
        line.subVectors(bodyTo[hit],from);
        const long = line.lengthSq();
        // A knee may come up in the middle of a long bone, where its tip does not feel it.
        for (let part=s.skirt && b.end ? reach>.16*size ? .25 : .5 : 1; part<=1; part+=.25) {
        tip.copy(pin).addScaledVector(way,part);
        const share = long>1e-8 ? T.MathUtils.clamp(diff.subVectors(tip,from).dot(line)/long,0,1) : 0;
        let wide = b.radius+((b.end ?? b.radius)-b.radius)*share+(part<1 ? Math.min(s.radius,.02) : s.radius);
        if (s.rooms[n]) wide = Math.min(wide,s.rooms[n][part*4-1]);
        wide *= size;
        near.copy(from).addScaledVector(line,share);
        diff.subVectors(tip,near);
        const far = diff.length();
        if (s.skirt && b.end) {
          // A leg moves a skirt away from the body, even if it is past the middle already. Aside, it would bare the thigh.
          clear.copy(outward).addScaledVector(line,-outward.dot(line)/long);
          if (clear.lengthSq()>.1) {
            const past = diff.dot(clear.normalize()), aside = far*far-past*past;
            if ((far<wide || past<0) && aside<wide*wide) way.addScaledVector(clear,(Math.sqrt(wide*wide-aside)-past)/Math.max(part,.5)).setLength(reach);
            continue;
          }
        }
        if (far>=wide || far<1e-5) continue;
        const firm = s.walls.has(hit) ? upright*(1-T.MathUtils.smoothstep(wide-far,DEEP*.4*size,DEEP*size)) : 1;
        way.addScaledVector(diff,firm*(wide-far)/far/Math.max(part,.5)).setLength(reach);
        }
      }
      if (s.skirt) {
        free.subVectors(way,free);
        let most = 1e-10, from = -1, share = 0; // Whatever it was pushed itself, it takes the rest of its neighbour's way.
        for (const [o,part] of s.beside) {
          const much = (pushed[o]**2+pushed[o+1]**2+pushed[o+2]**2)*part*part;
          if (much>most) { most = much; from = o; share = part; }
        }
        if (from>=0) {
          diff.fromArray(pushed,from).multiplyScalar(share);
          way.addScaledVector(diff,1-T.MathUtils.clamp(diff.dot(free)/most,0,1)).setLength(reach);
        }
        free.toArray(pushed,j);
      }
      if (s.on) {
        // What it lies on is below: it may lift off, but not sink in.
        const deep = diff.addVectors(pin,way).sub(lain).dot(outward);
        if (deep<0) way.addScaledVector(outward,-deep).setLength(reach);
      }
      tip.addVectors(pin,way);
      // Never faster than a thrown sleeve, or a jump across the hall would whirl everything up.
      diff.set(tip.x-tips[j],tip.y-tips[j+1],tip.z-tips[j+2]).divideScalar(k).clampLength(0,.16);
      diff.toArray(speeds,j);
      tip.toArray(tips,j);
      clothQ[i].setFromUnitVectors(still,way.divideScalar(reach)).multiply(bodyTurn);
      place(s.joint,pin,clothQ[i]);
    }
    state.turns ||= new Float32Array(springs.length*4);
    for (let i=0; i<springs.length; i++) clothQ[i].toArray(state.turns,4*i);
  }
  // Drawn again within the same moment, as for the big screen: the cloth has not moved on.
  function replace({springs, tips, turns}) {
    for (const [i,s] of springs.entries()) {
      if (springs[s.above]?.on) pin.fromArray(tips,3*s.above); else pin.copy(rest[s.joint]).applyMatrix4(pose[s.parent]);
      place(s.joint,pin,clothQ[i].fromArray(turns,4*i));
    }
  }

  function emit(batch, brightness, showHead, parent, clock, phase, cheer) {
    const cycle = 3.7 + .58*Math.cos(phase);
    const blink = 1 - T.MathUtils.smoothstep(Math.abs((clock+phase)%cycle-cycle*.5),.025,.112);
    batch.info.setXYZW(batch.count++, (used+.5)/tall, brightness, showHead?blink:-1,cheer);
    let k = used++*width*4;
    for (let i=0; i<joints.length; i++, k+=16) {
      if (i>=bodyJoints+(batch.cloth?.springs.length || 0)) continue;
      const m = parent ? world.multiplyMatrices(parent,pose[joints[i]]) : pose[joints[i]];
      m.toArray(data,k);
    }
    writeLight(k,parent);
  }

  const view = new T.Frustum(), projection = new T.Matrix4(), sphere = new T.Sphere(V(),1.38);
  const tracked = new Set(), avatars = new WeakMap(), hiddenRigs = new Map();
  const rod = V(), look = V(), footFrame = Q();
  let enabled = true, lastAudience = null;

  function setEnabled(on, audience = lastAudience) {
    enabled = !!on;
    root.visible = enabled;
    button.hidden = !enabled;
    if (enabled) return;
    tracked.clear();
    for (const [rig, bodyParts] of hiddenRigs) {
      for (const part of bodyParts) part.traverse(m => m.layers.enable(0));
      avatars.delete(rig);
    }
    hiddenRigs.clear();
    const crowd = audience?.userData?.avatars;
    if (crowd) {
      for (const part of crowd.original) part.visible = true;
      for (const helper of crowd.helpers) helper.layers.enable(0);
    }
  }

  function release(rig) {
    for (const part of hiddenRigs.get(rig) || []) part.traverse(m => m.layers.enable(0));
    hiddenRigs.delete(rig);
    avatars.delete(rig);
  }
  function player(rig, facing, pid) {
    if (!enabled) return;
    const chosen = byKey.get(rig.avatar);
    if (personal && !batches[chosen]) {
      if (chosen) options.request(chosen);
      if (rig===me) showChoice(chosen ?? null);
      // Keep wearing the previous model until the next one has arrived.
      const worn = chosen && avatars.get(rig);
      if (worn && batches[worn.id]) {
        worn.facing = facing || 0;
        tracked.add(worn);
      } else if (hiddenRigs.has(rig)) release(rig);
      return;
    }
    if (!avatars.has(rig)) {
      const bodyParts = [rig.torso,rig.hairM,rig.headM];
      for (const l of rig.limbs) bodyParts.push(l.upper,l.fore,l.hand,l.gripG,l.finger,l.thigh,l.shin,l.foot);
      // Keep logical visibility and original joints for name tags, camera and effects.
      for (const part of bodyParts) part.traverse(m => m.layers.disable(0));
      hiddenRigs.set(rig, bodyParts);
      avatars.set(rig,{rig,fallback:ids[0],seed:1});
    }
    const avatar = avatars.get(rig);
    // Stable on both clients, including circle NPCs created after prior sessions.
    if (avatar.pid!==pid) {
      const seed = Array.from(String(pid)).reduce((h,c) => (h*31+c.charCodeAt(0))>>>0,0);
      avatar.pid=pid;
      avatar.fallback=pid ? ids[seed%ids.length] : ids[0];
      avatar.seed=seed%127;
    }
    avatar.id=byKey.get(rig.avatar) || avatar.fallback;
    if (rig===me) showChoice(avatar.id);
    avatar.facing = facing || 0;
    tracked.add(avatar);
  }
  // ---- Animation files, see cheer-motion.js -------------------------------------------
  const clips = Clips(pose,joints), stand = V(), fromQ = Q(), toQ = Q(), fromAt = V(), toAt = V(), fromSize = V(), toSize = V(), colX = V(), colY = V(), colZ = V(), was = new T.Matrix4(), turnMatrix = new T.Matrix4(), stickQ = Q();
  // Joints that only a file moves by themselves go along with the one they belong to.
  function carry() { for (const [name,by] of Object.entries(Clips.CARRIED)) pose[name].copy(pose[by]); }
  function takeApart(m, name, at, q, s) {
    m.extractBasis(colX,colY,colZ);
    s.set(colX.length(),colY.length(),colZ.length());
    q.setFromRotationMatrix(turnMatrix.makeBasis(colX.divideScalar(s.x),colY.divideScalar(s.y),colZ.divideScalar(s.z)));
    at.copy(rest[name]).applyMatrix4(m);
  }
  // From where a joint was to where it is now.
  function goOver(name, from, share) {
    takeApart(from,name,fromAt,fromQ,fromSize);
    takeApart(pose[name],name,toAt,toQ,toSize);
    pose[name].compose(offset.set(0,0,0),fromQ.slerp(toQ,share),fromSize.lerp(toSize,share));
    pose[name].setPosition(offset.copy(fromAt.lerp(toAt,share)).sub(diff.copy(rest[name]).applyMatrix4(pose[name])));
  }
  const PLAIN = joints.filter(name => !/^Cloth|(Index|Middle|Ring|Pinky|Thumb)\d$/.test(name)), CHANGE = .11;
  function putStick(rig, n, share, old) {
    const side = sides[n], l = rig.limbs[n], pen = rig.pens[n], held = pen.visible ? pen : l.gripG.visible ? l.gripG : null;
    fingers(side,l.s,!!held,false,false,false,held && hold?.bend);
    if (!held) return;
    stickQ.setFromUnitVectors(up,clips.sticks[n]);
    if (share<1) stickQ.copy(old.q).slerp(toQ.setFromUnitVectors(up,clips.sticks[n]),share);
    const at = palm.copy(clips.palms[n]);
    if (share<1) at.lerpVectors(old.at,clips.palms[n],share);
    rod.copy(up).applyQuaternion(stickQ);
    pen.position.copy(at).addScaledVector(rod,.16); pen.quaternion.copy(stickQ);
    rig.penGlows[n].position.copy(at).addScaledVector(rod,.175); rig.penGlows[n].quaternion.copy(stickQ);
    for (const thing of [rig.uoRigs[n]?.g,l.gripG]) if (thing) { thing.position.copy(at); thing.quaternion.copy(stickQ); }
    lights[n].center.copy(at).addScaledVector(rod,pen.visible?.155:.143);
    lights[n].axis.copy(rod);
  }

  const olds = [0,1].map(() => ({q:Q(), at:V()}));
  const middle = V(), aside = V(), APART = .092; // From the middle of the body to a fist before the chest.
  function animate(avatar, clock) {
    const {rig,facing} = avatar, clip = Clips.get(rig.cheer), last = avatar.last ||= {pose:{}, clip:null, since:-9, at:V()};
    if (clip) stand.set(rig.cheer.x,rig.cheer.y,rig.cheer.z); else stand.set(rig.hip.x,0,rig.hip.z);
    for (const [n,l] of rig.limbs.entries()) {
      const held = rig.pens[n].visible ? rig.pens[n] : l.gripG;
      olds[n].q.copy(held.quaternion);
      olds[n].at.copy(l.W);
    }
    const id = clip ? rig.cheer.id : null;
    if (id!==last.clip) {
      // Another movement begins: go over to it from what was seen last, within a moment.
      const arms = rig.cheer?.arms, before = last.arms;
      last.durations = [0,1].map(n => {
        const next = arms?.[n], prior = before?.[n];
        if (!arms && clip) return clip.change ?? CHANGE;
        if (!next) return prior ? Clips.settle : last.change ?? CHANGE;
        if (prior && prior.raise===next.raise) return .04;
        return next.prep > 0 ? next.prep : .15;
      });
      last.arms = arms;
      last.change = clip?.change;
      last.duration = Math.max(...last.durations,CHANGE);
      last.since = clock;
      last.from = last.shown ? Object.fromEntries(PLAIN.map(name => [name,last.pose[name].clone()])) : null;
      last.sticks = last.shown && last.held?.map(h => ({q:h.q.clone(),at:h.at.clone()}));
      last.step = last.at.clone();
      last.clip = id;
    }
    if (clip) {
      clips.whole(clip,stand,facing);
      if(rig.cheer.arms) for (const n of [0,1]) if (!rig.cheer.arms[n]) {
        const pen=rig.pens[n];
        clips.sticks[n].copy(up).applyQuaternion(olds[n].q);
        clips.palms[n].copy(pen.visible?pen.position:olds[n].at).addScaledVector(clips.sticks[n],pen.visible?-.16:0);
      }
    }
    const passed = (clock-last.since)/(last.duration||CHANGE);
    if (last.from && passed<1) {
      const share = T.MathUtils.smoothstep(passed,0,1);
      const armShare = last.durations.map(d => T.MathUtils.smoothstep(clock-last.since,0,d));
      for (const name of PLAIN) {
        was.copy(last.from[name]);
        was.elements[12] += stand.x-last.step.x; was.elements[13] += stand.y-last.step.y; was.elements[14] += stand.z-last.step.z;
        goOver(name,was,/^[LR](Clav|Arm|Fore|Hand)/.test(name) ? armShare[+(name[0]==='R')] : share);
      }
      for (const n of [0,1]) {
        const from = last.sticks?.[n] || olds[n], old = {q:from.q, at:from.at.clone().add(stand).sub(last.step)};
        if (!clip) { clips.sticks[n].copy(up).applyQuaternion(olds[n].q); clips.palms[n].copy(olds[n].at); }
        putStick(rig,n,armShare[n],old);
      }
    } else if (clip) for (const n of [0,1]) putStick(rig,n,1,null);
    // Remember what is seen now.
    for (const name of PLAIN) (last.pose[name] ||= new T.Matrix4()).copy(pose[name]);
    last.held ||= [0,1].map(() => ({q:Q(), at:V()}));
    for (const [n,l] of rig.limbs.entries()) {
      const held = rig.pens[n].visible ? rig.pens[n] : l.gripG;
      last.held[n].q.copy(held.quaternion);
      last.held[n].at.copy(rig.pens[n].visible ? diff.copy(rig.pens[n].position).addScaledVector(rod.copy(up).applyQuaternion(held.quaternion),-.16) : l.W);
    }
    last.at.copy(stand);
    last.shown = true;
  }
  const bounce = [0.0, 0.072352, 0.144704, 0.268738, 0.392772, 0.517899, 0.643025, 0.742179, 0.841334, 0.903875, 0.966417, 0.983209, 1.0, 0.969149, 0.938298, 0.861227, 0.784155, 0.667433, 0.550711, 0.411696, 0.27268, 0.160585, 0.048489, 0.023964];
  function support(state) {
    const arms=state?.arms?.filter(Boolean);
    if(!arms?.length) return 0;
    const gain=T.MathUtils.lerp(.041,.016,T.MathUtils.smoothstep(state.bpm,120,190));
    return arms.reduce((sum,a)=>{
      const at=(a.phase-Math.floor(a.phase))*24+12;
      const i=Math.floor(at), v=T.MathUtils.lerp(bounce[i%24],bounce[(i+1)%24],at-i);
      // A raise rides the recorded bounce. A stroke downwards takes the body down with the
      // light and up again with it, on the light's own curve: the bounce alone started down
      // a fifth of a beat before the light did.
      return sum+(a.raise ? gain*(v-.62) : -.012*Clips.pulse(a.phase,.045,.24,.45));
    },0)/arms.length;
  }
  function drawPlayer(avatar, clock, scene) {
    const {rig,id,facing,seed} = avatar;
    if (!rig.torso.visible || !rig.torso.parent) return;
    const parent = rig.torso.parent;
    if (parent!==scene) parent.updateWorldMatrix(true,false);
    const transform = parent===scene ? null : parent.matrixWorld;
    sphere.center.copy(rig.hip);
    if (transform) sphere.center.applyMatrix4(transform);
    if (!view.intersectsSphere(sphere)) return;
    const batch = batches[id];
    beginLight();
    rest = batch.rest;
    neckRest = batch.neck;
    hold = batch.grip;
    size = 1.335*batch.scale;
    look.subVectors(rig.headM.position,rig.chest).normalize();
    step.set(0,0,0);
    for (const l of rig.limbs) step.add(l.K).sub(l.H);
    const dy=support(rig.cheer);
    const hipAt=rig.hip.clone(), chestAt=rig.chest.clone();
    const forward = new T.Vector3(-Math.sin(facing),0,-Math.cos(facing));
    hipAt.y+=dy; chestAt.y+=dy;
    hipAt.addScaledVector(forward,.20*dy);
    chestAt.addScaledVector(forward,.25*dy);
    body(hipAt,chestAt,look,facing,.051*Math.sin(clock*1.2+seed),-.067+.023*Math.sin(clock*2.3),step.normalize(),rig.chestTwist);
    for (const [i,l] of rig.limbs.entries()) {
      const side = sides[i];
      // The ankle sits above the sole, which faces wherever the shin points.
      step.subVectors(l.K,l.T).normalize();
      ankle.copy(l.T).addScaledVector(step.lerp(up,T.MathUtils.smoothstep(step.y,.1,.55)).normalize(),.058);
      const kneeAt=l.K.clone().addScaledVector(forward,-.86*dy);
      kneeAt.y+=.63*dy;
      leg(side,kneeAt,ankle,footFrame.copy(yaw).multiply(rot.setFromAxisAngle(right,l.foot.rotation.x)));
      shoulder.copy(rest[side+'Arm']).applyMatrix4(pose.Spine2);
      elbow.copy(l.E);
      const stick = rig.pens[i].visible ? rig.pens[i] :
        l.gripG.visible && l.gripG.name!=='Tomori fist' ? l.gripG : null;
      const axis = stick ? rod.copy(up).applyQuaternion(stick.quaternion) : null;
      if (stick) {
        const light = lights[i];
        light.center.copy(l.W).addScaledVector(axis,rig.pens[i].visible?.155:rig.uoRigs[i].g.visible?.143:.18);
        light.axis.copy(axis);
        if (rig.pens[i].visible) {
          light.color.copy(rig.pMats[i].color);
          light.glow=0; // It has a glow of its own already, and only lights the figure here.
          light.strength=.54;
        } else if (rig.uoRigs[i].g.visible || rig.peacocks[i]?.g.visible) {
          light.color.setHex(0xff822d);
          light.glow=rig.uoRigs[i].g.visible ? rig.uoRigs[i].level ?? 1 : 1;
          light.strength=.91*light.glow;
        }
      }
      const rail = stick || l.finger.visible || l.gripG.visible ? 0 :
        1-T.MathUtils.smoothstep(Math.hypot(l.W.y-1.13,l.W.z-.22),.024,.136);
      const goal = l.bumpWeight ? bump(l,side) : shareArm(side,l,l.W,!stick && !l.gripG.visible);
      if (l.rest>.001) {
        // At rest the arm lies as it does on a real fan, with this figure's own lengths.
        const a = rest[side+'Arm'].distanceTo(rest[side+'ForeArm'])*size, b = rest[side+'ForeArm'].distanceTo(rest[side+'Hand'])*size+.05*size;
        middle.copy(rest.LArm).add(rest.RArm).multiplyScalar(.5).applyMatrix4(pose.Spine2);
        aside.subVectors(shoulder,middle).setY(0).normalize();
        // One that hangs opens as far as the skirt beside it asks.
        turnQ.setFromAxisAngle(diff.crossVectors(aside,up),l.restFore.y<0 ? batch.room[side] : 0);
        step.copy(l.restUpper).applyQuaternion(turnQ).multiplyScalar(a).add(shoulder);
        elbow.lerp(step,l.rest);
        step.addScaledVector(diff.copy(l.restFore).applyQuaternion(turnQ),b);
        // Narrow shoulders would bring one fist into the other.
        step.addScaledVector(aside,Math.max(0,APART-aside.dot(diff.subVectors(step,middle))));
        goal.lerp(step,l.rest);
      }
      if (stick && !l.bumpWeight) {
        // What the hand holds comes along when it stops short.
        step.subVectors(goal,l.W);
        if (step.lengthSq()>1e-8) for (const held of [rig.pens[i],rig.penGlows[i],rig.uoRigs[i]?.g,rig.peacocks?.[i]?.g]) held?.position.add(step);
        lights[i].center.add(step);
      }
      arm(side,l.s,goal,!!stick||l.gripG.visible,l.finger.visible,diff.subVectors(l.tip,l.W),axis,rail,l.uprightGrip && tilt<1.3,l.clap||0,l);
    }
    carry();
    clips.wear(batch,size);
    animate(avatar,clock);
    if (batch.cloth) swing(avatar,batch);
    const raised = Math.max(rig.limbs[0].W.y,rig.limbs[1].W.y)-rig.chest.y;
    const cheer = batch.cheer[0]+(batch.cheer[1]-batch.cheer[0])*T.MathUtils.smoothstep(raised,-.2,.26);
    emit(batch,rig===window.__playerRig ? 1.06 : .91,rig.headM.visible,transform,clock,seed,cheer);
  }

  const hip = V(), chest = V(), knee = V(), end = V(), local = V(), step = V();
  // Changing your own avatar must not reshuffle the other seats.
  const frontRow = ids.filter(id => id!==shown);
  const seats = [1,3,0,2,1,2,0,3,0];
  function drawExtra(i, state, crowd, clock) {
    const {o,x,z,jump,held} = state;
    if (jump < -3 || crowd.hidden.has(i)) return;
    sphere.center.set(x,jump+o.h*.91,z);
    if (!view.intersectsSphere(sphere)) return;
    const member = o.front ? frontRow[seats[i]] : null;
    const batch = batches[member || ids[(i*3+Math.floor(i/7)+1)%ids.length]];
    rest = batch.rest;
    neckRest = batch.neck;
    hold = batch.grip;
    size = o.h;
    beginLight();
    const phase = clock*(1.65+.53*o.ph) + 6.28*o.ph;
    const sway = Math.sin(phase);
    const facing = Math.atan2(-x,z+4.7)*.72;
    hip.set(x,jump+size*.901,z);
    chest.set(x+sway*.038,jump+size*1.272,z-.018);
    look.subVectors(chest,hip).normalize();
    body(hip,chest,look,facing,.093*Math.cos(.62*phase),-.118+.04*sway);
    for (let j=0; j<2; j++) {
      const side = sides[j], s=j*2-1;
      local.set(.104*s*size,.083*size,.042*s).applyAxisAngle(up,-facing);
      ankle.set(x,jump,z).add(local);
      knee.copy(rest[side+'Leg']).applyQuaternion(yaw).multiplyScalar(size);
      knee.add(step.set(x+.024*s,jump,z-.022));
      leg(side,knee,ankle,yaw);
      shoulder.copy(rest[side+'Arm']).applyMatrix4(pose.Spine2);
      const live = held && s===o.side;
      const helper = crowd.helpers[1-j];
      const support = o.lf===-s && helper?.visible ? helper : null;
      if (live) {
        const mat = crowd.pens.instanceMatrix.array, k = 16*i;
        rod.fromArray(mat,k+4).normalize();
        end.fromArray(mat,k+12).addScaledVector(rod,-.132);
        const light=lights[j];
        light.center.fromArray(mat,k+12).addScaledVector(rod,.036);
        light.axis.copy(rod);
        crowd.pens.getColorAt(i,light.color);
        light.strength=.55;
      } else if (support) {
        end.copy(up).applyQuaternion(support.quaternion).multiplyScalar(.5*support.scale.y).add(support.position);
      } else {
        end.set(.207*s,-.435,-.099+.04*sway).multiplyScalar(size).applyAxisAngle(up,-facing).add(hip);
        end.y += size*.321;
      }
      // Solve the elbow with a stable outward bend, preserving the simulator's grip.
      axis.subVectors(end,shoulder);
      const d = axis.length();
      axis.normalize();
      bend.set(s*.68,live?-.8:-.12,.84).applyAxisAngle(up,-facing);
      bend.addScaledVector(axis,-axis.dot(bend)).normalize();
      elbow.lerpVectors(shoulder,end,.5).addScaledVector(bend,Math.sqrt(Math.max(.001,.052*size*size-.25*d*d)));
      arm(side,s,end,live,false,null,live?rod:null);
    }
    const cheer = held ? .28+.25*Math.sin(phase*3.6) : .11;
    carry();
    emit(batch,.84+.098*o.ph-.019*Math.max(0,z-1.),true,null,clock,o.ph*8,cheer);
  }
  function draw(scene, camera, audience, clock, cues, renderer) {
    lastAudience = audience;
    if (!enabled) return;
    if (!root.parent) scene.add(root);
    const crowd = personal ? null : audience.userData.avatars;
    if (crowd) {
      if (!crowd.lit) {
        crowd.rail.color.setHex(0x3b526d);
        crowd.pens.geometry.dispose();
        crowd.pens.geometry=new T.CylinderGeometry(.016,.016,.34,10);
        crowd.pens.material.onBeforeCompile = program => {
          program.fragmentShader = program.fragmentShader.replace('#include <color_fragment>',
            '#include <color_fragment>\n diffuseColor.rgb = min(vec3(1.), .085 + diffuseColor.rgb*1.14);');
        };
        crowd.pens.material.needsUpdate=true;
        crowd.lit=true;
      }
      for (const part of crowd.original) part.visible=false;
      for (const helper of crowd.helpers) helper.layers.disable(0);
    }
    view.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    used=halos.instanceCount=0;
    now=clock;
    makeRoom(tracked.size);
    const {house,front,rim,side,phase} = cues;
    const ambientOnly=window.__biliOn&&window.__hideLights;
    haze.visible=floor.visible=!ambientOnly&&!personal;
    if (ambientOnly) wash.set(.94,.82,.72,0);
    else wash.set(.88+.30*house,.86+.24*front,.82+.32*rim+.22*side,phase);
    for (const batch of Object.values(batches)) batch.count=0;
    for (const avatar of tracked) if (used<rows) drawPlayer(avatar,clock,scene);
    tracked.clear();
    if (crowd && audience.visible) {
      for (const [i,state] of crowd.points.entries()) if (state && used<rows) drawExtra(i,state,crowd,clock);
    }
    for (const batch of Object.values(batches)) {
      batch.info.needsUpdate = true;
      for (const m of batch.meshes) {
        m.visible = batch.count>0;
        m.geometry.instanceCount = batch.count;
      }
    }
    shadows.count=used;
    shadows.instanceMatrix.needsUpdate=true;
    centers.needsUpdate=axes.needsUpdate=colors.needsUpdate=true;
    glow.visible=halos.instanceCount>0;
    palette.needsUpdate = true;
    renderer?.initTexture(palette); // Sent before anything is drawn: in the middle of a picture it holds the graphics card up.
  }
  return {player,draw,setEnabled,add,bring,remove,select};
};
