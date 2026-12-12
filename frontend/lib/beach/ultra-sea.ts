/**
 * One transparent draw over the real sand bed. Travelling waves supply displacement
 * and analytic normals, without an FFT, reflection/refraction target or GPU readback.
 * The adapter keeps its old name to leave the shoreline and far sea integration local.
 */
import * as THREE from "three";
import { HORIZON_MELT } from "./sky-shader";

export const SEA_Y = -0.22;
export const ULTRA_RADIUS = 260;
/** Distant colour blending, not a reflected scene. */
export const FAR_SKY_SHARE = 0.45;
export type UltraTier = "high" | "mobile";

/** Matches sandHeight() in shore-terrain.ts without baking a height map. */
const COAST_GLSL = /* glsl */ `
uniform float uSeaY;
uniform float uTime;
float coastBed(float z) {
  if (z >= -1.2) return 0.0;
  float d = -1.2 - z;
  if (d <= 2.0) return -0.14 * d;
  return -(0.28 + 2.8 * (1.0 - exp(-(d - 2.0) / 45.0)));
}
// Advance toward +Z. As the bed rises, flatten the phase gradient so the
// broken wave runs up the sand as one sheet instead of leaving dry gaps.
vec4 shoreSwell(float x, float z, float t) {
  float shoal = clamp((-z - 4.0) / 3.0, 0.0, 1.0);
  float travel = min(z + 7.0, 0.0) - 1.5 * shoal * shoal;
  float bend = 0.34 * x + 0.33 * t;
  float drift = 0.77 * x - 0.46 * t;
  float phase = 0.67 * travel - 0.91 * t + 0.11 * x + 0.44 * sin(bend) + 0.15 * sin(drift);
  float a = cos(phase);
  float b = sin(phase);
  float sets = 0.5 + 0.5 * sin(0.23 * t - 0.16 * x);
  float swell = (0.135 + 0.022 * sets + 0.056 * shoal) * smoothstep(-44.0, -14.0, z);
  // The second harmonic gives each crest a steep face and a longer trailing slope.
  float height = swell * (a + 0.12 * (a * a - b * b - 2.0 * a * b));
  float slope = swell * (-b - 0.24 * (2.0 * a * b + a * a - b * b));
  float dx = slope * (0.11 + 0.1496 * cos(bend) + 0.1155 * cos(drift));
  float dz = slope * 0.67 * shoal;
  return vec4(height, dx, dz, a + 0.12 * b);
}
float coastChop(float z) {
  return mix(1.0, 0.29, smoothstep(-8.0, -4.0, z));
}
// x = height; yz = spatial derivatives, shared by the surface and wet sand.
vec3 coastWave(vec2 p) {
  vec4 phase = vec4(dot(p, vec2(0.10, 0.995)) * 0.36,
    dot(p, vec2(-0.30, 0.954)) * 0.78,
    dot(p, vec2(0.75, 0.661)) * 1.70,
    dot(p, vec2(-0.50, 0.866)) * 3.20) - uTime * vec4(0.70, 0.95, 1.25, 1.70);
  vec4 slope = cos(phase) * vec4(0.038, 0.018, 0.009, 0.004) * vec4(0.36, 0.78, 1.70, 3.20);
  return vec3(dot(sin(phase), vec4(0.038, 0.018, 0.009, 0.004)),
    dot(slope, vec4(0.10, -0.30, 0.75, -0.50)),
    dot(slope, vec4(0.995, 0.954, 0.661, 0.866)));
}
`;

