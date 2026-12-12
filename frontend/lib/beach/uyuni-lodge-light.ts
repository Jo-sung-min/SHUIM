import * as THREE from "three";
import { UYUNI_HOTELS } from "./uyuni-hotel-layout";

// Local coordinates keep the two rooms in the same instanced draws. Lamp falloff,
// contact shadows and joinery share the existing material pass on mobile.
const [dawn, dusk] = UYUNI_HOTELS;
const common = `
varying vec3 vLodge; varying float vDusk;
uniform float lodgeNight;
float bloomAt(vec2 delta) {
  float attenuation = 1.0 / (1.0 + dot(delta, delta));
  return attenuation * attenuation;
}
float seam(float d, float width) {
  float aa = max(.0006, fwidth(d) * .6);
  return 1.0 - smoothstep(width - aa, width + aa, abs(d));
}`;
const warmth = `
vec3 room = vLodge;
vec2 ground = vec2(abs(room.x), room.z);
float eve = .35 + lodgeNight * .65;
float bedside = bloomAt((ground - vec2(3.18, 2.95)) * .76);
float pendant = bloomAt((ground + vec2(0., .65)) * .36);
float rail = bloomAt(vec2(ground.x - 5.7, mod(ground.y + 9.93, 4.07) - 2.035));
float amber = .16 + 1.8 * bedside + .66 * pendant + 1.6 * rail;
vec3 lamp = vec3(1., .58, .255);
outgoingLight *= mix(vec3(1., .96, .92), vec3(.61, .55, .48), lodgeNight);
outgoingLight += diffuseColor.rgb * lamp * amber * eve;
`;

const deck = `
// Cross-laid cedar with staggered joins and a brass line let into each step.
float plank = room.z * 3.7;
float join = room.x + floor(plank) * 1.19;
float grooves = max(seam(fract(plank + .5) - .5, .014), seam(fract(join * .26 + .5) - .5, .0018));
float tone = fract(sin(floor(plank) * 17.12 + floor(join * .26) * 7.3) * 352.17);
vec2 bed = max(abs(ground - vec2(1.5, 2.45)) - vec2(.73, 1.01), vec2(0.));
vec2 chair = max(abs(ground - vec2(3.3, -6.6)) - vec2(.37, 1.), vec2(0.));
vec2 sofa = max(abs(room.xz - vec2(-3.36, -1.3)) - vec2(.51, .88), vec2(0.));
float contact = max(max(bloomAt(bed * 2.), bloomAt(chair * 2.7)), bloomAt(sofa * 2.3));
float spill = bloomAt((ground - vec2(2.15, -4.95)) * .53);
outgoingLight += (diffuseColor.rgb + .08) * lamp * (.12 + .52 * spill + .28 * rail) * eve;
outgoingLight *= (1.0 - .65 * contact) * (1.04 + .26 * tone) * (1.0 - grooves * .38);
`;

const canopy = `
// The canvas glows between the timber ribs. Only the inside catches the bedside lamps.
float bay = fract((room.z + 4.87) * (6.0 / 9.7));
float rim = 1.0 - smoothstep(.0, .25, min(bay, 1. - bay));
float clearance = length(vec2(room.x / 4.8, (room.y - .48) / (4.55 + .25 * sin((room.z + 4.9) * .32057))));
float outer = smoothstep(1.003, 1.023, clearance);
float base = 1.0 - smoothstep(.45, 3.5, room.y);
float hem = seam(bay - .036, .009) + seam(bay - .964, .009);
float edge = 1.0 - smoothstep(.0, 1.2, room.z + 4.9);
outgoingLight *= 1.0 - rim * .28;
outgoingLight += vec3(1., .505, .185) * eve *
  (.08 + .12 * base + .31 * edge + .19 * pendant + bedside * .4) * (1. - .5 * outer);
outgoingLight = mix(outgoingLight, vec3(.25,.105,.05) + vec3(.29,.15,.065) * hem,
                   outer * smoothstep(.71, .93, rim));
`;

const wall = `
// Backlit alabaster moon with a double brass rim and a cut landscape in silhouette.
vec2 panel = vec2(room.x, room.y - 3.02);
float radius = length(panel);
float moon = 1.0 - smoothstep(.886, .9, radius);
float fluting = abs(fract(room.x * 5.4) - .5);
float shadow = smoothstep(.34, .49, fluting);
float wave = .12 * sin(panel.x * 6.3) + .07 * cos(panel.x * 10.);
float ridge = smoothstep(panel.y - .015, panel.y + .015, wave - .21 + .15 * panel.x);
float hill = smoothstep(panel.y - .015, panel.y + .015, -.42 - .18 * panel.x + .07 * sin(panel.x * 8.));
vec3 stone = mix(vec3(1.5, 1.03, .57), vec3(1.28, .54, .185), smoothstep(-.85, .85, -panel.y));
stone = mix(stone, vec3(.51,.20,.09), ridge);
stone = mix(stone, vec3(.12,.054,.036), hill);
float discRadius = length(panel - vec2(.29,.255));
vec3 evening = mix(vec3(.09,.13,.26), vec3(.76,.36,.29), 1. - smoothstep(-.35, .9, panel.y));
evening = mix(evening, vec3(1.45,.96,.49), 1.0 - smoothstep(.205,.217,discRadius));
evening = mix(evening, vec3(.15,.19,.26), ridge);
evening = mix(evening, vec3(.04,.065,.122), hill);
stone = mix(stone, evening, vDusk);
outgoingLight *= 1. - shadow * .63;
outgoingLight += lamp * eve * (.09 + .49 * bloomAt(vec2((radius - .91) * 2.4, .0))) * (1. - shadow * .72);
outgoingLight = mix(outgoingLight, stone * (.78 + .22 * diffuseColor.r), moon);
outgoingLight += lamp * (seam(radius - .95, .014) + seam(radius - 1.02, .008)) * .88;
`;

