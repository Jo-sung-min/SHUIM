import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Daylight } from "./daylight";
import type { PavilionSeat } from "./bamboo-trail";
import { HideoutBlankets } from "./sea-hideout-blankets";
import { HIDEOUT_FIRE } from "./sea-hideout-layout";
import { HideoutCampfire } from "./sea-hideout-fire";
import { HideoutWater } from "./sea-hideout-water";
import { buildPillowFort } from "./sea-hideout-fort";

type Point = [number, number, number];
type Size = [number, number, number];

// All the small halos share a single additive draw, with the real room and
// curtains still testing against their depth. No fullscreen bloom pass.
function lightHalos(lights: { point: Point; size: number; color: number }[]) {
  const parts = lights.map(({ point, size, color }) => {
    const g = new THREE.PlaneGeometry(size,size);
    const center = new Float32Array(12), tint = new Float32Array(12);
    const c = new THREE.Color(color);
    for (let i = 0; i < 4; i++) {
      center.set(point, i*3); c.toArray(tint,i*3);
    }
    g.setAttribute("center",new THREE.BufferAttribute(center,3));
    g.setAttribute("tint",new THREE.BufferAttribute(tint,3));
    return g;
  });
  const halos = new THREE.Mesh(mergeGeometries(parts), new THREE.ShaderMaterial({
    vertexShader: `
      attribute vec3 center, tint;
      varying vec2 vUv;
      varying vec3 lightColor;
      void main() {
        vec4 p = viewMatrix*vec4(center,1.);
        p.xy += position.xy;
        gl_Position = projectionMatrix*p;
        vUv = uv*2.-1.;
        lightColor = tint;
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 lightColor;
      void main() {
        float d = length(vUv);
        float halo = max(0., 1.-d);
        gl_FragColor = vec4(lightColor, .64*pow(halo,3.)+.50*pow(halo,10.));
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  for (const part of parts) part.dispose();
  halos.frustumCulled = false;
  halos.raycast = () => {};
  return halos;
}

function grainTexture(stone: boolean) {
  const w = 256, h = 128, pixels = new Uint8Array(w * h * 4);
  let seed = 713;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const speckle = seed / 4294967296;
    const bend = Math.sin(x * Math.PI / 128) + .35 * Math.sin(x * Math.PI / 32 + y * .07);
    const grain = stone ? Math.sin(y * .39 + bend * 2) * 9 + Math.sin(y * .8 + x * .10) * 5
      : Math.sin(y * .79 + bend * 2) * 15 + Math.sin(y * 2.65 + bend * 5) * 10;
    const shade = Math.round(211 + grain + (speckle - .5) * (stone ? 28 : 16));
    pixels.set([shade, shade, shade, 255], (y * w + x) * 4);
  }
  const texture = new THREE.DataTexture(pixels, w, h, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter; texture.needsUpdate = true;
  return texture;
}

export class SeaHideoutWorld {
  private readonly blankets: HideoutBlankets;
  private readonly campfire: HideoutCampfire;
  private readonly water: HideoutWater;
  private readonly skyLight = new THREE.HemisphereLight(0xc8e3ff, 0xa07089, 1.1);
  private readonly sun = new THREE.DirectionalLight(0xffe9cb, 1.2);
  private readonly hearth = new THREE.PointLight(0xffa453, 20, 8, 2);

  constructor(scene: THREE.Scene) {
    this.water = new HideoutWater(scene);
    this.campfire = new HideoutCampfire(scene, HIDEOUT_FIRE.x, HIDEOUT_FIRE.z);
    scene.add(this.skyLight, this.sun, this.hearth);
    this.sun.position.set(-25, 40, -16);
    this.hearth.position.set(1.1, 1.15, -1.45);
    const batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const surface = (map?: THREE.Texture) => new THREE.MeshStandardMaterial({ map: map ?? null, roughness: .94, vertexColors: true });
    const stone = surface(grainTexture(true)), wood = surface(grainTexture(false)), plain = surface();
    const ember = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    let seed = 1147;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const shade = new THREE.Color();
    function place(geometry: THREE.BufferGeometry, mat: THREE.Material, color: number, at: Point, size: Size, rotation: Point = [0, 0, 0]) {
      const g = geometry.index ? geometry.toNonIndexed() : geometry;
      g.scale(...size); g.rotateX(rotation[0]); g.rotateY(rotation[1]); g.rotateZ(rotation[2]); g.translate(...at);
      const pos = g.getAttribute("position"), colors = new Float32Array(pos.count * 3);
      shade.setHex(color);
      for (let i = 0; i < pos.count; i++) shade.toArray(colors, i * 3);
      g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      const batch = batches.get(mat);
      if (batch) batch.push(g); else batches.set(mat, [g]);
      if (geometry !== g) geometry.dispose();
      return g;
    }
    const box = (at: Point, size: Size, color: number, mat: THREE.Material = wood, rotation?: Point) =>
      place(new THREE.BoxGeometry(), mat, color, at, size, rotation);
    const soft = (at: Point, size: Size, color: number) =>
      place(new RoundedBoxGeometry(...size, 2, .09), plain, color, at, [1, 1, 1]);
    const cylinder = (at: Point, top: number, bottom: number, height: number, color: number, mat: THREE.Material = plain, n = 12) =>
      place(new THREE.CylinderGeometry(top, bottom, height, n), mat, color, at, [1, 1, 1]);
    function line(from: Point, to: Point, r: number, color: number, mat = wood) {
      const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), dir = b.clone().sub(a);
      const g = new THREE.CylinderGeometry(r, r, dir.length(), 7);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
      place(g, mat, color, a.lerp(b, .5).toArray(), [1, 1, 1]);
    }
    function rock(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: number) {
      const g = new THREE.IcosahedronGeometry(1, 1), p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) {
        const a = p.getX(i), b = p.getY(i), c = p.getZ(i);
        const k = 1 + .115 * Math.sin(a * 9 + x + c * 4) * Math.cos(b * 7 - z);
        p.setXYZ(i, a * k + .13*b, b*k, c*k);
      }
      g.computeVertexNormals();
      place(g, stone, color, [x,y,z], [sx,sy,sz], [0, random()*.48-.24, 0]);
    }
    function lamp(x: number, y: number, z: number, scale = 1) {
      const s=scale;
      cylinder([x,y+.035*s,z], .19*s,.23*s,.08*s,0x3d3630);
      cylinder([x,y+.26*s,z], .13*s,.15*s,.39*s,0xffc276,ember);
      cylinder([x,y+.49*s,z], .13*s,.23*s,.13*s,0x514032);
      for (const a of [0,2.1,4.2]) {
        const dx=.156*s*Math.cos(a), dz=.156*s*Math.sin(a);
        line([x+dx,y+.08*s,z+dz],[x+dx,y+.46*s,z+dz],.014*s,0x43382d,plain);
      }
      place(new THREE.TorusGeometry(.09*s,.016*s,5,14), plain,0x4f4133,[x,y+.61*s,z],[1,1,1]);
    }

    // The tall, detailed reef meshes are loaded separately. Keep the cliff
    // beneath the room and the walkway solid even if an asset fails to load.
    const slate = [0x535f64,0x657072,0x454f58,0x798180,0x5e6a6c];
    // The sheer cliff continues under the floor, but never fills the window or the entry tunnel.
    for (let i=0; i<20; i++) {
      const x=-39+i*2.55;
      rock(x,-4.75,1.2,3.5,4.15,5.2,slate[i%5]);
      rock(x,3.5,11.8+Math.sin(i)*.55,4.5,7+random()*3,3.3,slate[(i+2)%5]);
      rock(x,5.3,2.4,4.0,1.85,5.8,slate[(i+1)%5]);
      if (x < -7.6) rock(x-.9,1.5,-.9,2.6,4.2,4.5,slate[i%5]);
    }
    // A tall spur hides the door until the walkway bends behind it.
    for (let i=0; i<4; i++) rock(9.3, -2+i*1.6, .5, 2.8-.2*i, 2.8, 4.8-.3*i,slate[i]);
    for (let i=0; i<9; i++) {
      const z=-13+i*2;
      rock(10.2,-4.5,z,2.4,1.92,2.6,slate[i%5]);
    }

    const planks = [0xb89570,0xc5a27b,0xa78165,0xb49274,0x9d795c];
    const timber=0x694e3e;
    // Raised, rope-lined catwalk; each board and timber is batched once.
    const pierLamps = [[15.78,-6.2],[12.22,-2],[15.78,.8],[12.22,1.9],[15.78,4.3],[15.78,8.55],[9.6,8.55],[6.35,8.55]];
    // Bake warm spill at the plank vertices. The pier needs no extra point lights.
    for (let i=0; i<45; i++) {
      const g = new THREE.BoxGeometry(1,1,1,10,1,1);
      const z = -9.8+i*.415;
      const placed = place(g,wood,planks[i%5],[14,-.1,z],[3.8,.19,.4]);
      const { position, color } = placed.attributes;
      for (let j = 0; j < position.count; j++) {
        let spill = 0;
        for (const [x,lz] of pierLamps) {
          const distance = (x-position.getX(j))**2 + (lz-position.getZ(j))**2;
          spill += 1 / (1+distance*.56)**2;
        }
        color.setXYZ(j, color.getX(j)*(1+7*spill), color.getY(j)*(1+3*spill), color.getZ(j)*(1+.7*spill));
      }
    }
    for (let i=0; i<15; i++) box([6.45+i*.395,-.1,7.21],[.38,.19,2.82],planks[i%5]);
    box([7.63,-.12,5.76],[2.75,.24,3.0],0x92705b);
    for (let i=0; i<9; i++) box([4.08+i*.37,-.095,4.91],[.36,.19,2.65],planks[i%5]);
    function rail(points: Point[]) {
      for (const [x,y,z] of points) {
        line([x,y-.34,z],[x,y+1.15,z],.075,0x6c5342);
        for (let i=0;i<3;i++) cylinder([x,y+.88+i*.042,z],.094,.094,.038,0xb09978);
      }
      for (let i=1; i<points.length; i++) {
        const a=points[i-1],b=points[i],mid: Point=[(a[0]+b[0])/2,.78,(a[2]+b[2])/2];
        line([a[0],.95,a[2]],mid,.033,0xc5ab83,plain); line(mid,[b[0],.95,b[2]],.033,0xc5ab83,plain);
      }
    }
    rail([-9.7,-6.2,-2.7,.8,4.3,8.55].map(z=>[15.78,0,z]));
    rail([[15.78,0,8.55],[12.7,0,8.55],[9.6,0,8.55],[6.35,0,8.55]]);
    rail([[12.22,0,-9.7],[12.22,0,-5.8],[12.22,0,-2.0],[12.22,0,1.9],[12.22,0,5.8]]);
    for(const [x,z] of pierLamps) lamp(x,1.15,z,.88);
    for (const z of [-8,-3,2,7.5]) {
      line([15.4,-4.7,z],[15.4,-.12,z],.15,timber); line([12,-3.4,z],[15.4,-.15,z],.11,timber);
    }

    // The room is a true hollow shell. Four pieces of rock leave the only sea-facing aperture open.
    for (let i=0;i<25;i++) box([-1.03,-.085,-3.30+i*.404],[11.15,.17,.393],planks[(i*3)%5]);
    // Low sill and a shallow reveal so the two seats also see the nearer waves.
    box([-5.93,1.6,-3.31],[1.28,3.5,.54],0x746b63,stone);
    box([2.26,1.6,-3.31],[4.68,3.5,.54],0x736961,stone);
    box([-2.68,.10,-3.31],[5.26,.20,.54],0x8c7d69,stone);
    box([-2.68,3.08,-3.31],[5.26,.58,.54],0x6c6560,stone);
    box([-6.58,1.52,1.62],[.46,3.5,10.42],0x807064,stone);
    box([-1.05,1.52,6.60],[11.35,3.5,.52],0x73665e,stone);
    box([4.51,1.52,.03],[.52,3.5,6.92],0x72695f,stone);
    box([4.51,2.98,5.1],[.54,.75,3.54],0x665c53,stone);
    box([-.65,3.43,1.58],[12.1,.55,10.7],0x776d64,stone);
    for (const z of [-2.84,.20,3.32,6.18]) {
      box([-1.02,2.97,z],[11.1,.27,.26],timber);
      for (const x of [-6.16,4.12]) {
        if (x>4 && z>3.4) continue;
        box([x,1.46,z],[.21,2.92,.25],timber);
        const dx=x<0?.57:-.57;
        line([x,2.42,z],[x+dx,2.9,z],.105,timber);
      }
    }
    this.blankets = new HideoutBlankets(scene, buildPillowFort(scene));
    for (const x of [-5.3,-.08]) box([x,1.52,-2.99],[.18,2.79,.29],timber);
    box([-2.7,.21,-2.98],[5.39,.11,.65],0x98523f);
    // The seat surface lines up with the two shared sitting poses at y=.55.
    soft([-2.7,.19,-1.11],[3.30,.34,1.59],0x855068);
    soft([-2.7,.38,-.94],[3.22,.22,1.03],0xeeb2a0);
    soft([-2.7,.154,-2.22],[3.93,.24,1.76],0xc3747e);
    soft([-5.49,.27,2.31],[1.51,.51,3.97],0xc27675);
    soft([-5.49,.58,2.31],[1.53,.21,3.92],0xe9cea8);

    const glows: { point: Point; size: number; color: number }[] = [];
    for (const [x,z] of pierLamps) glows.push({point:[x,1.38,z],size:2.05,color:0xff9745});
    function garland(a: Point, b: Point, dip: number, count: number) {
      const point = (t: number): Point => [a[0]+(b[0]-a[0])*t,
        a[1]+(b[1]-a[1])*t-4*t*(1-t)*dip, a[2]+(b[2]-a[2])*t];
      const curve = new THREE.CatmullRomCurve3(Array.from({length:9},(_,i)=>new THREE.Vector3(...point(i/8))));
      place(new THREE.TubeGeometry(curve,36,.008,4),plain,0x543028,[0,0,0],[1,1,1]);
      for (let i=0; i<count; i++) {
        const [x,y,z]=point((i+.43)/count);
        const length=.033+random()*.06;
        const color=[0xffb966,0xffe7a1,0xff9483,0xffce69,0xffdc9b,0xf6b5de,0xffc075,0xacc9ff][i%8];
        cylinder([x,y-length/2,z],.011,.016,length,0x614032,plain,6);
        const at: Point=[x,y-length-.018,z];
        place(new THREE.SphereGeometry(.024,8,6),ember,0xfff3d8,at,[1,1.34,1]);
        glows.push({point:at,size:.36,color});
      }
    }
    garland([-5.35,2.46,-1.95],[-2.47,2.46,-1.96],.36,10);
    garland([-2.47,2.46,-1.96],[.45,2.50,-2.06],.41,11);
    garland([-5.48,2.35,-1.88],[-5.32,2.4,2.35],.44,13);
    garland([-5.32,2.4,2.35],[-5.38,2.32,5.53],.31,9);
    garland([-5.38,2.32,5.53],[-.78,2.40,5.44],.53,15);
    garland([-.78,2.40,5.44],[3.65,2.36,5.78],.46,14);
    garland([3.56,2.32,3.22],[3.50,2.43,-2.31],.48,17);
    garland([-5.52,2.47,.45],[3.64,2.54,.59],.23,24);
    garland([4.23,2.46,3.63],[4.23,2.46,6.14],.19,9);

    for (const [x,y,z] of [[-4.49,2.06,-2.05],[-.91,2,-2.05],[-5.09,2.35,3.88]]) {
      line([x,y-.018,z],[x,2.96,z],.014,0x5b322d,plain);
      glows.push({point:[x,y-.345,z],size:1.12,color:0xff8d38});
    }
    glows.push({point:[15.6,7.92,-61],size:8.3,color:0xffbd6e});
    scene.add(lightHalos(glows));
    // The iron stove sits on a stone pad, clear of the blankets.
    box([1.3,.10,-2.23],[1.66,.2,1.21],0x827364,stone);
    cylinder([1.38,2.32,-2.42],.104,.115,1.55,0x414647);
    for(let i=0;i<7;i++) line([2.25+(i%3)*.23,.15+Math.floor(i/3)*.19,-2.87],[2.34+(i%3)*.23,.15+Math.floor(i/3)*.19,-2.11],.116,planks[i%5]);
    const entryLight=new THREE.PointLight(0xffae71,8.4,7,2);
    entryLight.position.set(3.1,1.88,4.86); scene.add(entryLight);
    box([4.10,1.42,5.97],[.69,.09,.59],timber);
    const bedLight=new THREE.PointLight(0xff9569,7.8,8,2);
    bedLight.position.set(-4.06,1.75,3.56); scene.add(bedLight);
    for (const x of [-4.33,-1.07]) {
      const glow = new THREE.PointLight(0xff9d69,3.25,5,2);
      glow.position.set(x,1.61,-1.66);
      scene.add(glow);
    }
    // Timber portal at the turn back to the shore.
    for(const x of [4.75,6.02]) {
      for(const z of [3.57,6.25]) box([x,1.32,z],[.24,2.64,.23],timber);
      box([x,2.66,4.91],[.28,.22,2.93],timber);
    }
    box([5.3,2.92,4.9],[2.3,.3,3.18],0x786c5b);
    for (const [mat, parts] of batches) {
      const merged=mergeGeometries(parts);
      scene.add(new THREE.Mesh(merged,mat));
      for (const part of parts) part.dispose();
    }
  }
  applyDaylight(d: Daylight) {
    this.water.applyDaylight(d);
    this.skyLight.intensity = 1.22 - .74*d.stars;
    this.sun.intensity = 1.65 - .79*d.stars;
    this.sun.color.setRGB(...d.sunColor, THREE.SRGBColorSpace).lerp(new THREE.Color(0x7fbfff),d.stars);
    this.sun.position.set(...d.sun).lerp(new THREE.Vector3(.08,.42,-1),d.stars).multiplyScalar(60);
  }
  update(time: number, seated: readonly PavilionSeat[] = [], inside: PavilionSeat | null = null) {
    this.water.material.uniforms.time.value = time;
    this.campfire.update(time);
    this.blankets.update(time, seated, inside);
    this.hearth.intensity = 9 + Math.sin(time*3.1) * .55 + Math.sin(time*7.3) * .29;
  }
}
