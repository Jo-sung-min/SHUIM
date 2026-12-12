/** Directional cloud, sunset, star and moon colors for the beach sky. */
export const SKY_UNIFORMS = `
uniform sampler2D uPhoto;
uniform vec3 uPhotoTint;
uniform float uStars;
uniform float uStarMotion;
uniform float uTime;
uniform float uLantern;
uniform float uDeepNight;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uMoon;
uniform vec3 uSun;
uniform vec3 uSunColor;
uniform vec3 uCloudColor;
uniform float uCloudAmount;
uniform float uFarSkyShare;
`;

export const SKY_FUNCTIONS = `
float beachSkyHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float beachSkyNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(beachSkyHash(i), beachSkyHash(i + vec2(1.0, 0.0)), f.x),
    mix(beachSkyHash(i + vec2(0.0, 1.0)), beachSkyHash(i + vec2(1.0)), f.x), f.y);
}
float skyNoise3D(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n = dot(i, vec3(1.0, 57.0, 113.0));
  vec4 low = fract(sin(n + vec4(0.0, 1.0, 57.0, 58.0)) * 43758.5453);
  vec4 high = fract(sin(n + vec4(113.0, 114.0, 170.0, 171.0)) * 43758.5453);
  return mix(mix(mix(low.x, low.y, f.x), mix(low.z, low.w, f.x), f.y),
    mix(mix(high.x, high.y, f.x), mix(high.z, high.w, f.x), f.y), f.z);
}

vec4 daylightSky(vec3 d, float clearBias) {
  float up = max(d.y, 0.0);
  float warm = clamp((uSkyHorizon.r - uSkyHorizon.b) * 1.8, 0.0, 1.0);
  vec3 sky = mix(uSkyHorizon, uSkyTop,
    smoothstep(-0.015, mix(0.8, 0.38, warm), d.y));

  // Continuous 3D cloud density: no panorama edges, stretched UVs or pole cap.
  // Bounded noise scales make soft billows with finer, feathered edges.
  vec3 p = d * vec3(4.4, 6.0, 4.4) + vec3(uTime * 0.0018, 2.8, -1.7);
  float broad = skyNoise3D(p);
  float middle = skyNoise3D(p * 2.03 + 7.2);
  float density = broad * 0.46 + middle * 0.28 + skyNoise3D(p * 4.11 - 3.8) * 0.16
    + skyNoise3D(p * 8.27 + 12.3) * 0.075 + skyNoise3D(p * 16.3 - 9.2) * 0.025;
  float cover = 0.48 + clearBias - (uCloudAmount - 0.45) * 0.20;
  float cloud = smoothstep(cover, cover + 0.12, density);
  cloud *= (1.0 - 1.8 * clearBias) * smoothstep(0.015, 0.12, up) * mix(0.96, 0.74, warm);
  if (cloud > 0.001) {
    // Two offset density samples give the sun-facing billows soft relief;
    // this is a single sky pass, without volumetric marching or another scene.
    vec3 lightDirection = normalize(uSun + vec3(0.0, 0.4, 0.0));
    float lightDensity = skyNoise3D(p + lightDirection * 0.32);
    float lightDetail = skyNoise3D(p * 2.03 + 7.2 + lightDirection * 0.45);
    float light = clamp(0.60 + (broad - lightDensity) * 2.8 + (middle - lightDetail) * 0.7, 0.18, 1.0);
    vec3 shade = mix(uSkyHorizon * vec3(0.68, 0.75, 0.84), uCloudColor * 0.68, 0.5);
    vec3 cloudColor = mix(shade, uCloudColor, light);
    // After sunset only the lower billows retain amber light; high clouds fade
    // into the blue hour so the first stars have clear, dark space around them.
    vec3 eveningShade = mix(uSkyTop * 0.70, uCloudColor * 0.48, exp(-up * 3.0) * 0.42);
    vec3 eveningLight = uCloudColor * mix(0.50, 0.95, exp(-up * 4.0));
    cloudColor = mix(cloudColor, mix(eveningShade, eveningLight, light), warm);
    float rim = (1.0 - cloud) * max(0.0, broad - lightDensity) * 0.55;
    cloudColor += uSunColor * rim;
    sky = mix(sky, cloudColor, cloud);
  }
  float sunDistance = length(d - uSun);
  float sunDisc = 1.0 - smoothstep(0.009, 0.012, sunDistance);
  float sunHalo = exp(-sunDistance * sunDistance / 0.012) * 0.07;
  sky += uSunColor * (sunDisc * 0.65 + sunHalo)
    * smoothstep(-0.025, 0.05, uSun.y) * (1.0 - cloud * 0.82);
  return vec4(sky, cloud);
}
`;

/**
 * 수평선 바로 아래(시선이 0.86° 이내로 내려간 곳)가 하늘 수평선 색으로 녹는 정도.
 * 하늘(수평선 아래 틈)·먼 바다 평면·가까운 바다가 같은 식을 써야 바다 끝이 하늘과 이어진다 (떠 보이는 띠가 없다).
 */
