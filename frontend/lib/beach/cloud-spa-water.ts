import { CLOUD_SPA_RESORT, CLOUD_SPA_TERRACE } from "./cloud-spa-layout";
import { CLOUD_SPA_LAMP_COUNT } from "./cloud-spa-materials";
import { CLOUD_SPA_SKY_FUNCTIONS, CLOUD_SPA_SKY_UNIFORMS } from "./cloud-spa-sky";

export const WATER_VERT = `
attribute vec4 aPool;
varying vec3 vWorld;
varying vec4 vPool;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vPool = aPool;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

export const WATER_FRAG = `${CLOUD_SPA_SKY_UNIFORMS}
uniform sampler2D uSpaBed;
uniform vec4 uSpaLamps[${CLOUD_SPA_LAMP_COUNT}];
uniform vec4 uRipples[8];
uniform float uWaterDetail;
varying vec3 vWorld;
varying vec4 vPool;
${CLOUD_SPA_SKY_FUNCTIONS}

float spaDepth(vec2 point) {
  // The submerged mesh uses this same smooth terrace profile.
  float inward = vPool.z - length(point - vPool.xy);
  float bank = smoothstep(0.0, ${CLOUD_SPA_TERRACE.basinSlope.toFixed(3)},
    ${CLOUD_SPA_TERRACE.basinInset.toFixed(3)} - inward);
  float floorY = vPool.w - ${CLOUD_SPA_TERRACE.depth.toFixed(3)} * (1.0 - bank);
  return max(0.0, vWorld.y - floorY);
}

float spaCaustics(vec2 point, float footprint) {
  // Narrow arcs of focused light drift over the refracted floor. Fade before
  // their spacing becomes subpixel, particularly when looking across a bath.
  vec2 q = point * 3.6;
  q += 1.25 * sin(q.yx * .53 + vec2(uTime * .29, -uTime * .23));
  float a = sin(dot(q, vec2(.96, .41)) + uTime * .37);
  float b = sin(dot(q, vec2(-.34, .81)) + .68 * a - uTime * .32);
  float c = sin(dot(q, vec2(.57, -.73)) + .83 * b + uTime * .27);
  float focus = min(abs(a - b), min(abs(b - c), abs(c - a)));
  float arc = 1.0 - smoothstep(.0, .14 + min(.18, footprint * 2.0), focus);
  return arc * (.55 + .45 * a * b) * (1.0 - smoothstep(.035, .16, footprint));
}

float spaGlint(vec3 reflected, vec3 source, float gloss) {
  vec3 direction = source * inversesqrt(max(.000001, dot(source, source)));
  return pow(clamp(dot(reflected, direction), 0.0, 1.0), gloss) * smoothstep(-.02, .08, direction.y);
}