const WATER_VERTEX = /* glsl */ `
${COAST_GLSL}
varying vec3 vWorld;
varying vec3 vSurf;
void main() {
  vec3 w = position;
  vec4 swell = shoreSwell(w.x, w.z, uTime);
  vSurf = swell.yzw;
  float wave = swell.x + coastWave(w.xz).x * coastChop(w.z);
  // Meet the existing far plane at its original height, without a ring at the edge.
  w.y = mix(uSeaY + wave, 0.012, smoothstep(100.0, 260.0, length(w.xz)));
  vWorld = w;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

const WATER_FRAGMENT = /* glsl */ `
${COAST_GLSL}
${HORIZON_MELT}
uniform sampler2D uPhoto;
uniform sampler2D uGrain;
uniform vec3 uPhotoTint;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyTop;
uniform vec3 uSun;
uniform vec3 uSunColor;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform float uLantern;
uniform float uDeepNight;
varying vec3 vWorld;
varying vec3 vSurf;
void main() {
  vec2 p = vWorld.xz;
  if (length(p) > 260.0 || (abs(p.x) > 25.0 && p.y > -16.0)) discard;
  float bed = coastBed(p.y);
  float depth = vWorld.y - bed;
  if (depth <= 0.0) discard;
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = normalize(toCam);
  vec3 wave = coastWave(p);
  float ripple = mix(1.0, 0.18, smoothstep(12.0, 100.0, dist));
  // Mipped, drifting scales break up the parallel wave fronts. Sampling in
  // metres keeps the foam attached to the water as the camera turns.
  vec2 drift = p - vec2(-0.045, 0.34) * uTime;
  vec2 roll = texture2D(uGrain, drift * vec2(0.022, 0.043)).rg - 0.5;
  vec2 churn = texture2D(uGrain, (drift + 0.29 * roll + vec2(0.08, 0.16) * uTime) * vec2(0.093, 0.16)).rg - 0.5;
  vec2 capillary = texture2D(uGrain, (drift + 0.17 * churn) * vec2(0.2, 0.49)).rg - 0.5;
  vec2 slope = ((wave.yz + roll * 0.085 + churn * 0.092 + capillary * 0.065) * coastChop(p.y) + vSurf.xy) * ripple;
  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
  float grazing = pow(1.0 - max(dot(n, V), 0.0), 4.0);
  // The actual sand and submerged feet show through the surface, without a second
  // scene draw. Deeper water gradually absorbs more light.
  vec3 lagoon = mix(vec3(0.29, 0.79, 0.74), vec3(0.045, 0.49, 0.55), smoothstep(0.03, 0.95, depth));
  vec3 col = mix(lagoon, vec3(0.065, 0.24, 0.34), smoothstep(0.7, 3.0, depth)) * uPhotoTint;
  col = mix(col, mix(vec3(0.04, 0.13, 0.18), vec3(0.012, 0.045, 0.09), smoothstep(0.0, 1.6, depth)), uDeepNight);
  float alpha = (1.0 - exp(-depth * 1.24)) * 0.89;
  alpha = mix(alpha, 0.94, grazing * smoothstep(0.0, 0.35, depth));
  // A sky-colour reflection at grazing angles gives the surface a glassy skin
  // while retaining the visible sand/feet below. No extra reflection render.
  vec3 reflected = reflect(-V, n);
  vec3 skyReflection = mix(uSkyHorizon, uSkyTop, smoothstep(0.02, 0.75, max(reflected.y, 0.0)));
  if (uDeepNight > 0.0) {
    // Reflect the low moon in the ripple normals, keeping the crests outside
    // its path dark enough to see the foam and the lanterns overhead.
    vec3 delta = reflected - uLightDir;
    float moon = exp(-dot(delta, delta) * 76.0);
    skyReflection += vec3(0.49, 0.69, 0.93) * moon * uDeepNight;
  }
  float waterFresnel = 0.02 + 0.98 * grazing;
  col = mix(col, skyReflection, waterFresnel * 0.56);
  // A translucent green face and shaded trough make the approaching ridge legible.
  float crest = smoothstep(-0.04, 0.13, -vSurf.y + 0.05 * churn.x);
  col += (vec3(0.08, 0.18, 0.145) * crest + vec3(0.03, 0.06, 0.07) * roll.x)
    * max(uPhotoTint, vec3(0.09, 0.15, 0.24)) * smoothstep(0.0, 0.25, depth);
  vec3 H = normalize(uLightDir + V);
  float slopeFootprint = max(dot(dFdx(n), dFdx(n)), dot(dFdy(n), dFdy(n)));
  float glintPower = 100.0 / (1.0 + 180.0 * slopeFootprint);
  float nh = max(dot(n, H), 0.0);
  col += uLightColor * (pow(nh, glintPower) * (glintPower / 100.0) * 0.18 + pow(nh, 18.0) * 0.025)
    * smoothstep(0.0, 0.15, uLightDir.y);
  // Breaking lips travel with the swell. The wash follows the actual water/bed
  // intersection, including the thinner tongues left as the water draws back.
  float shoreAA = min(0.045, fwidth(depth));
  if (p.y > -18.0) {
    float fold = sin(1.64 * p.x + 0.86 * p.y - 0.56 * uTime);
    float patchiness = clamp(0.5 + 0.19 * fold + roll.y + 0.43 * churn.x, 0.0, 1.0);
    float lace = smoothstep(-0.22, 0.17, churn.y + capillary.x * 0.74 + 0.47 * roll.x);
    float surfZone = smoothstep(-18.0, -9.0, p.y) * (1.0 - smoothstep(-6.5, -4.0, p.y));
    float lip = smoothstep(0.78, 0.99, vSurf.z + 0.13 * roll.x + 0.15 * churn.y) * surfZone;
    float breaker = lip * smoothstep(0.19, 0.78, patchiness + 0.3 * lace);
    float width = 0.022 + 0.092 * patchiness + 0.046 * lace;
    float wash = 1.0 - smoothstep(0.008, width + shoreAA, depth);
    float rim = 1.0 - smoothstep(0.002, 0.02 + shoreAA, depth);
    float foam = max(rim * 0.75, max(wash * (0.25 + 0.68 * lace), breaker * (0.27 + 0.62 * lace)));
    vec3 pearl = max(vec3(0.99, 1.0, 0.98) * uPhotoTint, vec3(0.30, 0.40, 0.56));
    col = mix(col, pearl, min(1.0, foam * 1.48));
    alpha = max(alpha, foam);
  }
  vec3 viewDir = -V;
  vec3 level = normalize(vec3(viewDir.x, 0.0, viewDir.z));
  float sunDistance = length(level - uSun);
  vec3 horizonSky = uSkyHorizon + uSunColor * exp(-sunDistance * sunDistance / 0.012) * 0.07 * smoothstep(-0.025, 0.05, uSun.y)
    + vec3(1.0, 0.52, 0.18) * uLantern * 0.135 * mix(1.0, 0.08, uDeepNight);
  // Exactly the SEA_FRAG edge colour: one static photo texel, not a reflected image.
  vec3 farSea = mix(texture2D(uPhoto, vec2(0.5, 0.475)).rgb * uPhotoTint, horizonSky, ${FAR_SKY_SHARE});
  float farMix = smoothstep(55.0, 245.0, dist);
  col = mix(col, farSea, farMix);
  alpha = mix(alpha, 1.0, farMix);
  col = mix(col, horizonSky, horizonMelt(viewDir.y));
  gl_FragColor = vec4(col, alpha);
}
`;

/** 8 KiB of deterministic noise plus mip levels. No image download or frame updates. */
function waveGrain() {
  const data = new Uint8Array(64 * 64 * 2);
  let seed = 713;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  const texture = new THREE.DataTexture(data, 64, 64, THREE.RGFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** More cells at the shore; distant cells have no noticeable displacement. */
function surfaceGeometry(mobile: boolean) {
  const positive = [0];
  for (let x = 0; x < 264;) {
    x = Math.min(264, x + (x < 36 ? (mobile ? 1.2 : 0.8) : x < 90 ? 4 : 12));
    positive.push(x);
  }
  const xs = [...positive.slice(1).reverse().map(x => -x), ...positive];
  const zs = [-264, -240, -210, -180, -150, -125, -105, -90, -78, -68, -60];
  for (let z = -60; z < 2;) {
    const step = z < -18 ? 2 : z < -10 ? (mobile ? 0.6 : 0.4) : (mobile ? 0.30 : 0.25);
    z = Math.min(2, z + step);
    zs.push(z);
  }
  const positions = new Float32Array(xs.length * zs.length * 3);
  const indices = new Uint16Array((xs.length - 1) * (zs.length - 1) * 6);
  let p = 0, k = 0;
  for (const z of zs) for (const x of xs) { positions[p++] = x; positions[p++] = SEA_Y; positions[p++] = z; }
  for (let r = 0; r < zs.length - 1; r++) for (let c = 0; c < xs.length - 1; c++) {
    const a = r * xs.length + c, b = a + 1, d = a + xs.length;
    indices[k++] = a; indices[k++] = d; indices[k++] = b;
    indices[k++] = b; indices[k++] = d; indices[k++] = d + 1;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

export class BeachUltraSea {
  readonly surface: { mesh: THREE.Mesh; material: THREE.ShaderMaterial; uniforms: Record<string, THREE.IUniform> };
  readonly sandUniforms: Record<string, THREE.IUniform>;
  private time = 0;
  private disposed = false;

  /** No float render-target extension required, including on older phones. */
  static supported(_renderer: THREE.WebGLRenderer) { return true; }

  constructor(_renderer: THREE.WebGLRenderer, scene: THREE.Scene, opts: {
    photo: THREE.Texture | null; photoTint: THREE.IUniform; tier: UltraTier;
    skyFragment: string; skyUniforms: Record<string, THREE.IUniform>;
  }) {
    const uniforms: Record<string, THREE.IUniform> = {
      uTime: { value: 0 }, uSeaY: { value: SEA_Y },
      uPhoto: { value: opts.photo }, uPhotoTint: opts.photoTint, uGrain: { value: waveGrain() },
      uLightDir: { value: new THREE.Vector3(0, 1, 0) }, uLightColor: { value: new THREE.Vector3(1, 1, 1) },
      uSkyHorizon: opts.skyUniforms.uSkyHorizon ?? { value: new THREE.Vector3(0.6, 0.75, 0.8) },
      uSkyTop: opts.skyUniforms.uSkyTop ?? { value: new THREE.Vector3(0.25, 0.48, 0.72) },
      uSun: opts.skyUniforms.uSun ?? { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: opts.skyUniforms.uSunColor ?? { value: new THREE.Vector3(1, 1, 1) },
      uLantern: opts.skyUniforms.uLantern ?? { value: 0 }, uDeepNight: opts.skyUniforms.uDeepNight ?? { value: 0 },
    };
    const material = new THREE.ShaderMaterial({
      uniforms, vertexShader: WATER_VERTEX, fragmentShader: WATER_FRAGMENT,
      transparent: true, depthWrite: false, toneMapped: false, side: THREE.FrontSide,
    });
    const mesh = new THREE.Mesh(surfaceGeometry(opts.tier === "mobile"), material);
    mesh.name = "beach-ultra-sea";
    mesh.renderOrder = 1;
    mesh.frustumCulled = false;
    scene.add(mesh);
    this.surface = { mesh, material, uniforms };
    this.sandUniforms = { uTime: uniforms.uTime, uSeaY: uniforms.uSeaY, uSunDirT: uniforms.uLightDir };
  }

  /** Objects already show through transparent water in the normal scene draw. */
  addRefracted(_object: THREE.Object3D) {}

  setDaylight(sunDir: readonly number[], sunColor: readonly number[], _tint: THREE.Vector3 | readonly number[], isSun: boolean) {
    const u = this.surface.uniforms;
    (u.uLightDir.value as THREE.Vector3).set(sunDir[0], sunDir[1], sunDir[2]).normalize();
    const strength = isSun ? 0.95 : 0.0032;
    (u.uLightColor.value as THREE.Vector3).set(sunColor[0] * strength, sunColor[1] * strength, sunColor[2] * strength);
  }

  /** Advance a uniform; the main scene draw does all the work, once. */
  prepare(dt: number, _camera: THREE.PerspectiveCamera) {
    if (this.disposed) return;
    this.time += Math.max(0, Math.min(dt, 0.1));
    this.surface.uniforms.uTime.value = this.time;
  }

  get enabled() { return this.surface.mesh.visible; }
  set enabled(value: boolean) { this.surface.mesh.visible = value; }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.surface.mesh.removeFromParent();
    this.surface.uniforms.uGrain.value.dispose();
    this.surface.mesh.geometry.dispose();
    this.surface.material.dispose();
  }
}

export const SAND_SHORE_PARS = /* glsl */ `
${COAST_GLSL}
uniform vec3 uSunDirT;
`;

/** Sample a trailing crest as well as the current one to leave a drying fringe. */
export const SAND_SHORE_ALBEDO = /* glsl */ `
  {
    float coastHeight = vCoastWorld.y - uSeaY;
    if (coastHeight < 0.22) {
      float coastFilm = 1.0;
      if (coastHeight > -0.22) {
        vec2 p = vCoastWorld.xz;
        float wet = 1.0 - smoothstep(0.03, 0.21, coastHeight);
        float line = shoreSwell(p.x, p.y, uTime).x + coastWave(p).x * coastChop(p.y);
        float trail = shoreSwell(p.x, p.y, uTime - 1.35).x;
        float wash = 1.0 - smoothstep(-0.01, 0.035, coastHeight - line);
        float gloss = 1.0 - smoothstep(-0.04, 0.04, coastHeight - trail);
        coastFilm = max(wet * 0.69, max(wash, gloss * 0.91));
      }
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.39, 0.52, 0.56), coastFilm);
    }
  }
`;

/** Restrained moving light on the shallow bed; no extra render passes. */
export const SAND_SHORE_CAUSTICS = /* glsl */ `
  {
    float coastDepth = max(uSeaY - vCoastWorld.y, 0.0);
    vec2 coastP = vCoastWorld.xz;
    float coastPattern = sin(coastP.x * 2.1 + coastP.y * 0.9 + uTime * 0.38)
      * sin(coastP.y * 2.3 - coastP.x * 0.7 - uTime * 0.31);
    float coastDetail = 1.0 - smoothstep(0.25, 1.0, max(length(dFdx(coastP)), length(dFdy(coastP))));
    float coastLight = pow(max(coastPattern, 0.0), 4.0) * 0.16 * coastDetail
      * smoothstep(0.0, 0.18, coastDepth) * exp(-coastDepth * 0.5) * smoothstep(0.02, 0.3, uSunDirT.y);
    reflectedLight.directDiffuse *= 1.0 + coastLight;
  }
`;
