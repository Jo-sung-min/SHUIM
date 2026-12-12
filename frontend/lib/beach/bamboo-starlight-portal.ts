import * as THREE from "three";
import { BAMBOO_STARLIGHT_PORTAL as gate, STARLIGHT_TRAIL, isBehindStarlightPavilion, seededRandom } from "./bamboo-trail";
import { attachStarlightGate } from "./starlight-props";

type Scalar = { value: number };
type Ground = (x: number, z: number) => number;

const planeVertex = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`;

// A glimpse of the far side in one disc. The reflection, stars and revolving
// filaments need neither a second scene render nor a new texture.
const skyFragment = `
  varying vec2 vUv;
  uniform float uTime, uReveal;
  float hash(vec2 v) {
    vec3 q = fract(v.xyx * vec3(.1031,.1030,.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float mist(vec2 p) {
    vec2 f = fract(p), i = floor(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1.,0.)), f.x),
               mix(hash(i + vec2(0.,1.)), hash(i + 1.), f.x), f.y);
  }
  void main() {
    vec2 p = (vUv - .5) * 2.3;
    float r = length(p);
    if (r > 1.14) discard;
    vec3 gold = vec3(1.,.59,.18), violet = vec3(.49,.18,1.), jade = vec3(.04,.84,.81);
    float t = uTime * .17;
    vec2 uv = p;
    float pool = 1. - smoothstep(-.236,-.23,uv.y);
    float ripple = sin(uv.y*140. + uTime*1.3 + 2.5*sin(uv.x*14.+t));
    uv.y = abs(uv.y+.235) - .235 + pool * .019 * ripple;
    vec2 q = uv * vec2(2.2,3.) + vec2(.23*t,.0);
    float cloud = .62*mist(q) + .27*mist(2.7*q) + .11*mist(7.8*q);
    float band = abs(uv.y - .18 - .42*uv.x - .2*sin(3.*uv.x+t) - .47*(cloud-.5));
    vec3 sky = mix(vec3(.056,.125,.34),vec3(.005,.005,.056),smoothstep(-.22,.65,uv.y));
    sky += mix(jade,violet,.5+.47*sin(3.5*uv.x+.5*t)) * cloud * exp(-5.5*band);
    vec2 cell = uv*22.;
    float s = hash(floor(cell));
    vec2 d = fract(cell) - .5 - (vec2(fract(s*88.),fract(s*137.))-.5)*.6;
    float stars = step(.70,s)*(.7+.3*sin(uTime*1.6 + s*154.));
    sky += stars * (1.-smoothstep(.01,.075+.065*s,length(d))) * vec3(.87,.87,1.);
    // A fine crescent and two receding banks meet in a wavering reflection.
    vec2 moon = uv - vec2(-.26,.41);
    float crescent = (1.-smoothstep(.103,.108,length(moon))) *
                     smoothstep(.089,.094,length(moon-vec2(.041,.029)));
    sky += vec3(1.,.88,.58) * (1.6*crescent + .28*exp(-9.*length(moon)));
    float hill = -.165 + .13*mist(vec2(6.*uv.x,2.)) + .13*abs(uv.x);
    sky = mix(vec3(.055,.043,.14),sky,smoothstep(hill-.006,hill+.004,uv.y));
    float bank = -.25 + .14*mist(vec2(4.*uv.x,9.)) + .084*abs(uv.x);
    sky = mix(vec3(.014,.017,.068),sky,smoothstep(bank-.005,bank+.004,uv.y));
    sky = mix(sky, sky*.62 + vec3(.006,.074,.104)*(.78+.22*ripple),pool);
    sky += vec3(.1,.7,.74) * exp(-57.*abs(p.y+.235)) * (.27+.18*sin(p.x*8.+t));
    float a = atan(p.y,p.x+.0001);
    float curl = .5+.5*sin(3.*a-3.*t+6.*r);
    vec3 rim = mix(violet,jade,curl);
    sky += rim * (.58*exp(-11.*abs(r-.96))+.48*exp(-105.*abs(r-.922-.018*curl)));
    sky += gold * (1.7*exp(-130.*abs(r-.98))+.67*exp(-120.*abs(r-.89-.032*sin(2.*a+t))));
    gl_FragColor = vec4(sky,uReveal*(1.-smoothstep(.994,1.14,r)));
    #include <colorspace_fragment>
  }`;

// The ribbons share the same sampled triangles as the player's feet.
function trailRibbon(ground: Ground) {
  const line = STARLIGHT_TRAIL.points, positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const columns = 8, rows = (line.length - 1) * 4;
  for (let j = 0; j <= rows; j++) {
    const i = Math.min(line.length - 2, Math.floor(j / 4)), t = j / 4 - i;
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    const before = line[Math.max(0, i - 1)], after = line[Math.min(line.length - 1, i + 2)];
    const dx = THREE.MathUtils.lerp(bx - before[0], after[0] - ax, t);
    const dz = THREE.MathUtils.lerp(bz - before[1], after[1] - az, t);
    for (let k = 0; k <= columns; k++) {
      const w = (k / columns - .5) * 2.5 / Math.hypot(dx, dz);
      const x = ax + (bx - ax) * t - dz * w, z = az + (bz - az) * t + dx * w;
      positions.push(x, ground(x,z) + .039, z);
      uvs.push(k / columns, j / rows);
      if (k && j) {
        const a = j * (columns + 1) + k;
        indices.push(a, a - 1, a - columns - 1, a - columns - 1, a - 1, a - columns - 2);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);
  return geometry;
}

const trailFragment = `
  varying vec2 vUv;
  uniform float uTime, uNight, uReveal;
  void main() {
    float x = vUv.x*2.-1., y = vUv.y;
    float flow = y*17. - uTime*1.7;
    float light = .5+.5*cos(flow);
    float a = abs(x - .28*sin(9.*y-.5) - .08*sin(23.*y + uTime*.48));
    float b = abs(x + .38*sin(9.*y-.35) + .09*cos(17.*y-uTime*.39));
    vec3 gold = vec3(1.,.6,.19);
    vec3 iridescent = mix(vec3(.38,.19,1.), vec3(.06,.79,.72), light);
    vec3 glow = gold*(exp(-a*76.)+.17*exp(-a*12.))*(.38+.62*light)
              + iridescent*(.62*exp(-b*49.)+.18*exp(-b*7.))*(1.-light*.5)
              + iridescent*.02*exp(-3.*x*x);
    float edge = smoothstep(.23,.66,y)*(1.-smoothstep(.91,1.,y))*(1.-smoothstep(.62,1.,abs(x)));
    gl_FragColor = vec4(glow,edge*uReveal*mix(.72,.48,uNight));
    #include <colorspace_fragment>
  }`;

function fireflies(ground: Ground, mobile: boolean) {
  const rand = seededRandom(6129), line = STARLIGHT_TRAIL.points;
  const vertices: number[] = [], animation: number[] = [];
  const add = (x:number, y:number, z:number, size:number, tint:number, drift:number) => {
    vertices.push(x,y,z,size); animation.push(rand() * 6.28,tint,drift);
  };
  // Only the far end of the unmarked path sparkles.
  const count = mobile ? 52 : 84;
  const start = Math.floor(line.length * .37);
  // Even the low quality prefix spans the entire trail and ring.
  for (let i = 0; i < count; i++) {
    if (i % 3 === 0) {
      const angle = rand() * 6.28, r = gate.radius * (.56 + .5 * rand());
      const x = Math.cos(angle) * r, front = .1 + .48 * rand();
      add(gate.x + Math.cos(gate.yaw)*x + Math.sin(gate.yaw)*front,
        ground(gate.x,gate.z) + gate.centerY + r * Math.sin(angle),
        gate.z - Math.sin(gate.yaw)*x + Math.cos(gate.yaw)*front, .13+rand()*.37, rand(), .14);
    } else {
      const [px,pz] = line[start + Math.floor(rand() * (line.length - start))];
      const x = px + (rand() - .5) * 1.7, z = pz + (rand() - .5) * 1.7;
      add(x, ground(x,z) + .25 + rand()**2 * 1.28, z, .15 + rand()*.29, rand(), .17);
    }
  }
  const geometry = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1,1);
  geometry.setIndex(quad.index);
  geometry.setAttribute("position",quad.getAttribute("position"));
  geometry.setAttribute("uv",quad.getAttribute("uv"));
  quad.dispose();
  geometry.setAttribute("aSite", new THREE.InstancedBufferAttribute(new Float32Array(vertices),4));
  geometry.setAttribute("aLife", new THREE.InstancedBufferAttribute(new Float32Array(animation),3));
  geometry.instanceCount = vertices.length / 4;
  const bounds = new THREE.Box3();
  for (let i=0; i<vertices.length; i+=4) bounds.expandByPoint(new THREE.Vector3(vertices[i],vertices[i+1],vertices[i+2]));
  geometry.boundingSphere = bounds.expandByScalar(.8).getBoundingSphere(new THREE.Sphere());
  return geometry;
}

const fireflyVertex = `
  uniform float uTime, uReveal;
  attribute vec4 aSite;
  attribute vec3 aLife;
  varying vec2 vUv;
  varying vec3 tint;
  varying float blink;
  void main() {
    vUv = uv;
    float t = uTime * .8 + aLife.x;
    vec3 point = aSite.xyz + aLife.z * vec3(cos(t),sin(t*1.4),sin(t));
    vec4 center = viewMatrix * vec4(point,1.);
    tint = mix(vec3(1.,.65,.18),aLife.y < .65 ? vec3(.2,.96,.94) : vec3(.73,.38,1.),smoothstep(.28,.45,aLife.y));
    blink = uReveal * (.73 + .27*sin(2.5*t)) * smoothstep(.35,1.6,-center.z);
    center.xy += position.xy * aSite.w * (.82 + .18*sin(t*2.5));
    gl_Position = projectionMatrix * center;
  }`;
const fireflyFragment = `
  varying vec2 vUv;
  varying vec3 tint;
  varying float blink;
  void main() {
    vec2 p = abs(vUv - .5)*2.;
    float d = dot(p,p);
    float crossLight = max(0.,1.-11.*p.x*p.y-p.x*1.35-p.y);
    float a = .2*exp(-4.8*d)+.7*exp(-28.*d)+pow(crossLight,3.)*1.28;
    gl_FragColor = vec4(tint + vec3(.7)*exp(-82.*d),blink*min(1.,a)*(1.-smoothstep(.55,1.,d)));
    #include <colorspace_fragment>
  }`;

export function buildBambooStarlightPortal(parent: THREE.Group, time: Scalar, night: Scalar, ground: Ground, mobile: boolean) {
  const root = new THREE.Group(), frame = new THREE.Group();
  root.name = "bamboo-starlight"; frame.name = "starlight-gate-frame";
  root.visible = false;
  parent.add(root); root.add(frame);
  frame.position.set(gate.x, ground(gate.x, gate.z), gate.z);
  frame.rotation.y = gate.yaw;
  const uniforms = { uTime: time, uNight: night, uReveal: { value: 0 } };
  const material = (vertexShader: string, fragmentShader: string, additive = true) => new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, toneMapped: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const size = gate.radius * 2.3;
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(size,size), material(planeVertex,skyFragment,false));
  sky.name = "starlight-opening"; sky.position.set(0,gate.centerY,.015);
  sky.renderOrder = 2; frame.add(sky);
  const ribbon = new THREE.Mesh(trailRibbon(ground), material(planeVertex,trailFragment));
  ribbon.name = "starlight-ribbon"; ribbon.renderOrder = 3;
  ribbon.material.side = THREE.DoubleSide; ribbon.material.forceSinglePass = true;
  const sparks = new THREE.Mesh(fireflies(ground,mobile), material(fireflyVertex,fireflyFragment));
  sparks.name = "starlight-dust"; sparks.renderOrder = 5;
  root.add(ribbon,sparks);
  const full = sparks.geometry.instanceCount;
  const forwardX = Math.sin(gate.yaw), forwardZ = Math.cos(gate.yaw);
  const detachGate = attachStarlightGate(frame);
  const [bendX, bendZ] = STARLIGHT_TRAIL.points[Math.floor(STARLIGHT_TRAIL.points.length * .52)];
  let disposed = false;
  return {
    get visible() { return root.visible; },
    // Reuse the forest's nearest-light pool rather than adding scene lights.
    lights: [
      { x: bendX, y: ground(bendX,bendZ) + 1.2, z: bendZ, color: 0x94e1e7, strength: .31 },
      { x: gate.x, y: frame.position.y + gate.centerY, z: gate.z, color: 0xc6b0ff, strength: 1.1 },
    ],
    update(camera: THREE.Vector3, walker: { x: number; z: number } = camera) {
      // Orbiting the camera from a seat must never reveal the secret.
      root.visible = isBehindStarlightPavilion(walker.x, walker.z);
      if (!root.visible) { uniforms.uReveal.value = 0; return; }
      const distance = Math.hypot(walker.x - gate.x, walker.z - gate.z);
      uniforms.uReveal.value = .2 + .8 * (1 - THREE.MathUtils.smoothstep(distance, 5, 9));
      // When the player turns back, a close third-person orbit can land inside
      // the arch. Hide its back while the lens crosses the threshold.
      const dx = camera.x - gate.x, dz = camera.z - gate.z;
      frame.visible = dx * forwardX + dz * forwardZ > .05 || Math.abs(dx * forwardZ - dz * forwardX) > 2.8;
    },
    setQuality(low: boolean) {
      sparks.geometry.instanceCount = low ? Math.ceil(full / 2) : full;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      detachGate();
      root.removeFromParent();
      for (const mesh of [sky,ribbon,sparks]) { mesh.geometry.dispose(); mesh.material.dispose(); }
      root.clear(); frame.clear();
    },
  };
}