void main() {
  vec2 p = vWorld.xz;
  float footprint = max(length(dFdx(p)), length(dFdy(p)));
  float fine = 1.0 - smoothstep(.055, .26, footprint);
  float night = smoothstep(.23, .95, uStars);
  vec2 delta = cameraPosition.xz - p;
  vec3 viewDir = normalize(vec3(delta.x, max(cameraPosition.y - vWorld.y, .001), delta.y));

  vec2 drift = vec2(dot(p, vec2(.58, .32)) - uTime * .56, dot(p, vec2(-.47, .92)) + uTime * .63);
  vec2 slope = vec2(.034, .019) * cos(drift.x + .74 * sin(drift.y * .43))
             + vec2(-.018, .038) * cos(drift.y + .53 * sin(drift.x * .58));
  float breeze = .58 + .42 * sin(drift.x * .46 + sin(drift.y * .72));
  float tinyWave = dot(p, vec2(3.9, -4.6)) + uTime * 1.48 + 1.14 * sin(drift.x + drift.y * .7);
  slope += vec2(.023, -.027) * cos(tinyWave) * breeze * fine;
  if (uWaterDetail > .85) {
    slope += vec2(.015, .009) * sin(dot(p, vec2(9.3, 5.6)) - uTime * 1.97 + 1.3 * sin(drift.y)) * breeze * fine;
  }
  float wake = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 ripple = uRipples[i];
    float age = uTime - ripple.z;
    if (ripple.w <= 0.0 || age < 0.0 || age > 4.8) continue;
    vec2 offset = p - ripple.xy;
    float dist = length(offset), phase = dist - age * 1.48;
    float width = .25 + age * .085;
    float envelope = exp(-phase * phase / (width * width)) * ripple.w
                   * smoothstep(0.0, .13, age) * (1.0 - smoothstep(.35, 4.8, age));
    float crest = cos(phase * 14.0);
    slope += offset / max(.035, dist) * (.115 * crest * envelope);
    wake += max(0.0, crest) * envelope;
  }

  vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
  float facing = clamp(dot(normal, viewDir), 0.0, 1.0);
  float fresnel = .0204 + .9796 * pow(1.0 - facing, 5.0);
  vec3 reflected = reflect(-viewDir, normal);
  vec3 sky;
  if (uWaterDetail > .85) {
    sky = cloudSpaSky(reflected);
  } else {
    float elevation = smoothstep(.0, .8, reflected.y);
    sky = mix(mix(uSkyHorizon, uSkyTop, elevation),
      mix(vec3(.065, .085, .14), vec3(.014, .024, .054), elevation), night);
    float belt = spaBeltWeight(reflected.y);
    if (belt > 0.0) sky = mix(sky, spaCloudBelt(reflected, night), belt);
  }
  // The sky pass writes display RGB directly; the pool blends radiance before
  // tone mapping. Decode the reflected color once to keep dusk and night dark.
  sky = pow(max(sky, vec3(0.0)), vec3(2.2));

  // Only the top bath faces the lounge. Project the reflected ray onto
  // its front wall so the transoms and lanterns ripple with the water
  // without a second scene render. Blur the details through the vapour.
  if (vPool.w > ${(CLOUD_SPA_RESORT.floorY - .1).toFixed(2)} && reflected.z > .12) {
    float reach = (${CLOUD_SPA_RESORT.frontZ.toFixed(2)} - p.y) / reflected.z;
    vec2 wall = vWorld.xy + reflected.xy * reach;
    float x = abs(wall.x - ${CLOUD_SPA_RESORT.x.toFixed(2)});
    float y = wall.y - ${CLOUD_SPA_RESORT.floorY.toFixed(2)};
    float side = ${(CLOUD_SPA_RESORT.width / 2).toFixed(2)};
    float silhouette = (1.0 - smoothstep(side - .9, side + .7, x))
      * smoothstep(-.6, 1.1, y) * (1.0 - smoothstep(9.8, 11.5, y));
    float paper = 1.0 - smoothstep(.55, 1.84, abs(y - 8.5));
    float room = (1.0 - smoothstep(1.25, 3.74, abs(y - 3.65)))
      * (.31 + .69 * smoothstep(4.4, 9.9, x));
    float light = 1.4 * exp(-.8 * (x - 5.84) * (x - 5.84) - .38 * (y - 4.9) * (y - 4.9));
    float glow = (paper + .57 * room + light) * (.48 + .52 * night);
    vec3 lounge = vec3(.074, .034, .02) + glow * vec3(.95, .39, .09);
    sky = mix(sky, lounge, silhouette * .74);
  }

  // Refract the view ray through water (IOR 1.333), then sample the same cotton
  // texture and scale as the floor. The second depth sample follows the bank.
  vec3 through = refract(-viewDir, normal, .7502);
  vec2 ray = through.xz / max(.38, -through.y);
  float depth = spaDepth(p);
  float travel = .5 * (depth + spaDepth(p + ray * depth));
  vec2 bed = p + ray * travel;
  float pathLength = travel * length(vec3(ray, 1.0));
  // The shallows stay clear. Farther into the bath the suspended minerals
  // scatter nearly all wavelengths, leaving a soft ivory tint.
  float milk = 1.0 - exp(-1.52 * pathLength);
  vec3 transmittance = exp(-vec3(1.92, 1.78, 1.73) * pathLength);
  float grain = dot(texture2D(uSpaBed, bed * .095).rgb, vec3(.299, .587, .114));
  vec3 sediment = mix(vec3(.40, .51, .47), vec3(.94, .95, .84), grain);
  sediment *= mix(vec3(1.0), vec3(.39, .42, .46), night);
  float shelfLight = 1.0 - smoothstep(.12, .73, 1.0 - length(bed - vPool.xy) / vPool.z);
  vec3 mineral = mix(vec3(.57, .72, .68), vec3(.35, .365, .35), night);
  mineral *= .74 + .23 * shelfLight + .23 * grain;
  // Warmth gathers along the mineral shelf, leaving the centre opalescent.
  mineral += vec3(.26, .115, .025) * (.28 + .72 * shelfLight);
  vec3 body = mix(mineral, sediment, transmittance);
  // Warm light diffused by the steam softens the blue mirror at low angles.
  sky = mix(sky, mineral, .10 * milk);
  float sunlight = smoothstep(.06, .60, uSun.y) * (1.0 - night);
  float caustic = spaCaustics(bed, footprint) * smoothstep(.045, .32, depth);
  body += vec3(.21, .18, .13) * caustic * (.48 + .52 * shelfLight) * (.15 + .85 * sunlight) * uWaterDetail;

  // Directional glints broaden as their projected width approaches a pixel.
  float gloss = mix(540.0, 95.0, smoothstep(.04, .48, footprint));
  vec3 highlights = mix(uSunColor * spaGlint(reflected, uSun, gloss),
    vec3(1.0, .89, .72) * spaGlint(reflected, uMoon, gloss), night);
  highlights *= (gloss / 540.0) * (.15 + .72 * fresnel);
  // Break the moon reflection into warm glints on the ripple crests.
  vec2 across = reflected.xz - uMoon.xz;
  float beam = dot(across, vec2(-uMoon.z, uMoon.x));
  float height = reflected.y - uMoon.y;
  float shift = sin(12.4 * p.x - 6.7 * p.y + uTime * 1.26);
  float fleck = .5 + .5 * sin(24.0 * p.y + 2.5 * sin(tinyWave) + 1.55 * shift + 1.62 * uTime);
  float glitter = mix(.08, smoothstep(.76, 1.0, fleck) * (.65 + .35 * shift), 1.0 - smoothstep(.05, .24, footprint));
  highlights += vec3(1.0, .85, .59) * night * smoothstep(.05, .24, uMoon.y)
    * exp(-155.0 * beam * beam - 10.0 * height * height) * (.082 + .82 * glitter) * (.3 + fresnel);
  for (int i = 0; i < ${CLOUD_SPA_LAMP_COUNT}; i++) {
    vec4 lamp = uSpaLamps[i];
    if (lamp.w <= 0.0) continue;
    vec3 toLamp = lamp.xyz - vWorld;
    float dsq = max(.02, dot(toLamp, toLamp));
    vec3 lampDir = toLamp * inversesqrt(dsq);
    vec3 halfway = normalize(lampDir + viewDir + vec3(0.0, .0001, 0.0));
    float shine = max(0.0, dot(normal, halfway));
    float glint = 1.28 * pow(shine, 240.0) + .24 * pow(shine, 45.0);
    highlights += vec3(1.0, .57, .28) * glint * lamp.w * (.45 + .55 * night) / (1.0 + .036 * dsq);
    // A soft pool of lantern light beneath the sharper surface reflection.
    body += vec3(.18, .09, .037) * lamp.w * night / (1.0 + .42 * dsq);
  }

  float contact = 1.0 - smoothstep(.035, .2 + min(.15, footprint), depth);
  float coverage = smoothstep(.11, .36, vPool.z - length(p - vPool.xy));
  float opacity = .04 + .92 * milk;
  float alpha = mix(opacity, 1.0, fresnel);
  vec3 radiance = mix(body * opacity, sky, fresnel) + highlights;
  radiance += vec3(.64, .58, .46) * (contact * .19 + min(wake, 1.2) * .18) * mix(1.0, .66, night) * alpha;
  gl_FragColor = vec4(radiance / max(.01, alpha), alpha * coverage);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const FLOW_VERT = `
attribute vec2 aFlow;
varying vec2 vUv;
varying vec2 vFlow;
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vUv = uv;
  vFlow = aFlow;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

export const FLOW_FRAG = `
uniform float uTime;
uniform float uLantern;
varying vec2 vUv;
varying vec2 vFlow;
varying vec3 vWorld;
void main() {
  float fall = step(.5, vFlow.x);
  // UV y runs uphill on a riser and downhill on a tread.
  float along = mix(vUv.y, 1.0 - vUv.y, fall);
  float phase = along * mix(2.5, 4.0, fall) - uTime * mix(1.8, 4.1, fall) + vFlow.y * 5.0;
  float across = vUv.x * 9.0 + vFlow.y * 8.0;
  float threads = sin(across * 2.3 + .74 * sin(phase + across * 1.15));
  float film = .5 + .5 * sin(phase * 3.1 + 2.4 * sin(across + phase * .31));
  float fine = 1.0 - smoothstep(.016, .09, fwidth(vUv.x));
  float thread = smoothstep(.58, .96, threads) * fine;
  float toe = fall * smoothstep(.55, 1.0, along);
  float foam = (toe * (.21 + .55 * film) + thread * (.09 + .22 * fall)) * fine;
  vec3 face = cross(dFdx(vWorld), dFdy(vWorld));
  face *= inversesqrt(max(dot(face, face), .00000001));
  vec3 viewDir = normalize(cameraPosition - vWorld + vec3(0.0, .0001, 0.0));
  float grazing = pow(1.0 - min(1.0, abs(dot(face, viewDir))), 3.0);
  vec3 deep = mix(vec3(.60, .76, .70), vec3(.38, .39, .34), uLantern);
  vec3 color = mix(deep, vec3(.87, .91, .82), .23 * grazing + .19 * film + .13 * thread);
  color = mix(color, vec3(1.0, .96, .87), foam);
  color += vec3(.23, .14, .055) * thread * film * clamp(uLantern, 0.0, 1.0);
  float border = min(vUv.x, 1.0 - vUv.x);
  float side = smoothstep(0.0, .045 + min(.04, fwidth(vUv.x)), border);
  float alpha = (mix(.26, .43, fall) + .23 * grazing + .24 * foam) * side;
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
