import { UYUNI_SKY_UNIFORMS, UYUNI_SKY_FUNCTIONS } from "./uyuni-shader";

export const CLOUD_SPA_SKY_UNIFORMS = `${UYUNI_SKY_UNIFORMS}
uniform sampler2D uSpaHorizon;
`;

/** Direction-based stars and moon remain crisp at every camera angle; the city is real geometry below. */
export const CLOUD_SPA_SKY_FUNCTIONS = `${UYUNI_SKY_FUNCTIONS}
// Project the banks into a narrow belt, leaving the zenith, moon and city
// independent. Derivatives come from the direction, not the wrapped UV.
vec3 spaCloudBelt(vec3 d, float night) {
  float turn = atan(d.x, -d.z) * .318309886 + .234 - uTime * .00026;
  float vertical = mix(.63, .967, smoothstep(-.54, .0, d.y));
  vec2 uv = vec2(fract(turn) * .94, .477 + asin(clamp(d.y, -.99, .99)) * vertical);
  vec2 tangent = vec2(-d.z, d.x) * .29921 / max(.01, dot(d.xz, d.xz));
  vec2 dx = vec2(dot(tangent, dFdx(d.xz)), dFdx(uv.y));
  vec2 dy = vec2(dot(tangent, dFdy(d.xz)), dFdy(uv.y));
  vec3 bank = textureGrad(uSpaHorizon, uv, dx, dy).rgb;
  if (uv.x < .06) {
    vec3 overlap = textureGrad(uSpaHorizon, uv + vec2(.94, 0.0), dx, dy).rgb;
    bank = mix(overlap, bank, smoothstep(.0, .06, uv.x));
  }
  float density = dot(bank, vec3(.43, .45, .12));
  float noon = smoothstep(.02, .46, uSun.y);
  vec3 daylight = mix(bank, vec3(.18, .40, .67) + vec3(.93, .71, .42) * density, noon * .83);
  vec3 moonlight = bank * bank * vec3(.45, .55, .66) + vec3(.016, .039, .083);
  return mix(daylight, moonlight, night);
}

float spaBeltWeight(float elevation) {
  return smoothstep(-.69, -.39, elevation) * (1.0 - smoothstep(.16, .465, elevation));
}

vec3 cloudSpaSky(vec3 direction) {
  vec3 d = normalize(direction);
  float night = smoothstep(0.25, 0.95, uStars);
  float belt = spaBeltWeight(d.y);
  vec3 ocean = vec3(0.0);
  if (belt > 0.0) ocean = spaCloudBelt(d, night);
  if (d.y < 0.0) {
    float depth = smoothstep(0.0, 0.65, -d.y);
    vec3 lowDay = mix(uSkyHorizon * 0.75, vec3(0.29, 0.38, 0.50), depth);
    vec3 lowNight = mix(vec3(0.055, 0.075, 0.12), vec3(0.009, 0.017, 0.035), depth);
    return mix(mix(lowDay, lowNight, night), ocean, belt);
  }
  vec3 day = vec3(0.0);
  if (night < 1.0) day = daylightSky(d, 0.28).rgb;
  vec3 stars = uyuniNight(d);
  // Follow the sky direction across the azimuth seam. The same folds of
  // light appear in the water without a separate reflection pass.
  if (night > .0 && d.y > .05) {
    float sweep = d.x * 4.8 + d.z * 3.4;
    float fold = .39 + .090 * sin(sweep + uTime * .043) + .044 * sin(2.7 * sweep - uTime * .06);
    float h = d.y - fold;
    float silk = .52 + .25 * sin(17.0 * sweep + 3.1 * sin(sweep * 4.0 + uTime * .09)) + .18 * sin(42.0 * sweep - uTime * .17);
    float veil = smoothstep(-.034, .03, h) * exp(-abs(h) * 7.2);
    float strand = exp(-abs(h + .032) * 50.0);
    vec3 hue = mix(vec3(.12, .84, .81), vec3(.72, .37, .89), smoothstep(-.07, .22, h));
    stars += hue * (.36 * veil + .10 * strand) * (.48 + .52 * silk) * smoothstep(.08, .56, abs(d.x - .09));
  }
  float angle = length(d - normalize(uMoon));
  float aa = max(fwidth(angle), 0.00015);
  vec3 sky = mix(day, stars, night);
  sky = mix(sky, ocean, belt);
  float moonlight = night * smoothstep(.02, .22, uMoon.y);
  float disc = 1.0 - smoothstep(.048 - aa, .048 + aa, angle);
  float pits = skyNoise3D(d * 172.0 + 41.0) * .18 + skyNoise3D(d * 47.0) * .24;
  vec3 lunar = vec3(1.0, .946, .814) * (.74 + pits + .075 * smoothstep(.026, .047, angle));
  vec3 halo = vec3(.40, .31, .21) * exp(-angle * angle / .006)
            + vec3(.16, .155, .26) * exp(-angle * angle / .048);
  return mix(sky + halo * moonlight, lunar, disc * moonlight);
}
`;

export const CLOUD_SPA_SKY_FRAGMENT = `${CLOUD_SPA_SKY_UNIFORMS}
varying vec3 vDir;
${CLOUD_SPA_SKY_FUNCTIONS}
void main() { gl_FragColor = vec4(cloudSpaSky(vDir), 1.0); }
`;
