import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Daylight } from "./daylight";
import { hipRidgeGeometry, hipRoofGeometry, roofTileTexture } from "./bamboo-pavilions";
import { stoneLanternGeometry } from "./bamboo";
import { PAVILION_HALF, PAVILION_POST_HEIGHT, PAVILION_RISE, PAVILION_STEP_LENGTH, seededRandom } from "./bamboo-trail";
import {
  BRIDGE_Y, GARDEN_BRIDGE, GARDEN_LANTERNS, GARDEN_PAVILIONS, GARDEN_PIERS, GROUND_Y, HALL, HALL_BENCH_HEIGHT, HALL_SEAT_LX, HALL_STAIR_HALF, HALL_STAIR_RUN,
  HALL_TIERS, PIER_Y, WATER_Y, gardenPavilionWorld, pierEnd,
} from "./garden-layout";
import { GARDEN_GLASS_FRAG, GARDEN_GLASS_VERT } from "./garden-shader";
import { latticeTexture, plasterTexture } from "./garden-ink";
import { BAMBOO_GLOW_FRAG, BAMBOO_GLOW_VERT } from "./bamboo-shader";
import { buildGardenPhotoZone } from "./garden-photo-zone";
import { buildGardenCastle } from "./garden-castle";

/** 3단 셀 음영: 먹그림의 평면적인 면 느낌. 모든 토운 재질이 같은 램프를 쓴다. */
export function toonGradient(): THREE.DataTexture {
  const data = new Uint8Array([96, 96, 96, 255, 168, 168, 168, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

const srgb = (hex: number) => new THREE.Color(hex);

/** Fine, low-contrast oak: the shared dark beach timber overpowers this quiet interior. */
function gardenTimberTexture(): THREE.Texture {
  if (typeof document === "undefined") return new THREE.Texture();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!, rand = seededRandom(727);
  ctx.fillStyle = "#dfcfb3"; ctx.fillRect(0, 0, 256, 256);
  for (let plank = 0; plank < 4; plank++) {
    ctx.fillStyle = `rgba(156, 132, 95, ${0.025 + rand() * 0.055})`;
    ctx.fillRect(plank * 64, 0, 64, 256);
    ctx.fillStyle = "rgba(121, 101, 73, 0.22)"; ctx.fillRect(plank * 64, 0, 0.65, 256);
    ctx.fillStyle = "rgba(255, 249, 228, 0.22)"; ctx.fillRect(plank * 64 + 1, 0, 0.5, 256);
  }
  for (let i = 0; i < 185; i++) {
    const x = rand() * 256, bend = rand() * Math.PI * 2;
    ctx.strokeStyle = `rgba(119, 95, 58, ${0.018 + rand() * 0.06})`;
    ctx.lineWidth = 0.3 + rand() * 0.45;
    ctx.beginPath(); ctx.moveTo(x, 0);
    for (let y = 8; y <= 256; y += 8) ctx.lineTo(x + Math.sin(y / 256 * Math.PI * 2 + bend) * 0.9, y);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 1);
  texture.anisotropy = 4;
  return texture;
}

/** 현판: 캔버스에 글자를 써서 나무판에 붙인다 (시스템 글꼴, 외부 이미지 없음). */
function plaqueTexture(text: string): THREE.Texture {
  if (typeof document === "undefined") return new THREE.Texture();
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 160;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#2b2420"; ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = "#8a6b3f"; ctx.lineWidth = 8; ctx.strokeRect(10, 10, 492, 140);
  ctx.fillStyle = "#e7d7a8"; ctx.font = "bold 92px 'Noto Serif KR', 'Nanum Myeongjo', serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, 256, 84, 440);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface GardenStructures {
  root: THREE.Group;
  /** 밤에 켜지는 창·등: 0(낮)~1(밤) */
  applyDaylight(d: Daylight, rain: number): void;
  setTime(time: number): void;
  setQuality(low: boolean): void;
  replaceHallChairs(material: THREE.MeshStandardMaterial): void;
  dispose(): void;
}

interface Part { geometry: THREE.BufferGeometry; material: THREE.Material; name: string }

/**
 * 청우헌·연향정·구곡교·잔교·남문·석등·샹들리에. 자연 재료의 거친 표면과 부드러운 모서리,
 * 작은 생활 소품을 재질별로 합쳐 정원의 실내를 차분하게 만든다.
 * 반사 레이어(2)에 올려 물에 비치게 한다. 글자·등불은 밤에 따뜻하게 켜진다.
 */
export function buildGardenStructures(scene: THREE.Object3D, textures: { wood: THREE.Texture }, _gradient: THREE.DataTexture, mobile: boolean): GardenStructures {
  const root = new THREE.Group(); root.name = "garden-structures"; scene.add(root);
  let disposed = false;
  const tiles = roofTileTexture(), plaster = plasterTexture(), lattice = latticeTexture(), timber = gardenTimberTexture();
  const surface = (name: string, color: number, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.86, metalness: 0, ...extra });
    material.name = name;
    return material;
  };
  const stone = surface("limestone", 0xb6b3a5), darkStone = surface("wet-stone", 0x656d68), plinth = surface("stone-foundation", 0x96998b);
  const wood = surface("warm-oak", 0xdbc7a8, { map: timber, roughness: 0.73 });
  const darkWood = surface("weathered-timber", 0x927858, { map: timber }), floorWood = surface("oak-floor", 0xe8d5b6, { map: timber, roughness: 0.78 });
  const pavilionWood = surface("pavilion-timber", 0x998261, { map: timber });
  const tile = surface("charcoal-tiles", 0x939b98, { map: tiles, bumpMap: tiles, bumpScale: 0.035, roughness: 0.76 });
  const ridge = surface("slate-ridge", 0x434c49), frame = surface("bronze-window-frame", 0x807d68, { roughness: 0.65, metalness: 0.12 });
  const plasterMat = surface("ivory-plaster", 0xf0ece0, { map: plaster, bumpMap: plaster, bumpScale: 0.025 });
  const underside = surface("eave-underside", 0x927b59, { side: THREE.BackSide }), ceiling = surface("timber-ceiling", 0xc5b18b, { map: timber });
  const linen = surface("linen-cushions", 0xe9e1ce, { roughness: 1 }), sageLinen = surface("sage-cushions", 0xaeb8a1, { roughness: 1 });
  const ceramic = surface("ivory-ceramic", 0xe8e4d7, { roughness: 0.3 });
  const deskShade = surface("ivory-lamp-shades", 0xf1e7d4, { roughness: 0.65, emissive: 0x000000 });
  const latticeMat = new THREE.MeshBasicMaterial({ map: lattice, color: 0xeee6d2, toneMapped: true });
  const paper = new THREE.MeshBasicMaterial({ color: 0xfff1d6, toneMapped: false });
  const crystal = surface("champagne-glass", 0xf2e9d5, { roughness: 0.22, emissive: 0x000000, transparent: true, opacity: 0.72, depthWrite: false });
  const brass = surface("aged-brass", 0x9c885d, { roughness: 0.42, metalness: 0.42 });
  const plaque = new THREE.MeshBasicMaterial({ map: plaqueTexture("聽雨軒 · 청우헌"), toneMapped: true });
  // Approximate the chandeliers' soft reflected light on indoor surfaces. A bounded material
  // fill keeps the chairs readable under the dark night sky without extra light/shadow passes.
  // Some timber materials also appear on the piers, so the world-position mask is essential.
  const hallBounce = { value: 0 }, hallBounceColor = { value: new THREE.Color(0xffd7ae) };
  const addHallBounce = (material: THREE.MeshStandardMaterial, strength: number) => {
    material.onBeforeCompile = shader => {
      shader.uniforms.uHallBounce = hallBounce;
      shader.uniforms.uHallBounceColor = hallBounceColor;
      shader.uniforms.uHallBounceStrength = { value: strength };
      shader.vertexShader = `varying vec3 vHallBouncePosition; varying vec3 vHallBounceNormal;\n${shader.vertexShader}`.replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vec4 hallPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          hallPosition = instanceMatrix * hallPosition;
        #endif
        vHallBouncePosition = (modelMatrix * hallPosition).xyz;
        vHallBounceNormal = transformNormalByInverseViewMatrix(transformedNormal, viewMatrix);`,
      );
      shader.fragmentShader = `uniform float uHallBounce; uniform float uHallBounceStrength; uniform vec3 uHallBounceColor;
        varying vec3 vHallBouncePosition; varying vec3 vHallBounceNormal;\n${shader.fragmentShader}`.replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float hallBounceMask = (1.0 - smoothstep(${(HALL.halfX - .5).toFixed(2)}, ${(HALL.halfX + .2).toFixed(2)}, abs(vHallBouncePosition.x - ${HALL.x.toFixed(2)})))
          * smoothstep(${(HALL.glassZ - .2).toFixed(2)}, ${(HALL.glassZ + .35).toFixed(2)}, vHallBouncePosition.z)
          * (1.0 - smoothstep(${(HALL.backZ - .15).toFixed(2)}, ${(HALL.backZ + .2).toFixed(2)}, vHallBouncePosition.z));
        float hallBounceFacing = 0.5 + 0.5 * max(dot(normalize(vHallBounceNormal), normalize(vec3(-0.28, 0.74, -0.61))), 0.0);
        totalEmissiveRadiance += diffuseColor.rgb * uHallBounceColor * (uHallBounce * uHallBounceStrength * hallBounceMask * hallBounceFacing);`,
      );
    };
    material.customProgramCacheKey = () => "garden-hall-warm-bounce-v1";
  };
  for (const [material, strength] of [
    [linen, .52], [sageLinen, .5], [wood, .39], [darkWood, .19], [floorWood, .32],
    [ceiling, .14], [plasterMat, .18], [ceramic, .36], [brass, .34],
  ] as const) addHallBounce(material, strength);
  // All eight runners are merged. Work in metres to keep the braid an even
  // width on both axes, and fade the small stitches at grazing angles.
  const runner = new THREE.ShaderMaterial({
    name: "winter-wool", toneMapped: false, uniforms: { uNight: hallBounce },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uNight;
      void main() {
        vec2 p = (vUv-.5)*vec2(10.,3.48);
        vec2 edge = vec2(5.,1.74)-abs(p);
        float d = min(edge.x,edge.y);
        float aa = clamp(fwidth(d),.002,.05);
        vec3 wine = vec3(.49,.116,.114);
        vec3 flax = vec3(.98,.795,.54);
        vec3 wool = mix(wine,vec3(.113,.251,.217),1.-smoothstep(.29-aa,.29+aa,d));
        float trim = min(abs(d-.058),abs(d-.3));
        float embroidery = 1.-smoothstep(.012-aa,.012+aa,trim);
        float s = edge.x < edge.y ? p.y : p.x;
        vec2 motif = abs(vec2(mod(s+.15,.30)-.15,d-.18));
        float diamond = motif.x+motif.y;
        embroidery = max(embroidery, 1.-smoothstep(.018-aa,.018+aa,abs(diamond-.083)));
        embroidery = max(embroidery, 1.-smoothstep(.018,.032,diamond));
        wool = mix(wool,flax,embroidery);
        float grain = fract(sin(dot(floor(p*160.), vec2(12.98,78.23)))*437.53);
        wool *= 1. + .14*(grain-.5)*(1.-smoothstep(.003,.021,fwidth(p.y)));
        vec2 foot = vec2(mod(p.x+1.8,3.6)-1.8,p.y+.48);
        float contact = 1.-smoothstep(.23,.95,length(foot*vec2(1.,1.13)));
        float pool = 1.-smoothstep(.14,1.9,length(foot-vec2(.0,1.1)));
        wool *= (1.-contact*.68)*mix(1.,.76+.34*pool,uNight);
        gl_FragColor = vec4(wool,1.);
      }`,
  });
  const materials: THREE.Material[] = [stone, darkStone, plinth, wood, darkWood, floorWood, pavilionWood, tile, ridge, frame, plasterMat, underside, ceiling, linen, sageLinen, ceramic, deskShade, latticeMat, paper, crystal, brass, plaque];
  const owned: THREE.BufferGeometry[] = [];
  const parts: Part[] = [];
  const fallbackChairs: Part[] = [];
  const matrix = new THREE.Matrix4(), quaternion = new THREE.Quaternion(), euler = new THREE.Euler();
  const box = new THREE.BoxGeometry(1, 1, 1), cylinder = new THREE.CylinderGeometry(1, 1, 1, 12, 1);
  const softWood = new RoundedBoxGeometry(1, 1, 1, 1, 0.035);
  const cushion = new RoundedBoxGeometry(1.12, 0.09, 0.48, 2, 0.042);
  const saucer = new THREE.CylinderGeometry(0.15, 0.12, 0.022, 14);
  const cup = new THREE.LatheGeometry([
    new THREE.Vector2(0, 0), new THREE.Vector2(0.065, 0), new THREE.Vector2(0.085, 0.1),
    new THREE.Vector2(0.074, 0.108), new THREE.Vector2(0.056, 0.025), new THREE.Vector2(0, 0.025),
  ], 14);
  const vase = new THREE.LatheGeometry([
    new THREE.Vector2(0, 0), new THREE.Vector2(0.12, 0), new THREE.Vector2(0.18, 0.12),
    new THREE.Vector2(0.16, 0.31), new THREE.Vector2(0.07, 0.42), new THREE.Vector2(0.062, 0.45),
    new THREE.Vector2(0.047, 0.45), new THREE.Vector2(0.05, 0.4),
  ], 12);
  const bud = new THREE.SphereGeometry(0.042, 6, 4), lampShade = new THREE.SphereGeometry(1, 12, 8);
  const wool = new THREE.PlaneGeometry(10, 3.48).rotateX(-Math.PI / 2);
  materials.push(runner);
  owned.push(box, cylinder, softWood, cushion, saucer, cup, vase, bud, lampShade, wool);
  const place = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0, rz = 0) => {
    const piece = geometry.clone();
    matrix.compose(new THREE.Vector3(x, y, z), quaternion.setFromEuler(euler.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    piece.applyMatrix4(matrix);
    parts.push({ geometry: piece, material, name });
  };

  /* ---------------- 청우헌 ---------------- */
  const hx = HALL.halfX, depth = HALL.backZ - HALL.glassZ, cz = (HALL.glassZ + HALL.backZ) / 2;
  const topTier = HALL_TIERS[HALL_TIERS.length - 1].y, eaveY = topTier + HALL.eave;
  // The stone must finish below the timber slab, not at the first deck's visible top.
  const foundationBottom = -1.5, foundationTop = HALL_TIERS[0].y - 0.26;
  place("plinth", box, plinth, HALL.x, (foundationBottom + foundationTop) / 2, cz, hx * 2 + 1.4, foundationTop - foundationBottom, depth + 1.2);
  place("plinth-step", box, darkStone, HALL.x, 0.42, HALL.glassZ - 0.9, hx * 2 + 1.4, 0.25, 0.8);
  for (const [tierIndex, tier] of HALL_TIERS.entries()) {
    const from = HALL.glassZ + tier.from, to = HALL.glassZ + tier.to;
    const floorHeight = tier.y - foundationTop, floorCentreY = (tier.y + foundationTop) / 2;
    // Leave the central stair run open. A full-width upper slab hides its middle tread
    // and shares the final tread's top face, causing camera-dependent depth flicker.
    const landingFrom = from + (tierIndex > 0 ? HALL_STAIR_RUN / 2 : 0);
    const landingTo = to - (tierIndex < HALL_TIERS.length - 1 ? HALL_STAIR_RUN / 2 : 0);
    place("floor-landing", box, floorWood, HALL.x, floorCentreY, (landingFrom + landingTo) / 2, HALL_STAIR_HALF * 2, floorHeight, landingTo - landingFrom);
    if (tierIndex === 0) place("floor-edge", box, darkWood, HALL.x, tier.y - 0.045, from - 0.02, HALL_STAIR_HALF * 2, 0.06, 0.04);
    for (const side of [-1, 1]) {
      const floorX = HALL.x + side * (hx + HALL_STAIR_HALF) / 2, floorWidth = hx - HALL_STAIR_HALF;
      place("floor", box, floorWood, floorX, floorCentreY, (from + to) / 2, floorWidth, floorHeight, to - from);
      // Vertical fascia abuts the riser and ends below the walking surface.
      place("floor-edge", box, darkWood, floorX, tier.y - 0.045, from - 0.02, floorWidth, 0.06, 0.04);
    }
    // Upholstered reading chairs retain the exact seat anchors and leave the central stair open.
    for (const side of [-1, 1]) {
      const x0 = side * (HALL_STAIR_HALF + 0.6), x1 = side * (hx - 1.4);
      const centre = (x0 + x1) / 2, width = Math.abs(x1 - x0);
      const row = HALL.glassZ + (tier.from + tier.to) / 2;
      place("runner", wool, runner, HALL.x + side * 7.2, tier.y + .008, row - .3);
      const rear = tierIndex === HALL_TIERS.length - 1;
      const upholstery = tierIndex % 2 ? sageLinen : linen;
      const firstChairPart = parts.length;
      for (const lx of HALL_SEAT_LX) if (Math.sign(lx) === side) {
        const x = HALL.x + lx, paired = rear && Math.abs(lx) > 6;
        place("chair-base", softWood, wood, x, tier.y + HALL_BENCH_HEIGHT - .16, row + .02, 1.4, .2, .88);
        for (const dx of [-.52, .52]) for (const dz of [-.3, .32]) place("chair-foot", box, darkWood, x + dx, tier.y + .13, row + dz, .09, .26, .09);
        // The horizontal cushion still finishes at the original 0.45 m seat height.
        place("linen-seat", cushion, upholstery, x, tier.y + HALL_BENCH_HEIGHT - .045, row, 1.13, 1, 1.55);
        place("chair-back", softWood, upholstery, x, tier.y + .97, row + .55, 1.4, 1.04, .23, 0, .075);
        place("chair-back-pillow", softWood, linen, x, tier.y + .82, row + .395, 1.05, .48, .16, 0, .06);
        if (!paired) for (const edge of [-1, 1]) {
          place("chair-arm", softWood, upholstery, x + edge * .69, tier.y + .67, row + .07, .18, .5, .94);
          place("chair-wing", softWood, upholstery, x + edge * .65, tier.y + 1.09, row + .37, .19, .72, .48, 0, 0, edge * .08);
        }
        // A soft head cushion and rear timber shell make a sheltered pocket without blocking the view.
        place("chair-head-cushion", softWood, upholstery, x, tier.y + 1.4, row + .49, 1.13, .22, .25);
        place("chair-rear-shell", softWood, wood, x, tier.y + .92, row + .69, 1.43, .99, .1, 0, .075);
      }
      if (rear) {
        const sofaX = HALL.x + side * 9;
        // The two outer server seats share a cushioned settle; the inner seat stays beside the aisle.
        place("loveseat-plinth", softWood, wood, sofaX, tier.y + .28, row + .03, 5.12, .22, 1.02);
        place("loveseat-shared-back", softWood, sageLinen, sofaX, tier.y + .97, row + .76, 5.12, 1.12, .22);
        place("loveseat-centre-cushion", cushion, sageLinen, sofaX, tier.y + HALL_BENCH_HEIGHT - .045, row + .02, 1.65, 1, 1.6);
        place("loveseat-centre-pillow", softWood, linen, sofaX, tier.y + .76, row + .56, 1.56, .5, .24, 0, .12);
        for (const edge of [-1, 1]) {
          place("loveseat-arm", softWood, sageLinen, sofaX + edge * 2.55, tier.y + .73, row + .1, .22, .62, 1.1);
          place("loveseat-privacy-wing", softWood, sageLinen, sofaX + edge * 2.51, tier.y + 1.09, row + .44, .23, .85, .66);
          place("loveseat-outer-shell", softWood, wood, sofaX + edge * 2.66, tier.y + .86, row + .38, .09, 1.2, .86);
        }
      }
      fallbackChairs.push(...parts.splice(firstChairPart));
      place("desk", softWood, wood, HALL.x + centre, tier.y + 0.7, row - 0.95, width, 0.05, 0.55);
      for (const lx of [x0 + side * 0.2, x1 - side * 0.2]) place("desk-leg", box, darkWood, HALL.x + lx, tier.y + 0.35, row - 0.95, 0.08, 0.7, 0.45);
      for (const lx of HALL_SEAT_LX) if (Math.sign(lx) === side) {
        place("desk-lamp", cylinder, brass, HALL.x + lx + 0.5 * side, tier.y + 0.93, row - 1.05, 0.02, 0.4, 0.02);
        place("desk-lamp-base", cylinder, brass, HALL.x + lx + 0.5 * side, tier.y + 0.74, row - 1.05, 0.1, 0.024, 0.1);
        place("desk-lamp-shade", lampShade, deskShade, HALL.x + lx + 0.5 * side, tier.y + 1.12, row - 1.05, .185, .107, .185);
        place("desk-lamp-finial", cylinder, brass, HALL.x + lx + .5 * side, tier.y + 1.23, row - 1.05, .025, .03, .025);
        place("tea-saucer", saucer, ceramic, HALL.x + lx - 0.28 * side, tier.y + 0.736, row - 0.91);
        place("tea-cup", cup, ceramic, HALL.x + lx - 0.28 * side, tier.y + 0.748, row - 0.91);
      }
      // A single small branch at the far end of each desk leaves the aisle and seat approaches open.
      const vaseX = HALL.x + x1 - side * 0.3, vaseZ = row - 1.02;
      place("ceramic-vase", vase, ceramic, vaseX, tier.y + 0.726, vaseZ);
      place("flower-branch", cylinder, darkWood, vaseX + side * 0.03, tier.y + 1.35, vaseZ, 0.012, 0.55, 0.012, 0, 0, -side * 0.16);
      for (let flower = 0; flower < 4; flower++) {
        place("flower-bud", bud, linen, vaseX + side * (0.01 + flower * 0.025), tier.y + 1.24 + flower * 0.11, vaseZ + Math.sin(flower * 2.4) * 0.04, 1.25, 0.8, 1);
      }
    }
  }
  // 가운데 계단: 단 사이를 세 칸씩
  for (let k = 0; k < HALL_TIERS.length - 1; k++) {
    const lower = HALL_TIERS[k], upper = HALL_TIERS[k + 1], boundary = HALL.glassZ + lower.to;
    for (let step = 0; step < 3; step++) {
      const y = lower.y + (upper.y - lower.y) * (step + 1) / 3;
      const z = boundary - HALL_STAIR_RUN / 2 + HALL_STAIR_RUN * (step + 0.5) / 3;
      // Solid risers meet the foundation; thin floating treads reveal the outdoor ground.
      place("stair", box, floorWood, HALL.x, (y + foundationTop) / 2, z, HALL_STAIR_HALF * 2, y - foundationTop, HALL_STAIR_RUN / 3);
    }
  }
  // 벽: 뒤, 옆(문 자리 비움), 처마 밑 상인방
  const wallT = 0.36;
  place("wall-back", box, plasterMat, HALL.x, topTier + HALL.eave / 2, HALL.backZ, hx * 2, HALL.eave, wallT);
  for (const side of [-1, 1]) {
    const x = HALL.x + side * hx;
    const doorFrom = HALL.doorZ - HALL.doorHalf, doorTo = HALL.doorZ + HALL.doorHalf;
    place("wall-side", box, plasterMat, x, topTier + HALL.eave / 2, (HALL.glassZ + doorFrom) / 2, wallT, HALL.eave, doorFrom - HALL.glassZ);
    place("wall-side", box, plasterMat, x, topTier + HALL.eave / 2, (doorTo + HALL.backZ) / 2, wallT, HALL.eave, HALL.backZ - doorTo);
    place("wall-lintel", box, plasterMat, x, topTier + 3.2 + (HALL.eave - 3.2) / 2, HALL.doorZ, wallT, HALL.eave - 3.2, HALL.doorHalf * 2);
    place("door-frame", box, darkWood, x, topTier + 1.6, HALL.doorZ - HALL.doorHalf, wallT + 0.1, 3.2, 0.18);
    place("door-frame", box, darkWood, x, topTier + 1.6, HALL.doorZ + HALL.doorHalf, wallT + 0.1, 3.2, 0.18);
    place("door-frame", box, darkWood, x, topTier + 3.2, HALL.doorZ, wallT + 0.1, 0.2, HALL.doorHalf * 2 + 0.2);
    // 옆문 돌계단
    for (let step = 0; step < 4; step++) {
      const out = side * (hx + 0.4 + step * 0.8);
      place("door-step", box, stone, HALL.x + out, GROUND_Y + (topTier - GROUND_Y) * (1 - (step + 0.5) / 4) - 0.1, HALL.doorZ, 0.8, 0.22, HALL.doorHalf * 2 + 0.4);
    }
  }
  // 창살 병풍과 등불이 걸린 뒷벽 안쪽
  for (let i = 0; i < 5; i++) {
    const x = HALL.x - 10 + i * 5;
    const screen = new THREE.PlaneGeometry(3.6, 7.2);
    owned.push(screen);
    place("lattice", screen, latticeMat, x, topTier + 4.6, HALL.backZ - wallT / 2 - 0.03, 1, 1, 1, Math.PI);
    place("wall-lantern", cylinder, paper, x + 2.5, topTier + 3.4, HALL.backZ - 0.6, 0.22, 0.5, 0.22);
    place("wall-lantern-cord", cylinder, frame, x + 2.5, topTier + 3.95, HALL.backZ - 0.6, 0.012, 0.6, 0.012);
  }
  const plaqueGeometry = new THREE.PlaneGeometry(3.2, 1);
  owned.push(plaqueGeometry);
  place("plaque", plaqueGeometry, plaque, HALL.x, topTier + 9.2, HALL.backZ - wallT / 2 - 0.04, 1, 1, 1, Math.PI);
  // 기둥: 통창 안쪽 가는 기둥은 없고, 네 모서리와 옆벽 중간의 굵은 기둥
  for (const [lx, lz] of [[-hx + 0.3, 0.3], [hx - 0.3, 0.3], [-hx + 0.3, depth - 0.3], [hx - 0.3, depth - 0.3]]) {
    place("column", cylinder, darkWood, HALL.x + lx, topTier + HALL.eave / 2, HALL.glassZ + lz, 0.26, HALL.eave, 0.26);
  }
  // 통창: 창가 단 바닥에서 처마까지 7칸 × 4단 유리와 어두운 멀리온
  const paneW = (hx * 2) / 7, glassY0 = HALL_TIERS[0].y + 0.12, paneH = (eaveY - glassY0) / 4;
  const panes: THREE.BufferGeometry[] = [];
  for (let c = 0; c < 7; c++) for (let r = 0; r < 4; r++) {
    const pane = new THREE.PlaneGeometry(paneW - 0.07, paneH - 0.055);
    pane.translate(HALL.x - hx + paneW * (c + 0.5), glassY0 + paneH * (r + 0.5), HALL.glassZ);
    panes.push(pane);
  }
  const glassGeometry = mergeGeometries(panes, false)!;
  for (const pane of panes) pane.dispose();
  owned.push(glassGeometry);
  const glass = new THREE.ShaderMaterial({
    uniforms: {
      uTint: { value: srgb(0xdfe9ed) }, uGlassOpacity: { value: .008 }, uGlassEdgeOpacity: { value: .035 },
    },
    vertexShader: GARDEN_GLASS_VERT, fragmentShader: GARDEN_GLASS_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
  });
  materials.push(glass);
  const glassMesh = new THREE.Mesh(glassGeometry, glass);
  glassMesh.name = "garden-hall-glass"; glassMesh.renderOrder = 6;
  glassMesh.layers.enable(2);
  root.add(glassMesh);
  for (let c = 0; c <= 7; c++) place("mullion", box, frame, HALL.x - hx + paneW * c, (glassY0 + eaveY) / 2, HALL.glassZ, 0.08, eaveY - glassY0, 0.12);
  for (let r = 0; r <= 4; r++) place("mullion", box, frame, HALL.x, glassY0 + paneH * r - (r === 4 ? 0.1 : 0), HALL.glassZ, hx * 2 + 0.2, 0.065, 0.12);
  place("sill", box, darkStone, HALL.x, glassY0 - 0.08, HALL.glassZ, hx * 2 + 0.4, 0.16, 0.5);
  // The castle owns exterior masonry and roofs; the original warm timber ceiling stays inside.
  const castle = buildGardenCastle(root, { stone: plaster, slate: tiles }, mobile);
  place("ceiling", box, ceiling, HALL.x, eaveY - 0.05, cz, hx * 2, 0.1, depth);
  for (let i = 0; i < 6; i++) place("rafter", box, darkWood, HALL.x - 12.5 + i * 5, eaveY - 0.35, cz, 0.3, 0.5, depth);
  // Fine ceiling slats read as crafted wood without additional materials or lights.
  for (let i = 0; i < 37; i++) place("ceiling-slat", box, wood, HALL.x - hx + 0.4 + i * (hx * 2 - 0.8) / 36, eaveY - 0.16, cz, 0.075, 0.12, depth - 0.25);
  // 샹들리에 두 개: 고리 세 줄의 크리스털 + 중심 봉
  const bead = new THREE.OctahedronGeometry(0.065, 0);
  owned.push(bead);
  const beadSites: THREE.Vector3[] = [];
  for (const lx of [-6, 6]) {
    const x = HALL.x + lx, z = HALL.glassZ + 8.2, top = eaveY - 0.2;
    place("chandelier-rod", cylinder, brass, x, top - 1.6, z, 0.05, 3.2, 0.05);
    const rings = [[1.7, top - 3.2], [1.25, top - 3.9], [0.85, top - 4.5], [0.45, top - 5.0]] as const;
    for (const [radius, y] of rings) {
      const hoop = new THREE.TorusGeometry(radius, 0.035, 6, 36);
      owned.push(hoop);
      place("chandelier-hoop", hoop, brass, x, y, z, 1, 1, 1, 0, Math.PI / 2);
      const count = Math.round(radius * 2 * Math.PI / (mobile ? 0.16 : 0.12));
      for (let i = 0; i < count; i++) {
        const a = i / count * Math.PI * 2;
        for (let drop = 0; drop < 3; drop++) beadSites.push(new THREE.Vector3(x + Math.cos(a) * radius, y - 0.1 - drop * 0.14, z + Math.sin(a) * radius));
      }
    }
    place("chandelier-bulb", lampShade, paper, x, top - 4.3, z, 0.3, 0.3, 0.3);
  }
  const beads = new THREE.InstancedMesh(bead, crystal, beadSites.length);
  beads.name = "garden-chandelier-crystals";
  const transform = new THREE.Object3D();
  beadSites.forEach((site, index) => {
    transform.position.copy(site); transform.rotation.set(0, index * 0.7, 0); transform.scale.setScalar(0.8 + (index % 3) * 0.15);
    transform.updateMatrix(); beads.setMatrixAt(index, transform.matrix);
  });
  beads.instanceMatrix.needsUpdate = true;
  beads.computeBoundingSphere();
  beads.layers.enable(2);
  root.add(beads);

  /* ---------------- 연향정 ---------------- */
  const island = GARDEN_PAVILIONS[0];
  const roofSq = hipRoofGeometry(), roofSqUnder = hipRoofGeometry(0.1), hip = hipRidgeGeometry(), knob = new THREE.SphereGeometry(0.16, 10, 8);
  const footing = new THREE.CylinderGeometry(0.27, 0.31, 1, 8, 1), lantern = new THREE.CylinderGeometry(0.15, 0.13, 0.36, 10, 1);
  owned.push(roofSq, roofSqUnder, hip, knob, footing, lantern);
  {
    const floorY = island.floorY, postTop = floorY + PAVILION_POST_HEIGHT, half = PAVILION_HALF;
    const local = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material, lx: number, y: number, lz: number, sx = 1, sy = 1, sz = 1, ry = 0) => {
      const w = gardenPavilionWorld(island, lx, lz);
      place(name, geometry, material, w.x, y, w.z, sx, sy, sz, island.yaw + ry);
    };
    local("deck", box, floorWood, 0, floorY - 0.08, 0, half * 2, 0.16, half * 2);
    local("trim", box, darkWood, 0, floorY - 0.2, 0, half * 2 + 0.1, 0.12, half * 2 + 0.1);
    for (const [lx, lz] of [[-2.15, -2.15], [2.15, -2.15], [-2.15, 2.15], [2.15, 2.15], [-2.15, 0], [2.15, 0]]) {
      local("stone", footing, stone, lx, GROUND_Y + 0.2, lz, 1, 0.42, 1);
      local("post", cylinder, pavilionWood, lx, floorY + PAVILION_POST_HEIGHT / 2, lz, 0.14, PAVILION_POST_HEIGHT, 0.14);
    }
    for (const side of [-1, 1]) {
      local("beam", box, pavilionWood, 0, postTop + 0.11, side * 2.15, half * 2 + 0.6, 0.22, 0.2);
      local("beam", box, pavilionWood, side * 2.15, postTop + 0.11, 0, 0.2, 0.22, half * 2 + 0.6);
    }
    local("roof", roofSq, tile, 0, postTop + 0.22, 0);
    local("roof-underside", roofSqUnder, underside, 0, postTop + 0.22, 0, 0.985, 1, 0.985);
    for (let k = 0; k < 4; k++) local("ridge", hip, ridge, 0, postTop + 0.22, 0, 1, 1, 1, k * Math.PI / 2);
    local("ridge", knob, ridge, 0, postTop + 0.22 + 1.62, 0, 1, 1.3, 1);
    for (const y of [0.45, 0.82]) local("rail", box, wood, 0, floorY + y, -half, half * 2, 0.07, 0.07);
    for (const lx of [-2.0, -1.0, 0, 1.0, 2.0]) local("rail", box, wood, lx, floorY + 0.45, -half, 0.06, 0.82, 0.06);
    local("step", box, stone, 0, GROUND_Y + 0.31, half + 0.3, 1.5, 0.18, 0.6);
    local("step", box, stone, 0, GROUND_Y + 0.11, half + 0.3 + PAVILION_STEP_LENGTH / 2, 1.5, 0.18, 0.6);
    for (const lx of [-1.9, 1.9]) {
      local("cord", cylinder, darkWood, lx, postTop - 0.17, 2.3, 0.012, 0.3, 0.012);
      local("paper-lantern", lantern, paper, lx, postTop - 0.5, 2.3);
    }
  }

  /* ---------------- 구곡교 ---------------- */
  for (let i = 0; i < GARDEN_BRIDGE.length - 1; i++) {
    const [ax, az] = GARDEN_BRIDGE[i], [bx, bz] = GARDEN_BRIDGE[i + 1];
    const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz);
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    place("bridge-deck", box, stone, mx, BRIDGE_Y - 0.12, mz, 2.1, 0.24, length + 0.4, yaw);
    place("bridge-curb", box, darkStone, mx, BRIDGE_Y - 0.02, mz, 2.2, 0.06, length + 0.5, yaw);
    for (const side of [-1, 1]) {
      const ox = Math.cos(yaw) * side * 0.98, oz = -Math.sin(yaw) * side * 0.98;
      place("bridge-rail", box, stone, mx + ox, BRIDGE_Y + 0.78, mz + oz, 0.14, 0.12, length + 0.1, yaw);
      const posts = Math.max(2, Math.round(length / 1.3));
      for (let k = 0; k <= posts; k++) {
        const t = k / posts;
        place("bridge-post", box, stone, ax + dx * t + ox, BRIDGE_Y + 0.4, az + dz * t + oz, 0.16, 0.8, 0.16, yaw);
        if (k < posts) place("bridge-panel", box, stone, ax + dx * (t + 0.5 / posts) + ox, BRIDGE_Y + 0.3, az + dz * (t + 0.5 / posts) + oz, 0.06, 0.4, length / posts - 0.3, yaw);
      }
    }
    if (i > 0) place("bridge-pier", box, darkStone, ax, (BRIDGE_Y - 1.4) / 2, az, 0.9, BRIDGE_Y + 1.4, 0.9);
  }

  /* ---------------- 잔교 ---------------- */
  for (const pier of GARDEN_PIERS) {
    const end = pierEnd(pier), yaw = Math.atan2(pier.dx, pier.dz);
    const mx = (pier.x + end.x) / 2, mz = (pier.z + end.z) / 2;
    place("pier-deck", box, floorWood, mx, PIER_Y - 0.07, mz, pier.halfWidth * 2, 0.14, pier.length + 0.3, yaw);
    place("pier-edge", box, darkWood, mx, PIER_Y - 0.14, mz, pier.halfWidth * 2 + 0.1, 0.1, pier.length + 0.4, yaw);
    const posts = Math.round(pier.length / 2);
    for (let k = 0; k <= posts; k++) {
      const t = k / posts;
      for (const side of [-1, 1]) {
        const x = pier.x + pier.dx * pier.length * t - pier.dz * side * (pier.halfWidth - 0.1), z = pier.z + pier.dz * pier.length * t + pier.dx * side * (pier.halfWidth - 0.1);
        place("pier-post", cylinder, darkWood, x, (PIER_Y + 0.3 - 1.2) / 2, z, 0.09, PIER_Y + 1.5, 0.09);
      }
    }
    place("mooring", cylinder, darkWood, end.x - pier.dz * 0.7, PIER_Y + 0.35, end.z + pier.dx * 0.7, 0.1, 0.9, 0.1);
  }

  /* ---------------- 열린 네온 포토 가든 ---------------- */
  const photoZone = buildGardenPhotoZone(root, mobile);

  /* ---------------- 석등 ---------------- */
  const lanternBody = stoneLanternGeometry();
  owned.push(lanternBody);
  const lanternMaterial = surface("carved-stone-lanterns", 0xd2cebd, { vertexColors: true });
  materials.push(lanternMaterial);
  const lanterns = new THREE.InstancedMesh(lanternBody, lanternMaterial, GARDEN_LANTERNS.length);
  lanterns.name = "garden-stone-lanterns";
  const windowMaterial = new THREE.MeshBasicMaterial({ color: 0x2a2622, toneMapped: false });
  materials.push(windowMaterial);
  const windowGeometry = new THREE.BoxGeometry(0.27, 0.26, 0.27);
  owned.push(windowGeometry);
  const windows = new THREE.InstancedMesh(windowGeometry, windowMaterial, GARDEN_LANTERNS.length);
  windows.name = "garden-lantern-windows";
  GARDEN_LANTERNS.forEach((site, index) => {
    transform.position.set(site.x, site.y, site.z); transform.rotation.set(0, site.yaw, 0); transform.scale.setScalar(1.1);
    transform.updateMatrix(); lanterns.setMatrixAt(index, transform.matrix);
    transform.position.y = site.y + 0.83 * 1.1; transform.updateMatrix(); windows.setMatrixAt(index, transform.matrix);
  });
  for (const mesh of [lanterns, windows]) { mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); mesh.layers.enable(2); root.add(mesh); }

  /* ---------------- 밤의 글로우 (석등 + 정자 등롱 + 샹들리에 + 뒷벽 등) ---------------- */
  const glowSites: { x: number; y: number; z: number; size: number }[] = [
    ...HALL_TIERS.flatMap(tier => HALL_SEAT_LX.map(lx => ({
      x: HALL.x + lx + Math.sign(lx) * .5, y: tier.y + 1.12, z: HALL.glassZ + (tier.from + tier.to) / 2 - 1.05, size: 1.36,
    }))),
    ...GARDEN_LANTERNS.map((site) => ({ x: site.x, y: site.y + 0.83 * 1.1, z: site.z, size: 1.7 })),
    ...[-1.9, 1.9].map((lx) => { const w = gardenPavilionWorld(island, lx, 2.3); return { x: w.x, y: island.floorY + PAVILION_POST_HEIGHT - 0.5, z: w.z, size: 2.0 }; }),
    ...[-6, 6].map((lx) => ({ x: HALL.x + lx, y: eaveY - 4.3, z: HALL.glassZ + 8.2, size: 4.2 })),
    ...[0, 1, 2, 3, 4].map((i) => ({ x: HALL.x - 10 + i * 5 + 2.5, y: topTier + 3.4, z: HALL.backZ - 0.6, size: 2.2 })),
  ];
  const glowQuad = new THREE.PlaneGeometry(1, 1);
  owned.push(glowQuad);
  const glowGeometry = new THREE.InstancedBufferGeometry();
  glowGeometry.setAttribute("position", glowQuad.getAttribute("position"));
  glowGeometry.setAttribute("uv", glowQuad.getAttribute("uv"));
  glowGeometry.setIndex(glowQuad.getIndex());
  glowGeometry.instanceCount = glowSites.length;
  const glowPlacement = new Float32Array(glowSites.length * 4), glowSeeds = new Float32Array(glowSites.length * 2);
  glowSites.forEach((site, i) => { glowPlacement.set([site.x, site.y, site.z, site.size], i * 4); glowSeeds.set([(i * 0.173) % 1, 0], i * 2); });
  glowGeometry.setAttribute("aGlow", new THREE.InstancedBufferAttribute(glowPlacement, 4));
  glowGeometry.setAttribute("aGlowSeed", new THREE.InstancedBufferAttribute(glowSeeds, 2));
  glowGeometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 5, 40), 90);
  owned.push(glowGeometry);
  const time = { value: 0 }, night = { value: 0 };
  const glowMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: time, uNight: night, uGlowColor: { value: srgb(0xffa960) } },
    vertexShader: BAMBOO_GLOW_VERT, fragmentShader: BAMBOO_GLOW_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  materials.push(glowMaterial);
  const glow = new THREE.Mesh(glowGeometry, glowMaterial);
  glow.name = "garden-glow"; glow.renderOrder = 5; glow.visible = false; glow.layers.enable(2);
  root.add(glow);

  /* ---------------- 재질별 병합 ---------------- */
  const groups = new Map<THREE.Material, THREE.BufferGeometry[]>();
  // Pack the substitute seating at the end of each material batch. Once
  // the GLB is ready its draw range can be trimmed without rebuilding the hall.
  const chairVertices = new Map<THREE.Material, number>();
  for (const { material, geometry } of fallbackChairs) {
    const count = geometry.index?.count ?? geometry.getAttribute("position").count;
    chairVertices.set(material, (chairVertices.get(material) ?? 0) + count);
  }
  parts.push(...fallbackChairs);
  const chairRanges = new Map<THREE.BufferGeometry, number>();
  for (const part of parts) {
    if (!groups.has(part.material)) groups.set(part.material, []);
    groups.get(part.material)!.push(part.geometry.index ? part.geometry.toNonIndexed() : part.geometry);
  }
  const merged: THREE.BufferGeometry[] = [];
  for (const [material, geometries] of groups) {
    const geometry = mergeGeometries(geometries, false)!;
    const tail = chairVertices.get(material);
    if (tail) chairRanges.set(geometry, geometry.getAttribute("position").count - tail);
    for (const piece of geometries) piece.dispose();
    merged.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `garden-${(material as THREE.Material & { name?: string }).name || "structure"}`;
    mesh.layers.enable(2);
    root.add(mesh);
  }
  for (const part of parts) part.geometry.dispose();

  const warm = new THREE.Color(0xffd19b), dim = new THREE.Color(0xe9e2d4), latticeDay = new THREE.Color(0xeee6d2), latticeNight = new THREE.Color(0xffe3b7);
  const crystalGlow = new THREE.Color(0xffd7a2);
  return {
    root,
    replaceHallChairs(material) {
      if (disposed) return;
      addHallBounce(material, .72);
      for (const [geometry, count] of chairRanges) geometry.setDrawRange(0, count);
    },
    applyDaylight(d, rain) {
      if (disposed) return;
      const lamps = THREE.MathUtils.clamp(d.lanterns, 0, 1);
      const indoor = Math.max(lamps, rain * 0.55);
      hallBounce.value = indoor;
      castle.setNight(lamps);
      photoZone.applyDaylight(lamps);
      night.value = indoor;
      glow.visible = indoor > 0.02;
      paper.color.copy(dim).lerp(warm, indoor);
      deskShade.emissive.copy(warm).multiplyScalar(indoor * 1.45);
      windowMaterial.color.setHex(0x2a2622).lerp(warm, lamps);
      latticeMat.color.copy(latticeDay).lerp(latticeNight, indoor);
      crystal.emissive.setHex(0x000000).lerp(crystalGlow, indoor * 0.25);
    },
    setTime(t) { time.value = t; },
    setQuality(low) { if (!disposed) beads.count = low ? Math.floor(beadSites.length / 2) : beadSites.length; },
    dispose() {
      if (disposed) return;
      disposed = true;
      photoZone.dispose();
      castle.dispose();
      beads.dispose(); lanterns.dispose(); windows.dispose();
      root.removeFromParent(); root.clear();
      for (const geometry of [...owned, ...merged]) geometry.dispose();
      for (const material of materials) material.dispose();
      tiles.dispose(); plaster.dispose(); lattice.dispose(); timber.dispose();
      (plaque.map as THREE.Texture | null)?.dispose();
    },
  };
}

export { WATER_Y, PAVILION_RISE };
