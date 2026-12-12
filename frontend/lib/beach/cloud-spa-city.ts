import * as THREE from "three";

// The orthographic light map is horizontal in world space. Neither camera tilt
// nor the five different terrace heights can reveal the side of a building.
export const CLOUD_SPA_CITY = { size: 3900, y: -920, z: 16 } as const;

const CITY_VERTEX = `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const CITY_FRAGMENT = `
uniform sampler2D uLights;
uniform sampler2D uVapour;
uniform float uNight;
uniform float uTime;
varying vec2 vUv;
varying vec3 vWorld;

float citySeed(vec2 grid) {
  vec3 p = fract(grid.xyx * vec3(.1031, .1030, .0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

// Keep twinkles attached to the illuminated streets. An entire district never
// changes exposure at once, and sub-pixel lights fade into the mipmapped glow.
float scintillation(vec2 uv, float light) {
  vec2 cell = uv * 535.0;
  float seed = citySeed(floor(cell));
  float pulse = sin(uTime * (.85 + 1.65 * seed) + seed * 85.0);
  float glint = pow(.5 + .5 * pulse, 6.0);
  float resolved = 1.0 - smoothstep(.35, 1.1, length(fwidth(cell)));
  float lamps = smoothstep(.055, .34, light) * smoothstep(.28, .89, seed);
  return lamps * resolved * (.19 * pulse + 1.4 * glint);
}

void main() {
  vec3 ray = vWorld - cameraPosition;
  float elevation = -normalize(ray).y;
  float radius = length(vUv - .5);
  float visibility = 1.0 - smoothstep(.305, .495, radius);

  vec3 grid = texture2D(uLights, vUv).rgb;
  vec3 bloom = texture2D(uLights, vUv, 2.65).rgb;
  float light = dot(grid, vec3(.37, .53, .10));
  float sparkle = scintillation(vUv, light);
  vec3 lit = grid * vec3(.76, .75, .85) * (1.0 + sparkle);
  lit += bloom * vec3(.19, .16, .16) + vec3(.42, .33, .20) * max(0.0, sparkle);
  vec3 night = vec3(.003, .007, .020) + lit;
  vec3 day = vec3(.046, .082, .125) + vec3(.15, .18, .21) * sqrt(light) + lit * .24;
  vec3 city = mix(day, night, uNight);

  // Intersect the view ray with two independent layers well above the city.
  // They slide past one another when walking, while the streets stay anchored.
  vec2 high = cameraPosition.xz + ray.xz * ((-106.0 - cameraPosition.y) / ray.y);
  vec2 low = cameraPosition.xz + ray.xz * ((-256.0 - cameraPosition.y) / ray.y);
  vec2 wind = vec2(.64, .22) * uTime;
  float bank = texture2D(uVapour, (low - wind) * .00118 + .37).g;
  float wisp = texture2D(uVapour, (high - wind * 1.6) * .0032).g;
  float haze = 1.0 - smoothstep(.40, .82, elevation);
  float cover = smoothstep(.76, .96, bank * .66 + wisp * .34 + haze * .09);
  vec3 air = mix(vec3(.39, .53, .68), vec3(.017, .032, .088), uNight);
  vec3 vapour = mix(vec3(.88, .94, 1.0), vec3(.085, .135, .26), uNight);
  city = mix(city, air, .08 + .61 * haze);
  city = mix(city, vapour * (.42 + .58 * wisp) + bloom * .20, cover * (.52 + .40 * haze));
  gl_FragColor = vec4(city, visibility);
  #include <colorspace_fragment>
}`;

export function buildCloudSpaCity(parent: THREE.Object3D, lights: THREE.Texture, vapour: THREE.Texture) {
  const root = new THREE.Group();
  root.name = "cloud-spa-city";
  parent.add(root);
  const uniforms = {
    uLights: { value: lights }, uVapour: { value: vapour },
    uNight: { value: 1 }, uTime: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: CITY_VERTEX, fragmentShader: CITY_FRAGMENT,
    transparent: true, depthWrite: false, fog: false, toneMapped: false,
  });
  const plane = new THREE.PlaneGeometry(CLOUD_SPA_CITY.size, CLOUD_SPA_CITY.size);
  plane.rotateX(-Math.PI / 2);
  const city = new THREE.Mesh(plane, material);
  city.name = "cloud-spa-city-lights";
  city.position.set(0, CLOUD_SPA_CITY.y, CLOUD_SPA_CITY.z);
  city.renderOrder = -2;
  root.add(city);

  let disposed = false;
  return { root, city,
    update(time: number, night: number) {
      if (disposed) return;
      if (Number.isFinite(time)) uniforms.uTime.value = time;
      if (Number.isFinite(night)) uniforms.uNight.value = THREE.MathUtils.clamp(night, 0, 1);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      root.clear();
      plane.dispose();
      material.dispose();
    },
  };
}
