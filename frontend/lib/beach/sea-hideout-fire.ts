import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const NOISE = `
  float grain(vec2 p) {
    vec2 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    vec4 x=fract((i.x+vec4(0,1,0,1))*.1031);
    vec4 y=fract((i.y+vec4(0,0,1,1))*.11369);
    vec4 h=(x+y+19.19)*(x*1.7+y*.9);
    vec4 v=fract((h+x)*(h+y));
    return mix(mix(v.x,v.y,f.x),mix(v.z,v.w,f.x),f.y);
  }`;

// The bottom slab rises above the folded rug. The second profile turns back
// in on itself to form the stone lip and the deep, fire-blackened interior.
function hearthGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  function add(g: THREE.BufferGeometry, surface: number) {
    const piece = g.index ? g.toNonIndexed() : g;
    if (piece !== g) g.dispose();
    const count = piece.attributes.position.count;
    piece.setAttribute("surface", new THREE.BufferAttribute(new Float32Array(count).fill(surface), 1));
    parts.push(piece);
  }
  const lathe = (rim: number[][], kind: number) =>
    add(new THREE.LatheGeometry(rim.map(([r,y]) => new THREE.Vector2(r,y)), 56), kind);
  lathe([[.60,.0],[.65,.045],[.673,.06],[.675,.151],[.668,.17],[.64,.185],[0,.185]],0);
  lathe([[.29,.18],[.35,.19],[.354,.21],[.46,.238],[.525,.307],[.56,.375],
    [.557,.395],[.543,.407],[.497,.407],[.473,.39],[.45,.33],[.36,.29],[0,.28]],0);
  for (const [y,r] of [[.115,.675],[.287,.510],[.366,.556]]) {
    add(new THREE.TorusGeometry(r,.005,5,56).rotateX(Math.PI/2).translate(0,y,0),1);
  }
  // Scattered facets leave pinpoints of hotter coal visible between the logs.
  for (let i=0; i<78; i++) {
    const a = i*2.39996, r = .406*Math.sqrt(i/78);
    const g = new THREE.IcosahedronGeometry(1,0);
    g.scale(.065+.02*Math.sin(i*9), .038+.012*Math.cos(i), .078);
    g.rotateY(a*2.1).translate(r*Math.cos(a), .321+.019*Math.sin(i*4), r*Math.sin(a));
    add(g,2);
  }
  // Two crossing layers of irregular billets. Keep the end grain distinct
  // from the lengthwise fissures on the bark.
  for (let i=0; i<6; i++) {
    const billet = new THREE.CylinderGeometry(.064,.073,.74-.041*(i%3),10,7);
    const g = billet.toNonIndexed();
    billet.dispose();
    const { position, normal } = g.attributes;
    const surfaces = new Float32Array(position.count);
    for(let j=0; j<position.count; j++) {
      const x=position.getX(j), y=position.getY(j), z=position.getZ(j);
      const k=1+.094*Math.sin(x*66+z*19+i)+.042*Math.cos(y*31+z*17);
      position.setXYZ(j,x*k,y+.009*Math.sin(x*51+i*7),z*k);
      surfaces[j]=Math.abs(normal.getY(j))>.9 ? 4 : 3;
    }
    g.computeVertexNormals();
    g.rotateX(Math.PI/2+.095*Math.sin(i*4));
    g.translate((i%3-1)*.166, i<3 ? .401 : .514, .025*Math.sin(i));
    g.rotateY((i<3 ? .32 : 1.89)+.096*Math.cos(i*5));
    g.setAttribute("surface",new THREE.BufferAttribute(surfaces,1));
    parts.push(g);
  }
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return geometry;
}