export const HORIZON_MELT = `
float horizonMelt(float dy) { return smoothstep(-0.015, 0.0, dy); }
`;

export const SKY_FRAGMENT = `${SKY_UNIFORMS}
varying vec3 vDir;
${SKY_FUNCTIONS}
${HORIZON_MELT}
// The beach uses a shallow curved cloud deck. The distance to that deck
// gives the banks on the horizon a much finer scale than the ones overhead.
float marineNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 x = fract((i.x + vec4(0,1,0,1)) * 0.1031);
  vec4 y = fract((i.y + vec4(0,0,1,1)) * 0.11369);
  vec4 h = (x + y + 19.19) * (x * 1.7 + y * 0.9);
  vec4 v = fract((h + x) * (h + y));
  return mix(mix(v.x, v.y, f.x), mix(v.z, v.w, f.x), f.y);
}

vec4 marineSky(vec3 d, float night) {
  float up = max(0.0, d.y);
  float warm = smoothstep(0.015, 0.31, uSkyHorizon.r - uSkyHorizon.b);
  float elev = smoothstep(0.0, 0.055, up);
  float daylight = 1.0 - night;
  float sunDistance = length(d - uSun);
  float sunUp = smoothstep(-0.025, 0.05, uSun.y);
  float facing = max(0.0, dot(d, uSun));
  float air = 1.0 - exp(-up * mix(3.15, 4.4, warm));
  vec3 zenith = mix(uSkyTop * vec3(0.78, 0.90, 0.95), vec3(0.155,0.226,0.445), warm * 0.74);
  vec3 sky = mix(uSkyHorizon, zenith, air);
  sky += vec3(0.14,0.25,0.18) * warm * exp(-up * 6.2) * elev;
  sky += uSunColor * (0.07 * exp(-sunDistance * sunDistance / 0.012) * sunUp
    + elev * exp(-sunDistance * 3.45) * (0.31 + 0.17 * warm) * daylight);
  if (up < 0.001) return vec4(sky, 0.0);

  // Fine cirrus from the existing panorama. Stay above its cliff tops and
  // feather out both the polar singularity and the join behind the mountain.
  float az = atan(d.x, -d.z) / 6.2831853;
  float strip = (1.0 - smoothstep(0.39, 0.495, abs(az))) * (1.0 - smoothstep(0.66, 0.93, up));
  vec2 cirrusUv = vec2(az + 0.5 + 0.014 * sin(uTime * 0.01), 0.669 + 0.32 * up);
  vec3 high = textureLod(uPhoto, cirrusUv, 0.0).rgb;
  float threads = smoothstep(-0.015, 0.20, high.r - high.b + 0.22 + up * 0.37);
  sky = mix(sky, high, strip * elev * daylight * (1.0 - warm) * 0.29);
  sky += mix(vec3(0.13,0.12,0.10), vec3(0.20,0.098,0.068), warm) * threads * strip * elev * (0.14 + 0.86 * daylight);

  vec2 p = d.xz * (2.25 / (0.13 + up)) + vec2(12.4, 5.7) + vec2(0.005, -0.0028) * uTime;
  mat2 twist = mat2(1.62, 1.28, -1.28, 1.62);
  float broad = marineNoise(p);
  vec2 q = twist * p + broad * 0.73;
  float billow = marineNoise(q);
  vec2 r = twist * q + 2.3;
  float detail = marineNoise(r);
  vec2 fine = twist * r + billow * 0.5;
  float fringe = marineNoise(fine) * 0.67 + marineNoise(twist * fine) * 0.33;
  float density = dot(vec4(broad, billow, detail, fringe), vec4(0.49, 0.25, 0.15, 0.11));
  float cover = 0.485 + 0.065 * smoothstep(0.12, 0.62, up) - (uCloudAmount - 0.45) * 0.24;
  float bank = smoothstep(cover - 0.036, cover + 0.095, density);
  float opacity = bank * smoothstep(0.004, 0.07, up) * (0.96 - night * 0.62);
  if (opacity > 0.001) {
    vec2 light = mix(uSun.xz, uMoon.xz, night) - d.xz * 0.65;
    float relief = (broad - marineNoise(p + light * 0.29)) * 1.45
                 + (billow - marineNoise(q + twist * light * 0.22)) * 0.75;
    float lit = smoothstep(-0.36, 0.43, relief + 0.13 + detail * 0.36 - bank * 0.25);
    vec3 shade = mix(vec3(0.47,0.61,0.76), vec3(0.32,0.25,0.46), warm);
    vec3 bright = mix(uCloudColor, vec3(1.0,0.74,0.52), warm * 0.78);
    vec3 cloud = mix(shade, bright, lit) * (0.92 + 0.15 * fringe);
    cloud = mix(cloud, vec3(0.114,0.164,0.245) * (0.46 + lit * 0.6), night);
    cloud += uSunColor * (1.0 - bank) * (0.13 + 0.32 * facing * facing) * daylight;
    sky = mix(sky, cloud, opacity * (0.60 + 0.4 * smoothstep(0.015,0.23,up)));
  }
  float sun = 1.0 - smoothstep(0.007, 0.010, sunDistance);
  sky += uSunColor * (0.82 * sun + 0.27 * exp(-sunDistance * 29.0)) * sunUp * (1.0 - opacity * 0.94) * elev;
  return vec4(sky, opacity);
}
vec3 beachSky(vec3 direction) {
  vec3 d = normalize(direction);
  float up = max(d.y, 0.0);
  float night = smoothstep(0.55, 1.0, uStars);
  vec4 sky = marineSky(d, night);
  vec3 col = sky.rgb;

  // Let the distant water meet the sky palette right at the horizon, including at sunset.
  if (d.y < 0.0) {
    float azimuth = atan(d.x, -d.z);
    vec2 uv = vec2(azimuth / 6.2831853 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.1415927 + 0.5);
    vec2 coastUv = vec2(0.5 + sin(azimuth) * 0.12, max(0.54, uv.y));
    float seaFacing = smoothstep(0.12, 0.8, -d.z);
    // 바다 쪽은 먼 바다 평면이 수렴하는 색과 같게 (사진의 수평선 바로 아래 파랑, 가까운 바다가 있으면 수평선 하늘을 섞은 색):
    // 평면 끝과 수평선 사이 틈이 바다로 이어진다
    vec3 farSea = mix(textureLod(uPhoto, vec2(0.5, 0.475), 0.0).rgb * uPhotoTint, col, uFarSkyShare);
    vec3 coast = mix(textureLod(uPhoto, coastUv, 0.0).rgb * uPhotoTint, farSea, seaFacing);
    col = mix(coast, col, horizonMelt(d.y));
  }

  vec2 sp = d.xz / (up + 0.63) * 112.0;
  float pixelSize = clamp(length(fwidth(sp)), 0.05, 1.0);
  if (uStars > 0.0 && d.y > 0.0) {
    vec2 cell = floor(sp);
    float seed = beachSkyHash(cell);
    vec2 off = fract(sp) - 0.5 - (vec2(beachSkyHash(cell + 7.3), beachSkyHash(cell + 3.1)) - 0.5) * 0.6;
    float radius = 0.075 + 0.095 * smoothstep(0.993, 1.0, seed);
    float width = radius + pixelSize * 0.45 + uStarMotion * 0.09;
    float star = step(0.974, seed) * (1.0 - smoothstep(0.0, width, length(off))) * radius / width;
    float twinkle = 0.88 + 0.12 * sin(uTime * 0.42 + seed * 60.0);
    col += star * twinkle * uStars * smoothstep(0.015, 0.17, d.y) * (0.68 + 0.53 * beachSkyHash(cell + 1.7)) * (1.0 - sky.a * 1.7);

    // A restrained tilted Milky Way: visible in the sky and water, never a global light.
    float bandDistance = abs(dot(d, normalize(vec3(0.82, -0.48, 0.3))));
    float band = exp(-pow(bandDistance / 0.15, 2.0));
    vec3 dustPoint = d * 6.0;
    float dust = skyNoise3D(dustPoint) * 0.62 + skyNoise3D(dustPoint * 2.03 + 7.2) * 0.38;
    float darkLane = smoothstep(0.48, 0.7, skyNoise3D(dustPoint * 1.8 + 12.0));
    vec3 galaxy = mix(vec3(0.08, 0.11, 0.19), vec3(0.22, 0.16, 0.23), dust);
    col += galaxy * band * (0.22 + dust * 0.65) * (1.0 - darkLane * 0.65)
      * uStars * smoothstep(0.02, 0.18, up) * 0.42;
  }
  float moonDistance = length(d - uMoon);
  float moonDisc = 1.0 - smoothstep(0.011, 0.014, moonDistance);
  float moonHalo = 0.12 * exp(-moonDistance * 9.0) + 0.19 * exp(-moonDistance * 43.0);
  if (moonDisc > 0.0) {
    vec2 surface = (d.xy - uMoon.xy) * 77.0;
    moonDisc *= 0.98 - 0.19 * smoothstep(0.35, 0.74, marineNoise(surface * 3.0) * 0.72 + marineNoise(surface * 7.7) * 0.28);
  }
  col += vec3(0.90, 0.94, 1.0) * (moonDisc + moonHalo) * uStars * smoothstep(0.0, 0.12, d.y) * (1.0 - sky.a * 0.88);
  if (uLantern > 0.0) {
    float low = 1.0 - smoothstep(-0.05, 0.5, d.y);
    float haze = skyNoise3D(d * vec3(2.5, 4.0, 2.5) + vec3(0.0, uTime * 0.015, 0.0));
    col += vec3(1.0, 0.52, 0.18) * uLantern * (0.035 + 0.1 * low)
      * (0.7 + 0.6 * haze) * mix(1.0, 0.08, uDeepNight);
  }
  return col;
}
void main() { gl_FragColor = vec4(beachSky(vDir), 1.0); }
`;
