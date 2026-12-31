// A row of fountains along the front of the stage, for shows in which the members change hair or
// clothes. The water shoots up from the middle outwards until it hides everybody, they change
// behind it, and on the beat it bursts into drops. All of it comes from the time in the song
// alone, so pausing and seeking need nothing of their own.
(() => {
  'use strict';
  const T = window.THREE;
  const RISE = .62, OPEN = .08, GONE = 1.5; // Seconds: from the first water to the change, from there until it bursts, until the last drop.
  const FRONT = -1.05, WIDE = 6.1, DEEP = 1, TALL = 3; // Metres: from the ground before the stage, as wide as it is. Heights count from the boards.
  const DROPS = 1500;
  const CELLS = 256;
  // Soft lumps come from a small picture of chance values. Worked out for every dot of a wall as
  // large as the screen they would keep the graphics card of a phone from its sixty pictures.
  const NOISE = `uniform sampler2D chance;
    float grain(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
    float lumps(vec2 p){vec2 i=floor(p),f=p-i;return texture2D(chance,(i+f*f*(3.-2.*f)+.5)/${CELLS.toFixed(1)}).r;}`;

  window.stageWater = (count, deck) => {
    const group = new T.Group(), hues = Array.from({length:count}, () => new T.Vector3(1, 1, 1)), since = {value:-9}, size = {value:1}, things = [];
    let seed = 7;
    const dice = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const chance = new T.DataTexture(new Uint8Array(CELLS * CELLS).map(() => dice() * 256), CELLS, CELLS, T.LuminanceFormat);
    chance.wrapS = chance.wrapT = T.RepeatWrapping;
    chance.magFilter = chance.minFilter = T.LinearFilter;
    chance.needsUpdate = true;
    const uniforms = {since, size, hues:{value:hues}, chance:{value:chance}};
    // The members' colours melt into each other along the row.
    const LIT = `uniform vec3 hues[${count}];
      vec3 lit(float x){
        float k=clamp((x/${WIDE.toFixed(1)}*.5+.5)*${count.toFixed(1)}-.5,0.,${(count - 1).toFixed(1)});vec3 found=hues[0];
        for(int i=1;i<${count};i++)found=mix(found,hues[i],smoothstep(0.,1.,k-float(i-1)));
        return found;
      }`;

    // Two sheets of jets, one behind the other, open at the top where they fray out.
    const sheet = new T.PlaneGeometry(2 * WIDE, TALL + DEEP, 60, 14).translate(0, (TALL - DEEP) / 2, 0);
    const jets = layer => new T.ShaderMaterial({
      transparent:true, depthWrite:false, side:T.DoubleSide, uniforms, defines:{LAYER:layer.toFixed(1)},
      vertexShader:`${LIT}uniform float since;varying vec2 at;varying vec3 hue;
        void main(){
          at=position.xy;hue=lit(position.x);
          float burst=max(0.,since-${OPEN});
          vec3 p=vec3(position.x,${deck.toFixed(3)}+position.y,${FRONT.toFixed(2)}-LAYER*.1);
          p.z+=.015*sin(position.x*9.+position.y*5.-since*21.)+burst*max(0.,position.y)*(.3-LAYER*.5);
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
          // Seen from the stage itself the wall is behind the members. There it splashes over the camera.
          if(cameraPosition.z<${(FRONT - .2).toFixed(2)}){
            at=vec2(position.x*.35,(position.y+${DEEP.toFixed(1)})*.5);
            gl_Position=vec4(position.x/${WIDE.toFixed(1)},(position.y+${DEEP.toFixed(1)})*${(2 / (TALL + DEEP)).toFixed(3)}-1.,-1.,1.);
          }
        }`,
      fragmentShader:`uniform float since;varying vec2 at;varying vec3 hue;${NOISE}
        void main(){
          float x=at.x+LAYER*37.3,late=abs(at.x)*.034;
          float up=clamp((since+${RISE}-late)/${(RISE - .3).toFixed(2)},0.,1.),burst=pow(clamp((since-${OPEN}-late*.5)/.6,0.,1.),.7);
          // A nozzle every thirty centimetres, higher towards the middle. What is thrown up comes down again.
          float place=at.x/.305,own=grain(vec2(floor(place+.5),LAYER)),core=1.-abs(fract(place+.5)-.5)*2.,thin=lumps(vec2(x*26.,3.));
          float full=2.1+.3*(1.-at.x*at.x/${(WIDE * WIDE).toFixed(1)})+own*.18+core*.3+thin*.14;
          float high=-1.+(full+1.)*(1.-pow(1.-clamp(up*1.25-own*.25,0.,1.),2.2))-burst*burst*2.6*(.5+thin*.8);
          if(at.y>high)discard;
          float run=since<${OPEN}?since*5.2:${(OPEN * 5.2).toFixed(3)}+(since-${OPEN})*1.4,tip=smoothstep(high-.7,high,at.y);
          float threads=lumps(vec2(x*24.,at.y*1.1-run)),foam=lumps(vec2(x*8.,at.y*4.2-run*1.7)),fine=lumps(vec2(x*52.,at.y*3.6-run*2.3));
          float body=threads*.42+foam*.28+fine*.3;
          // Single jets while it rises, one wall at the change, torn from the tips down after it.
          float closed=smoothstep(.8,1.,up)*(1.-smoothstep(high-.4,high-.05,at.y));
          float stream=smoothstep(.1,.85,core+(up-.5)*.5)*(.35+body);
          float veil=mix(clamp(stream,0.,1.)*(1.-tip*(1.-fine)),1.,closed);
          veil*=1.-smoothstep(body-.1,body+.02,burst*1.25-.12+burst*tip*.5);
          float foot=(1.-smoothstep(-${DEEP.toFixed(1)},.25,at.y))*(.4+foam*.7);
          float white=clamp(smoothstep(.36,.68,body)*.7+core*core*.25+tip*.6+foot,0.,1.);
          vec3 paint=mix(mix(vec3(.14,.5,.95),hue,.5),mix(vec3(.94,.99,1.),hue,.12),white)*(1.-LAYER*.15);
          gl_FragColor=vec4(paint,clamp(veil,0.,1.)*(1.-smoothstep(${(WIDE - .25).toFixed(2)},${WIDE.toFixed(2)},abs(at.x))));
        }`
    });

    // The drops it bursts into, thrown up and out. Some already splash about at the foot while it rises.
    const drops = new T.BufferGeometry();
    drops.setAttribute('position', new T.BufferAttribute(new Float32Array(DROPS * 3).map(dice), 3));
    drops.setAttribute('own', new T.BufferAttribute(new Float32Array(DROPS * 3).map(dice), 3));
    const spray = new T.ShaderMaterial({
      transparent:true, depthWrite:false, uniforms,
      vertexShader:`${LIT}attribute vec3 own;uniform float since,size;varying vec3 hue;varying float shown;
        void main(){
          float x=(position.x*2.-1.)*${(WIDE - .1).toFixed(1)},late=abs(x)*.034,early=step(.7,own.x);
          float t=since-mix(${OPEN}-.05+late*.5+own.x*.12,late-${RISE}+own.y*.6,early);
          float y=mix(.2+position.y*2.5,.02,early)+t*mix(.4+own.y*2.6,1.5+own.y*2.,early)-4.6*t*t;
          hue=lit(x);
          shown=step(0.,t)*step(-.5,y)*(1.-smoothstep(.85,1.4,t));
          vec4 p=viewMatrix*vec4(x+(own.z-.5)*t*1.6,${deck.toFixed(3)}+y,${FRONT.toFixed(2)}+(position.z-.4)*t*2.2,1.);
          gl_Position=shown>0.?projectionMatrix*p:vec4(2.,2.,2.,1.);
          gl_PointSize=clamp(size*(.009+.022*own.z*own.z*own.z)/max(.1,-p.z),1.5,40.);
        }`,
      fragmentShader:`varying vec3 hue;varying float shown;
        void main(){
          vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.)discard;
          float shine=exp(-dot(q-vec2(-.3,-.35),q-vec2(-.3,-.35))*7.);
          gl_FragColor=vec4(mix(mix(vec3(.45,.8,1.),hue,.4),vec3(1.),.35+.65*shine),shown*(1.-r*r*.6));
        }`
    });

    const buffer = new T.Vector2();
    [new T.Mesh(sheet, jets(1)), new T.Mesh(sheet, jets(0)), new T.Points(drops, spray)].forEach((thing, i) => {
      thing.frustumCulled = false;
      thing.renderOrder = 6 + i;
      group.add(thing);
      things.push(thing);
    });
    things[2].onBeforeRender = (renderer, _, camera) => { size.value = renderer.getDrawingBufferSize(buffer).y * camera.projectionMatrix.elements[5]; };
    group.visible = false;
    let shown = null;
    return {
      group,
      // seconds: before or after the change. colours: from left to right.
      paint(seconds, colours) {
        group.visible = seconds > -RISE && seconds < GONE;
        since.value = seconds;
        if (shown === colours) return;
        shown = colours;
        // As bright as they get and half way to white.
        colours.forEach((colour, i) => { const c = new T.Color(colour), top = Math.max(c.r, c.g, c.b, .01); hues[i].set(.4 + .6 * c.r / top, .4 + .6 * c.g / top, .4 + .6 * c.b / top); });
      },
      // Draws it all once with nothing to be seen, so no picture has to wait for it when the water comes.
      warm() { group.visible = true; since.value = -9; },
      dispose() { chance.dispose(); for (const thing of things) thing.material.dispose(); sheet.dispose(); drops.dispose(); }
    };
  };
})();