const HEARTH_FRAGMENT = `
  uniform float heat;
  varying vec3 p,n;
  varying vec2 st;
  varying float kind;
  ${NOISE}
  void main() {
    vec2 q=p.xz+vec2(.53,.87)*p.y;
    float radius=length(p.xz);
    float light=max(0.,dot(normalize(n),normalize(vec3(0.,.80,0.)-p)));
    float dust=grain(q*98.);
    float mottling=grain(q*16.+dust*.2);
    float glow=0.;
    vec3 color;
    if(kind<1.5) {
      float stone=.66+.46*mottling+.24*dust;
      color=vec3(.24,.197,.185)*stone;
      if(kind>.5) color=vec3(.69,.398,.175)*(.95+dust*.15);
      float shade=smoothstep(.03,.20,p.y)*.62+.38;
      color*=shade*(vec3(.57,.53,.56)+vec3(1.78,.90,.43)*heat*light);
      color+=vec3(.42,.16,.032)*heat*light*smoothstep(.32,.41,p.y);
    } else if(kind<2.5) {
      float ash=smoothstep(.32,.72,mottling)*max(0.,n.y);
      color=vec3(.10,.065,.048)+vec3(.35,.28,.22)*dust*ash;
      glow=(1.-ash)*(.55+.62*dust)*(.96-.45*n.y);
    } else {
      float bark=grain(st*vec2(29.,4.)+.15*mottling);
      float split=grain(st*vec2(60.,11.)+.27*bark);
      float charred=1.-smoothstep(.19,.47,radius+.11*(bark-.5));
      color=mix(vec3(.38,.184,.089),vec3(.078,.052,.044),charred);
      color*=.37+.65*bark+.37*dust+.58*light;
      glow=smoothstep(.60,.82,.57*bark+.43*split)*(.41+charred);
      if(kind>3.5) {
        vec2 end=st-.5+vec2(.09,-.065)*sin(33.*radius);
        float distanceToCore=length(end);
        float ring=sin(92.*distanceToCore+3.5*mottling+dust*2.1);
        float cracks=abs(sin(atan(end.y,end.x)*3.+mottling*.68));
        float crack=(1.-smoothstep(.0,.17,cracks))*smoothstep(.14,.34,distanceToCore);
        color=vec3(.46,.203,.098)*(.68+.12*ring+.30*mottling-.4*crack);
        color*=1.-.63*smoothstep(.29,.55,length(st-.5)+.08*dust);
        glow*=.22;
      }
    }
    float ember=glow*heat;
    color+=vec3(1.37,.44,.029)*ember+vec3(.0,.33,.13)*ember*ember;
    gl_FragColor=vec4(color,1.);
  }`;

// Closed, curved flame volumes, each narrowing and bending independently.
// A moving density field eats into the tips as the hot gases rise.
const FLAME_VERTEX = `
  uniform float time, heat;
  attribute vec4 flame;
  varying vec3 flow;
  varying float edge;
  void main() {
    float h=uv.y, seed=flame.x*37.+flame.y*19.;
    float phase=h*10.-time*6.2+seed;
    float flicker=1.+.20*sin(phase)+.17*sin(phase*1.7+seed);
    float width=.85*flame.z*pow(1.-h,.66)*flicker*smoothstep(0.,.14,h);
    vec2 offset=vec2(sin(phase)+.38*sin(phase*1.84),cos(phase*.83))*(.018+h*.043);
    vec2 center=flame.xy*(1.-.46*h)+offset;
    vec3 local=vec3(0.);
    local.xz=center+position.xz*width;
    local.y=.396+.018*sin(seed*2.)+h*flame.w*(.67+.30*heat+.084*sin(time*6.7+seed));
    vec4 view=modelViewMatrix*vec4(local,1.);
    vec3 radial=normalize(normalMatrix*vec3(position.x,.3,position.z));
    edge=dot(radial,normalize(-view.xyz));
    flow=vec3(position.xz+seed,h);
    gl_Position=projectionMatrix*view;
  }`;

const FLAME_FRAGMENT = `
  uniform float time;
  varying vec3 flow;
  varying float edge;
  ${NOISE}
  void main() {
    float h=flow.z;
    vec2 q=vec2(1.4*flow.x+.47*flow.y,h*5.9-time*3.85);
    float turbulence=grain(q)*.64+grain(q*2.13+flow.y*.18)*.36;
    float depth=clamp(edge+.24,0.,1.);
    float density=depth*.34+turbulence*.98-h*.69-.07;
    float opacity=smoothstep(-.03,.29,density)*smoothstep(.0,.31,h)*(1.-smoothstep(.72,1.,h));
    float core=smoothstep(.25,.74,density);
    vec3 color=mix(vec3(1.,.138,.012),vec3(1.,.64,.143),core);
    color+=vec3(.0,.15,.218)*core*core;
    gl_FragColor=vec4(color,opacity*(.20+.54*depth));
  }`;

function flameGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  for(let i=0; i<15; i++) {
    const a=i*2.4, r=.311*Math.sqrt(i/15);
    const g=new THREE.CylinderGeometry(1,1,1,10,16,true);
    const count=g.attributes.position.count, data=new Float32Array(count*4);
    const flame=[r*Math.cos(a),r*Math.sin(a),i<4 ? .155 : .094,1.0-1.62*r+.098*Math.sin(a)];
    for(let j=0;j<count;j++) data.set(flame,j*4);
    g.setAttribute("flame",new THREE.BufferAttribute(data,4));
    parts.push(g);
  }
  const geometry=mergeGeometries(parts);
  for (const part of parts) part.dispose();
  geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.89,0),.82);
  return geometry;
}

