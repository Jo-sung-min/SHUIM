import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Daylight } from "./daylight";
import type { PavilionSeat } from "./bamboo-trail";
import { CLOUD_SPA_APRON, CLOUD_SPA_CHANNEL, CLOUD_SPA_CHANNELS, CLOUD_SPA_POOLS, CLOUD_SPA_RESORT, cloudSpaChannelPoint, cloudSpaFloorHeight } from "./cloud-spa-layout";
import { buildCloudSpaGround, buildCloudSpaScenery, type CloudSpaOutlinePoint } from "./cloud-spa-geometry";
import { CLOUD_SPA_LAMP_COUNT, createCloudSpaCottonMaterial, createCloudSpaCottonUniforms } from "./cloud-spa-materials";
import { buildCloudSpaCity } from "./cloud-spa-city";
import { WATER_VERT, WATER_FRAG, FLOW_VERT, FLOW_FRAG } from "./cloud-spa-water";
import { createCloudSpaDecor } from "./cloud-spa-decor";

const CLOUD_VERT = `
attribute vec4 aCloud;
attribute vec4 aForm;
uniform float uTime;
uniform vec2 uWalker;
uniform float uLantern;
varying vec2 vUv;
varying float vAlpha;
varying float vKind;
varying float vDistance;
varying float vPhase;
void main(){
  vec3 centre=aCloud.xyz;
  float steam=step(.5,aForm.w)*(1.0-step(1.5,aForm.w));
  float bank=1.0-step(.5,aForm.w);
  float lamp=step(1.5,aForm.w)*(1.0-step(2.5,aForm.w));
  float mote=step(4.5,aForm.w);
  float phase=aCloud.x*.73+aCloud.z*1.37;
  float cycle=fract(uTime*(.055+.012*sin(phase))+phase);
  centre.y+=mote*cycle*3.28;
  centre.x+=(1.0-lamp-steam)*sin(uTime*.10+phase)*.48 + mote*(cycle-.5)*1.6;
  centre.z+=mote*sin(phase+cycle*3.14)*.52;
  float size=aCloud.w;
  float distanceToEye=length(cameraPosition-centre);
  size+=mote*distanceToEye*.011;
  vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
  vec3 up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
  vUv=uv; vKind=aForm.w; vDistance=distanceToEye; vPhase=phase+uTime*.51;
  // Banks near the walker thin away so the valley below stays visible from every pool edge.
  float away=mix(1.0,smoothstep(9.0,24.0,length(centre.xz-uWalker)),bank);
  vAlpha=aForm.z*away*mix(1.0,smoothstep(0.0,.18,cycle)*(1.0-smoothstep(.54,1.0,cycle)),mote);
  vAlpha*=mix(1.0,uLantern, lamp+mote);
  vAlpha*=1.0-mote*smoothstep(30.0,58.0,distanceToEye);
  if(steam>.5){
    vAlpha*=smoothstep(3.2,8.0,distanceToEye)*(1.0-smoothstep(42.0,65.0,distanceToEye));
    // Avoid shading a screen-sized transparent quad when walking through a vent.
    if(vAlpha<.003){ gl_Position=vec4(2.0,2.0,2.0,1.0); return; }
    // Anchor the foot to the water, even when looking down into the spring.
    // Only the upper part sways. Each vent has its own rhythm.
    float breath=sin(phase+uTime*.86);
    up=vec3(0.0,1.0,0.0);
    centre.y+=.5*size*aForm.y;
    centre.xz+=uv.y*size*vec2(.13+.085*breath,.07*cos(phase+uTime*.71));
    vPhase=phase-uTime*(1.58+.32*sin(phase));
    vAlpha*=.83+.17*breath;
  }
  vec3 world=centre+right*position.x*size*aForm.x+up*position.y*size*aForm.y;
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.0);
}`;
const CLOUD_FRAG = `
uniform sampler2D uCloud;
uniform vec3 uCloudTint;
uniform float uTime;
varying vec2 vUv;
varying float vAlpha;
varying float vKind;
varying float vDistance;
varying float vPhase;
void main(){
  if((vKind>1.5 && vKind<2.5) || vKind>4.5){
    vec2 p=(vUv-.5)*2.0;
    float r2=dot(p,p);
    float glow=exp(-4.5*r2)*.40+exp(-20.0*r2)*.6;
    vec3 gold=vec3(1.0,.71,.31);
    if(vKind>4.5){
      float pulse=.5+.5*sin(vPhase*2.25);
      glow=(1.32*exp(-21.0*r2)+.25*exp(-4.0*r2))*(.55+.45*pulse);
      gold=mix(vec3(.53,.87,1.0),vec3(1.0,.72,.28),step(.0,sin(vPhase*.14)));
    }
    float alpha=vAlpha*glow*smoothstep(.65,3.0,vDistance);
    if(alpha<.003) discard;
    gl_FragColor=vec4(gold,alpha);
    #include <colorspace_fragment>
    return;
  }
  if(vKind>.5 && vKind<1.5){
    // Two curling strands broaden as they rise. Advect the texture and
    // density up the strands so successive billows leave the same source.
    float h=vUv.y, x=vUv.x-.5;
    float wave=h*(9.5+1.1*sin(vPhase*.41))+vPhase;
    float bend=sin(wave)*(.032+.09*h)+.038*sin(wave*1.74+uTime*.46);
    float width=.10+.22*h;
    vec2 q=vec2(x-bend,x+.11+bend*.65)/width;
    vec2 strands=exp(-q*q*vec2(1.65,3.4));
    float billow=.67+.33*sin(wave*1.38+3.8*x+uTime*.49);
    vec2 flow=vec2(.5+.72*(x-bend),.5+.21*sin(5.0*h+vPhase*.68+x*3.0));
    float grain=texture2D(uCloud,flow).g;
    float density=strands.x*billow+strands.y*(.75-.52*billow);
    density+=.23*exp(-17.0*x*x-25.0*h*h);
    density*=smoothstep(0.0,.095,h)*(1.0-smoothstep(.28,1.0,h));
    density*=1.0-smoothstep(.31,.5,abs(x));
    // Against a daylight cloud bank, the shaded fold next to the sunlit
    // curl gives the vapour depth even when both are nearly white.
    float day=smoothstep(.64,.98,uCloudTint.r);
    float fold=smoothstep(-.5,.65,q.x+.54*sin(wave+1.8)+grain-.48);
    vec3 noon=mix(vec3(.37,.32,.31),vec3(3.1,2.8,2.35),fold);
    float alpha=min(.86,vAlpha*density*(.34+.86*grain)*(1.+.30*day));
    if(alpha<.004) discard;
    gl_FragColor=vec4(mix(vec3(1.62,1.43,1.18),noon,day),alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  vec4 photo=texture2D(uCloud,vUv);
  float margin=smoothstep(0.0,.035,vUv.x)*smoothstep(0.0,.035,vUv.y)*smoothstep(0.0,.035,1.0-vUv.x)*smoothstep(0.0,.035,1.0-vUv.y);
  float nearFade=smoothstep(2.2,7.0,vDistance);
  float alpha=photo.a*vAlpha*margin*nearFade;
  if(alpha<.008) discard;
  vec3 tint=mix(uCloudTint,vec3(.2,.26,.38),step(2.5,vKind)*(1.0-step(3.5,vKind)));
  gl_FragColor=vec4(photo.rgb*tint,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface CloudSpaWalker { x: number; z: number; moving?: boolean }
export type CloudSpaTextures = { cloud: THREE.Texture; city: THREE.Texture; wood: THREE.Texture; cotton: THREE.Texture; surface: THREE.Texture; mural: THREE.Texture };

/** Resample the island outline at a roughly even arc spacing, with the direction pointing off the cloud. */
function outlineStations(outline: readonly CloudSpaOutlinePoint[], spacing: number) {
  const stations: { x: number; y: number; z: number; ox: number; oz: number }[] = [];
  let travelled = spacing;
  for (let i = 0; i < outline.length; i++) {
    const point = outline[i], previous = outline[(i + outline.length - 1) % outline.length];
    travelled += Math.hypot(point.x - previous.x, point.z - previous.z);
    if (travelled < spacing) continue;
    travelled = 0;
    let anchorX: number = CLOUD_SPA_APRON.x, anchorZ: number = CLOUD_SPA_APRON.z, best = Math.hypot(point.x - anchorX, point.z - anchorZ) - CLOUD_SPA_APRON.rz;
    for (const pool of CLOUD_SPA_POOLS) {
      const gap = Math.hypot(point.x - pool.x, point.z - pool.z) - pool.terraceRadius;
      if (gap < best) { best = gap; anchorX = pool.x; anchorZ = pool.z; }
    }
    const length = Math.hypot(point.x - anchorX, point.z - anchorZ) || 1;
    stations.push({ x: point.x, y: point.y, z: point.z, ox: (point.x - anchorX) / length, oz: (point.z - anchorZ) / length });
  }
  return stations;
}

/** Five travertine terraces of cotton cloud, joined by walkable rills, beneath one luminous storm-cloud resort above the real city. */
export class CloudSpaWorld {
  readonly root = new THREE.Group();
  readonly ready: Promise<void>;
  readonly city: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  readonly water: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();
  private readonly scenery: ReturnType<typeof buildCloudSpaScenery>;
  private readonly decor: ReturnType<typeof createCloudSpaDecor>;
  private readonly cityValley: ReturnType<typeof buildCloudSpaCity>;
  private readonly clouds: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly cotton = createCloudSpaCottonUniforms();
  private readonly hemi = new THREE.HemisphereLight(0xbcd1f0, 0x6b7a9b, 1.1);
  private readonly moon = new THREE.DirectionalLight(0xc9dcff, .8);
  private readonly lights: THREE.PointLight[] = [];
  private firelight?: THREE.PointLight;
  private readonly time = { value: 0 };
  private readonly lanternAmount = { value: 1 };
  private readonly walker = { value: new THREE.Vector2(0, 91) };
  private readonly ripples = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -1000, 0));
  private readonly previousStep = new THREE.Vector2(Infinity, Infinity);
  private nextRipple = 0;
  private lastStepAt = -Infinity;
  private lastLightAt = -Infinity;
  private lampAmount = 1;
  private nightAmount = 1;
  private readonly fullCloudCount: number;
  private low: boolean;
  private disposed = false;

  constructor(scene: THREE.Scene, skyUniforms: Record<string, THREE.IUniform>, textures: CloudSpaTextures, mobile = false) {
    this.low = mobile; this.root.name = "cloud-spa"; scene.add(this.root);
    this.cotton.uTime = this.time;
    this.hemi.name = "cloud-spa-moon-fill"; this.moon.name = "cloud-spa-moonlight"; this.moon.position.set(-30, 70, -30); this.moon.castShadow = false;
    this.root.add(this.hemi, this.moon);
    const floorMaterial = createCloudSpaCottonMaterial("floor", textures.surface, this.cotton);
    const ground = buildCloudSpaGround(mobile); this.geometries.add(ground.geometry); this.materials.add(floorMaterial);
    const floor = new THREE.Mesh(ground.geometry, floorMaterial); floor.name = "cloud-spa-walkable-cloud"; this.root.add(floor);
    this.scenery = buildCloudSpaScenery(this.root, textures, mobile, ground.outline, this.cotton);
    const poolPieces = CLOUD_SPA_POOLS.map(pool => {
      const geometry = new THREE.CircleGeometry(pool.radius - .11, mobile ? 64 : 104); geometry.rotateX(-Math.PI / 2); geometry.translate(pool.x, pool.waterY, pool.z);
      const values = new Float32Array(geometry.getAttribute("position").count * 4);
      for (let i = 0; i < values.length; i += 4) { values[i] = pool.x; values[i + 1] = pool.z; values[i + 2] = pool.radius; values[i + 3] = pool.deckY; }
      geometry.setAttribute("aPool", new THREE.BufferAttribute(values, 4)); return geometry;
    });
    const waterGeometry = mergeGeometries(poolPieces, false)!; poolPieces.forEach(piece => piece.dispose());
    const waterMaterial = new THREE.ShaderMaterial({ uniforms: { ...skyUniforms, uTime: this.time,
      uSpaBed: { value: textures.surface }, uSpaLamps: this.cotton.uLamps, uRipples: { value: this.ripples }, uWaterDetail: { value: mobile ? .7 : 1 } },
      vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, transparent: true, depthWrite: false, fog: false });
    this.water = new THREE.Mesh(waterGeometry, waterMaterial); this.water.name = "cloud-spa-reflecting-hot-springs"; this.water.renderOrder = 3; this.root.add(this.water);
    this.geometries.add(waterGeometry); this.materials.add(waterMaterial);
    this.buildRills(skyUniforms);
    this.decor = createCloudSpaDecor(this.scenery);
    this.ready = this.decor.ready;
    this.cityValley = buildCloudSpaCity(this.root, textures.city, textures.surface);
    this.city = this.cityValley.city;

    const placements: number[] = [], forms: number[] = [];
    const puff = (x: number, y: number, z: number, size: number, width: number, height: number, alpha: number, kind: number) => {
      placements.push(x, y, z, size); forms.push(width, height, alpha, kind);
    };
    // Soft banks skirt the whole scalloped edge, their tops kept just under the shelf so nothing blocks the view down. Essentials come first for quality thinning.
    const stations = outlineStations(ground.outline, mobile ? 7.5 : 5);
    stations.forEach((station, i) => {
      const p = .5 + .5 * Math.sin(i * 2.39), size = 10 + p * 3.5;
      puff(station.x + station.ox * (2.4 + p), station.y - .35 - size * .95 * .5 + .6, station.z + station.oz * (2.4 + p), size, 1.55, .95, .32, 0);
    });
    // Warm halos, steam and quiet flecks of light share the cloud draw.
    for (const lamp of this.scenery.lanterns) puff(lamp.x, lamp.y, lamp.z, 5.4, 1, 1, .34, 2);
    for (const pool of CLOUD_SPA_POOLS) {
      const vent = (dx: number, dz: number, size: number, width: number, height: number, opacity: number) => {
        // A neighbouring terrace or a spillway can cover part of a lower
        // bath. Slide the vent inward until its source is under the water.
        let inset = 1;
        while (inset > .25 && cloudSpaFloorHeight(pool.x + dx * inset, pool.z + dz * inset) > pool.waterY - .18) inset *= .8;
        puff(pool.x + dx * inset, pool.waterY, pool.z + dz * inset, size, width, height, opacity, 1);
      };
      for (let i = 0; i < (mobile ? 12 : 18); i++) {
        const a = i * 2.399 + pool.x + .15, r = pool.radius * (.61 + .21 * Math.sin(i * 4.3));
        const size = 4.25 + .82 * Math.cos(i * 4.09 + pool.x);
        vent(Math.sin(a) * r, Math.cos(a) * r, size, 1.04, 1, .63);
      }
      // Smaller plumes curl above the near shelf, leaving the middle open.
      for (const side of [-1, 1]) {
        vent(side * 3.1, pool.radius - 5.3 + side, 3.25, 1.2, .87, .54);
        vent(side * 3.7, -4.1 + side, 4.8, 1.85, .44, .39);
      }
      for (let i = 0; i < (mobile ? 45 : 86); i++) {
        const a = i * 2.399 + pool.z, r = pool.radius * (.78 + .18 * Math.sin(i * 3.67));
        puff(pool.x + Math.sin(a) * r, pool.waterY + .04, pool.z + Math.cos(a) * r, .15 + .075 * Math.cos(a), 1, 1, .97, 5);
      }
    }
    // Small wisps hug the rim itself and never fade, so the cloud edge beside a walker stays soft without hiding the valley.
    stations.forEach((station, i) => {
      if (mobile && i % 2) return;
      const p = .5 + .5 * Math.sin(i * 3.1), size = 3.4 + p * 1.2;
      puff(station.x + station.ox * .9, station.y - .36 - p * .32, station.z + station.oz * .9, size, 1.85, .82, .34, 4);
    });
    const essentialCount = placements.length / 4;
    stations.forEach((station, i) => {
      if (i % 2) return;
      const p = .5 + .5 * Math.sin(i * 1.7), size = 6 + p * 2;
      puff(station.x + station.ox * 1.1, station.y - .3 - size * .85 * .5 + .6, station.z + station.oz * 1.1, size, 1.4, .85, .28, 0);
    });
    for (const channel of CLOUD_SPA_CHANNELS) for (const side of [-1, 1]) {
      const [x, z] = cloudSpaChannelPoint(channel, channel.stepsEnd + 1, side * 2);
      puff(x, channel.lower.waterY, z, 3.3, 1.38, .75, .34, 1);
    }
    for (let i = 0; i < 8; i++) puff(-20 + i * 5.7, CLOUD_SPA_RESORT.ceilingY + 5 + Math.sin(i) * 2, CLOUD_SPA_RESORT.z + 10, 10, 1.25, 1, .22, 3);
    // The storm cloud itself: a crown over the ceiling, flanks beside the walls and a bank behind, all smoke rather than solids.
    const hall = CLOUD_SPA_RESORT, fy = hall.floorY;
    for (let i = 0; i < 30; i++) {
      if (mobile && i % 2) continue;
      const a = i * 2.399, radius = Math.sqrt((i + .5) / 30), x = Math.sin(a) * 18 * radius, z = hall.z + Math.cos(a) * 13 * radius;
      const p = .5 + .5 * Math.sin(i * 4.71), sy = 2.8 + p * 2.8, crown = (1 - radius) * 5;
      puff(x, hall.ceilingY + sy + 1.2 + crown, z, (3.2 + p * 2.7) * 2.3, 1.15, (sy / (3.2 + p * 2.7)) * .9 + .35, .5, 3);
    }
    for (const side of [-1, 1]) for (let i = 0; i < 8; i++) {
      if (mobile && i % 2) continue;
      const p = .5 + .5 * Math.sin(i * 3.14 + side), sx = 1.3 + p * 1.1;
      puff(side * (19.4 + sx + 1.2), fy + 3.6 + i % 3 * 2, 89.5 + i * 3.4 + (hall.z - 101), (3.1 + p) * 2.1, .8, 1.15, .45, 3);
    }
    for (let i = 0; i < 9; i++) { if (mobile && i % 2) continue; puff(-17 + i * 4.25, fy + 5.4 + Math.sin(i) * 1.4, 117.4 + (hall.z - 101), 9.5, 1.1, 1.05, .5, 3); }
    for (const pool of CLOUD_SPA_POOLS) for (let i = 0; i < 2; i++) puff(pool.x + (i ? -3 : 3), pool.waterY, pool.z + 2, 6, 1.8, .34, .19, 1);
    const cloudGeometry = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1); cloudGeometry.index = quad.index!.clone();
    for (const name of ["position", "normal", "uv"]) cloudGeometry.setAttribute(name, quad.getAttribute(name).clone()); quad.dispose();
    cloudGeometry.setAttribute("aCloud", new THREE.InstancedBufferAttribute(new Float32Array(placements), 4));
    cloudGeometry.setAttribute("aForm", new THREE.InstancedBufferAttribute(new Float32Array(forms), 4));
    this.fullCloudCount = placements.length / 4; cloudGeometry.instanceCount = mobile ? essentialCount : this.fullCloudCount;
    cloudGeometry.userData.essentialCount = essentialCount;
    const cloudMaterial = new THREE.ShaderMaterial({ uniforms: { uTime: this.time, uLantern: this.lanternAmount, uWalker: this.walker, uCloud: { value: textures.cloud }, uCloudTint: { value: new THREE.Color(.7, .79, .96) } },
      vertexShader: CLOUD_VERT, fragmentShader: CLOUD_FRAG, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true });
    this.clouds = new THREE.Mesh(cloudGeometry, cloudMaterial); this.clouds.name = "cloud-spa-photographic-banks-and-steam"; this.clouds.frustumCulled = false; this.clouds.renderOrder = 5; this.root.add(this.clouds);
    this.geometries.add(cloudGeometry); this.materials.add(cloudMaterial);
    for (let i = 0; i < (mobile ? 4 : 6); i++) {
      const light = new THREE.PointLight(0xffc78c, 0, 13, 2); light.name = `cloud-spa-warm-light-${i}`; light.castShadow = false; this.lights.push(light); this.root.add(light);
    }
  }

  /** Thin flowing sheets on every tread and sill, and a small fall at every riser, all in one draw. */
  private buildRills(skyUniforms: Record<string, THREE.IUniform>) {
    const positions: number[] = [], uvs: number[] = [], flows: number[] = [], indices: number[] = [];
    const { halfWidth, steps, rise, run, sill } = CLOUD_SPA_CHANNEL, half = halfWidth - .08;
    const quad = (corners: [number, number, number][], kind: number, seed: number) => {
      const base = positions.length / 3;
      corners.forEach(([x, y, z], i) => { positions.push(x, y, z); uvs.push(i === 0 || i === 3 ? 0 : 1, i < 2 ? 0 : 1); flows.push(kind, seed); });
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    const at = (channel: typeof CLOUD_SPA_CHANNELS[number], along: number, across: number, y: number): [number, number, number] => {
      const [x, z] = cloudSpaChannelPoint(channel, along, across); return [x, y, z];
    };
    for (const [index, channel] of CLOUD_SPA_CHANNELS.entries()) {
      const top = channel.upper.deckY - sill;
      quad([at(channel, channel.upper.radius - .6, -half, top + .06), at(channel, channel.upper.radius - .6, half, top + .06), at(channel, channel.lipEnd, half, top + .06), at(channel, channel.lipEnd, -half, top + .06)], 0, index * .37);
      for (let k = 0; k < steps; k++) {
        const y = top - rise * (k + 1) + .04, a0 = channel.lipEnd + k * run + .006, a1 = channel.lipEnd + (k + 1) * run - .006;
        quad([at(channel, a0, -half, y), at(channel, a0, half, y), at(channel, a1, half, y), at(channel, a1, -half, y)], 0, index * .37 + k * .11);
        const edge = channel.lipEnd + k * run + .012, high = top - rise * k + .04, lowY = top - rise * (k + 1) + .04;
        quad([at(channel, edge, -half, lowY), at(channel, edge, half, lowY), at(channel, edge, half, high), at(channel, edge, -half, high)], 1, index * .37 + k * .13);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3)); geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute("aFlow", new THREE.Float32BufferAttribute(flows, 2)); geometry.setIndex(indices); geometry.name = "cloud-spa-rill-sheets";
    const material = new THREE.ShaderMaterial({ uniforms: { uTime: this.time, uLantern: skyUniforms.uLantern ?? this.lanternAmount },
      vertexShader: FLOW_VERT, fragmentShader: FLOW_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const mesh = new THREE.Mesh(geometry, material); mesh.name = "cloud-spa-flowing-rills"; mesh.renderOrder = 3; this.root.add(mesh);
    this.geometries.add(geometry); this.materials.add(material);
  }

  applyDaylight(d: Daylight) {
    if (this.disposed) return;
    const night = THREE.MathUtils.clamp(d.stars, 0, 1); this.lampAmount = Math.max(.45, THREE.MathUtils.clamp(d.lanterns, 0, 1)); this.lanternAmount.value = this.lampAmount;
    this.hemi.color.setHex(0xdde8ff).lerp(new THREE.Color(0xa7bfeb), night); this.hemi.groundColor.setHex(0x8d9bad);
    this.hemi.intensity = 1.25 - night * .12;
    const direction = d.sun[1] > .02 ? d.sun : d.moon;
    this.moon.position.set(direction[0] * 80, Math.max(30, direction[1] * 80), direction[2] * 80);
    this.moon.color.setHex(0xfff0d8).lerp(new THREE.Color(0xc3d9ff), night); this.moon.intensity = 1.0 - night * .2;
    this.cotton.uSky.value.copy(this.hemi.color).multiplyScalar(this.hemi.intensity);
    this.cotton.uGround.value.setHex(0x8d9bad).multiplyScalar(.9 - night * .25);
    this.cotton.uLightDir.value.set(direction[0], Math.max(.3, direction[1]), direction[2]).normalize();
    this.cotton.uLightColor.value.copy(this.moon.color).multiplyScalar(this.moon.intensity);
    this.cotton.uNight.value = night;
    (this.clouds.material.uniforms.uCloudTint.value as THREE.Color).setRGB(1, .98, .94).lerp(new THREE.Color(.57, .69, .89), night);
    this.nightAmount = night; this.cityValley.update(this.time.value, night); this.scenery.applyNight(this.lampAmount);
    this.decor.applyNight(night); this.lastLightAt = -Infinity;
  }

  update(time: number, camera: THREE.Camera, self?: CloudSpaWalker, _seat?: PavilionSeat | null) {
    if (this.disposed || !Number.isFinite(time)) return;
    if (time < this.time.value) { this.ripples.forEach(ripple => ripple.w = 0); this.lastStepAt = this.lastLightAt = -Infinity; }
    this.time.value = time;
    this.cityValley.update(time, this.nightAmount);
    const at = self ?? camera.position;
    this.walker.value.set(at.x, at.z);
    if (time - this.lastLightAt > .35) {
      this.lastLightAt = time;
      const candidates = [...this.scenery.lanterns].sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z));
      // Reuse the farthest active lamp for the hearth as we approach the hall.
      // No extra lighting pass or change in the number of lights on mobile.
      const limit = this.low ? 4 : this.lights.length;
      this.firelight = at.z > CLOUD_SPA_RESORT.frontZ - 9 ? this.lights[limit - 1] : undefined;
      this.lights.forEach((light, index) => {
        const fire = light === this.firelight;
        const point = fire ? this.scenery.hearthLight : candidates[index];
        light.visible = Boolean(point) && index < limit;
        if (!light.visible) return;
        light.position.copy(point);
        light.color.setHex(fire ? 0xff872e : 0xffc78c);
        light.intensity = 10 * this.lampAmount;
      });
      const lamps = this.cotton.uLamps.value;
      for (let index = 0; index < CLOUD_SPA_LAMP_COUNT; index++) {
        const point = candidates[index];
        if (point && (!this.low || index < 4)) lamps[index].set(point.x, point.y, point.z, 1.1 * this.lampAmount); else lamps[index].set(0, -1000, 0, 0);
      }
    }
    if (this.firelight) {
      const flicker = 1 + .085 * Math.sin(time * 4.8) + .062 * Math.sin(time * 8.25 + Math.sin(time * 2));
      this.firelight.intensity = (8 + 12 * this.lampAmount) * flicker;
    }
    if (!self?.moving || !CLOUD_SPA_POOLS.some(pool => Math.hypot(self.x - pool.x, self.z - pool.z) < pool.radius - .6 && cloudSpaFloorHeight(self.x, self.z) < pool.waterY)) { this.previousStep.set(Infinity, Infinity); return; }
    if (time - this.lastStepAt > .28 && Math.hypot(self.x - this.previousStep.x, self.z - this.previousStep.y) > .48) {
      this.ripples[this.nextRipple].set(self.x, self.z, time, 1); this.nextRipple = (this.nextRipple + 1) % (this.low ? 4 : 8);
      this.previousStep.set(self.x, self.z); this.lastStepAt = time;
    }
  }
  setQuality(low: boolean) {
    if (this.disposed) return; this.low = low;
    this.clouds.geometry.instanceCount = low ? this.clouds.geometry.userData.essentialCount : this.fullCloudCount;
    this.water.material.uniforms.uWaterDetail.value = low ? .7 : 1; this.lastLightAt = -Infinity;
    if (low) this.ripples.slice(4).forEach(ripple => ripple.w = 0);
  }
  setFireState(_logCount: number, _color: string) {}
  setFireFlare(_amount: number) {}
  setFireTint(_color: THREE.Color) {}
  dispose() {
    if (this.disposed) return; this.disposed = true;
    this.decor.dispose(); this.scenery.dispose(); this.cityValley.dispose(); this.root.removeFromParent(); this.root.clear();
    this.geometries.forEach(geometry => geometry.dispose()); this.materials.forEach(material => material.dispose());
  }
}