const rug = `
// Woven salt-white diamonds between indigo and terracotta rings.
vec2 q = (room.xz - vec2(-.3, -1.7)) / vec2(2.45, 2.25);
float r = length(q);
float az = atan(q.y, q.x) * 4.45634;
float lozenge = abs(fract(az) - .5) * 2. + abs(r - .806) * 11.;
float border = seam(r - .806, .112);
vec3 yarn = mix(vec3(.88,.65,.43), mix(vec3(.13,.33,.37), vec3(.12,.18,.37), vDusk), border);
yarn = mix(yarn, vec3(1.,.49,.22), seam(r - .95,.024) + seam(r - .64,.026));
yarn = mix(yarn, vec3(1.,.84,.61), seam(lozenge - .89,.14) * border);
yarn *= 1.0 - .19 * seam(r - .58, .007) - .32 * seam(r - .985, .009);
outgoingLight *= yarn * (1. - .7 * bloomAt((room.xz + vec2(0., 2.)) * 1.75));
`;

function detail(name: string) {
  if (name.startsWith("uyuni-hotel-deck-") || name.startsWith("uyuni-hotel-ramp-")) return deck;
  if (name.startsWith("uyuni-hotel-back-")) return wall;
  if (name.startsWith("uyuni-hotel-roof-")) return canopy;
  if (name === "uyuni-hotel-rugs") return rug;
  if (name === "uyuni-luna-lantern") return "outgoingLight += diffuseColor.rgb * vec3(1.3, .78, .27) * eve;";
  if (name === "uyuni-luna-arch") return "outgoingLight += diffuseColor.rgb * lamp * .55 * eve;";
  return "";
}

export function lightLodge(root: THREE.Object3D, night: THREE.Uniform<number>) {
  const done = new Set<THREE.Material>();
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const mat = object.material;
    if (!(mat instanceof THREE.MeshStandardMaterial) || done.has(mat)) return;
    done.add(mat);
    const effect = detail(object.name);
    mat.customProgramCacheKey = () => "uyuni:" + (effect ? object.name.replace(/-(dawn|dusk)$/, "") : "warm");
    mat.onBeforeCompile = shader => {
      shader.uniforms.lodgeNight = night;
      shader.vertexShader = "varying vec3 vLodge; varying float vDusk;\n" + shader.vertexShader.replace("#include <project_vertex>", `
        #include <project_vertex>
        vec4 point = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          point = instanceMatrix * point;
        #endif
        vLodge = (modelMatrix * point).xyz;
        vDusk = step(0., vLodge.x);
        vLodge.xz -= vLodge.x < 0. ? vec2(${dawn.x.toFixed(2)}, ${dawn.z.toFixed(2)}) : vec2(${dusk.x.toFixed(2)}, ${dusk.z.toFixed(2)});
      `);
      shader.fragmentShader = common + "\n" + shader.fragmentShader.replace("#include <opaque_fragment>",
        warmth + effect + "\n#include <opaque_fragment>");
    };
  });
}

/** One batch of small depth-tested haloes, no bloom targets or real-time shadow maps. */
export function lodgeHalos(night: THREE.Uniform<number>) {
  const plane = new THREE.PlaneGeometry(1, 1);
  const glow = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { lodgeNight: night },
    vertexShader: `
      varying vec2 disc;
      varying float nearFade;
      void main() {
        disc = uv * 2. - 1.;
        vec4 at = modelViewMatrix * instanceMatrix[3];
        float size = instanceMatrix[0][0];
        nearFade = smoothstep(.35, 1.35, -at.z);
        at.xy += position.xy * size;
        at.z += size * .13;
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: `
      uniform float lodgeNight;
      varying vec2 disc;
      varying float nearFade;
      void main() {
        float falloff = max(0., 1. - length(disc));
        float glow = falloff * falloff * falloff * nearFade;
        gl_FragColor = vec4(1., .54, .17, glow * (.15 + .37 * lodgeNight));
      }`,
  });
  const halos = new THREE.InstancedMesh(plane, glow, UYUNI_HOTELS.length * 11);
  halos.name = "uyuni-lamp-halos";
  const matrix = new THREE.Matrix4();
  let index = 0;
  for (const hotel of UYUNI_HOTELS) {
    const add = (x: number, y: number, z: number, size: number) => {
      matrix.makeScale(size, size, size).setPosition(hotel.x + x, y, hotel.z + z);
      halos.setMatrixAt(index++, matrix);
    };
    add(0, 3.98, -.65, 3.8);
    for (const side of [-1, 1]) {
      add(side * 3.18, 1.48, 2.95, 2.35);
      for (const z of [-7.9, -3.8, .4, 4.3]) add(side * 5.7, 1.28, z, 1.55);
    }
  }
  return halos;
}