// One draw for the low, wide aureole and the tiny rising cinders.
const SPARK_VERTEX = `
  uniform float time;
  attribute float seed;
  varying float opacity;
  varying vec2 st;
  void main() {
    st=position.xy*2.;
    float life=fract(seed+time*(.55+.34*fract(seed*11.)));
    float a=seed*74.;
    vec3 p=vec3(.29*sin(a),.49+life*(.56+.71*fract(seed*18.)),.29*cos(a));
    p.xz+=vec2(sin(life*9.+a),cos(life*7.-a))*.095*life;
    vec2 size=vec2(.028,.056)*(.6+.57*fract(seed*13.));
    opacity=smoothstep(.0,.25,life)*(1.-smoothstep(.39,1.,life));
    if(seed<0.) {
      p=vec3(0.,.707,0.);
      size=vec2(2.16,1.86);
      opacity=-1.;
    }
    vec4 view=modelViewMatrix*vec4(p,1.);
    view.xy+=position.xy*size;
    // Keep the soft glow in front of the logs without changing its angular
    // size. Individual sparks still pass behind the wood at their true depth.
    if(seed<0.) view.xyz*=max(.25,1.-.54/max(-view.z,.001));
    gl_Position=projectionMatrix*view;
  }`;

export class HideoutCampfire {
  private readonly light = new THREE.PointLight(0xff913b,4.8,4.9,2);
  private readonly uniforms = { time: { value: 0 }, heat: { value: 1 } };

  constructor(scene: THREE.Scene, x: number, z: number) {
    const root = new THREE.Group();
    root.position.set(x,0,z);
    root.name="hideout-campfire";
    const hearth = new THREE.Mesh(hearthGeometry(),new THREE.ShaderMaterial({
      uniforms: this.uniforms, toneMapped: false,
      vertexShader: `
        attribute float surface;
        varying vec3 p,n;
        varying vec2 st;
        varying float kind;
        void main() {
          p=position; n=normal; st=uv; kind=surface;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader: HEARTH_FRAGMENT,
    }));
    hearth.name="hideout-hearth";
    const glow = {
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false,
    };
    const fire = new THREE.Mesh(flameGeometry(),new THREE.ShaderMaterial({
      ...glow, vertexShader: FLAME_VERTEX, fragmentShader: FLAME_FRAGMENT,
    }));
    fire.name="hideout-flames";
    const flakes = Array.from({length:29},(_,i) => {
      const g=new THREE.PlaneGeometry();
      g.setAttribute("seed",new THREE.BufferAttribute(new Float32Array(4).fill(i===0 ? -1 : i*.61803),1));
      return g;
    });
    const sparks = new THREE.Mesh(mergeGeometries(flakes),new THREE.ShaderMaterial({
      ...glow, vertexShader: SPARK_VERTEX,
      fragmentShader: `
        uniform float heat;
        varying vec2 st;
        varying float opacity;
        void main() {
          float r=length(st);
          float mist=pow(max(0.,1.-r),2.65)*heat;
          gl_FragColor=opacity<0. ? vec4(1.,.35,.048,.40*mist)
            : vec4(1.,.68,.19,opacity*(1.-smoothstep(.05,.82,r)));
        }`,
    }));
    for (const g of flakes) g.dispose();
    sparks.geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.78,0),1.42);
    sparks.name="hideout-sparks";
    const contact = new THREE.Mesh(new THREE.CircleGeometry(.90,36),new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false,
      vertexShader: `
        varying vec2 st;
        void main(){
          st=position.xy;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec2 st;
        void main() {
          float falloff=1.-smoothstep(.60,.90,length(st));
          gl_FragColor=vec4(.073,.018,.009,.67*falloff*falloff);
        }`,
    }));
    contact.name="hideout-hearth-shadow";
    contact.rotation.x=-Math.PI/2;
    contact.position.y=.055;
    contact.renderOrder=-1;
    contact.raycast = fire.raycast = sparks.raycast = () => {};
    this.light.name="hideout-firelight";
    this.light.position.set(0,.84,0);
    root.add(hearth, contact, fire, sparks, this.light);
    scene.add(root);
  }

  update(time: number) {
    const heat=1+.068*Math.sin(time*4.7)+.047*Math.sin(time*9.8)+.026*Math.sin(time*17.1);
    this.uniforms.time.value=time;
    this.uniforms.heat.value=heat;
    this.light.intensity=4.8*heat;
  }
}
