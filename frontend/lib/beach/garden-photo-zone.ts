import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { GARDEN_PHOTO_SITES, GARDEN_PHOTO_ZONE, GROUND_Y, LAKE } from "./garden-layout";

export interface GardenFestivalSite {
  angle: number; x: number; z: number; theme: "heart" | "moon" | "flower" | "orbit";
}

/** One circle runs through the original SOROW arch and every photo platform. */
export const GARDEN_FESTIVAL_RADIUS = GARDEN_PHOTO_ZONE.festivalRadius;

/** Open towards the lake with room behind the subjects for the mountain panorama. */
export const SPRING_PHOTO_COURTS = [
  { model: "moon-gate", sector: 16, scale: 4.4 },
  { model: "flower-cart", sector: 18, scale: 2.6 },
].map(({ model, sector, scale }) => {
  const angle = sector * Math.PI / 10, radius = GARDEN_FESTIVAL_RADIUS - .65;
  return { model, scale, x: LAKE.x + Math.cos(angle) * radius, z: LAKE.z + Math.sin(angle) * radius, yaw: -Math.PI / 2 - angle };
});

/** The lake and the walkable circle share a centre. Keep the castle and the
 * original south court as the two anchors of a continuous perimeter exhibition. */
export function gardenFestivalSites(): GardenFestivalSite[] {
  const themes = ["heart", "moon", "flower", "orbit"] as const;
  return GARDEN_PHOTO_SITES.map((site, index) => ({ ...site, theme: themes[index % themes.length] }));
}

/** Six merged meshes for the luminous sculptures, paving and captions.
 * The Noël village renders the shared firs, stars, fairy lights and tree pools. */
export function buildGardenPhotoZone(parent: THREE.Object3D, mobile: boolean) {
  const root = new THREE.Group();
  root.name = "garden-photo-zone";
  parent.add(root);
  const geometries: THREE.BufferGeometry[] = [], materials: THREE.Material[] = [];
  const tubes: THREE.BufferGeometry[] = [], halos: THREE.BufferGeometry[] = [];
  const bases: THREE.BufferGeometry[] = [], frames: THREE.BufferGeometry[] = [], spills: THREE.BufferGeometry[] = [];
  const letteringPieces: THREE.BufferGeometry[] = [];
  const cream = 0xffe7b3, pink = 0xff94bd, lavender = 0xb8a5ff, teal = 0x8ee4d8;
  const rearZ = GARDEN_PHOTO_ZONE.archZ;
  const colorize = (geometry: THREE.BufferGeometry, hex: number) => {
    const color = new THREE.Color(hex), count = geometry.getAttribute("position").count;
    const data = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) color.toArray(data, i * 3);
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(data, 3));
    return geometry;
  };
  const push = (list: THREE.BufferGeometry[], geometry: THREE.BufferGeometry, x: number, y: number, z: number) => {
    geometry.translate(x, GROUND_Y + y, z); list.push(geometry);
  };
  const tube = (points: THREE.Vector3[], hex: number, radius = 0.035, closed = false, detail?: number, withHalo = true) => {
    const curve = new THREE.CatmullRomCurve3(points, closed, "centripetal");
    const segments = detail ?? Math.max(12, Math.min(mobile ? 72 : 100, points.length * 2));
    for (const [list, r] of (withHalo ? [[tubes, radius], [halos, radius * 3.5]] : [[tubes, radius]]) as [THREE.BufferGeometry[], number][]) {
      list.push(colorize(new THREE.TubeGeometry(curve, segments, r, detail ? (list === halos ? 3 : 4) : 5, closed), hex));
    }
  };
  const line = (points: number[][], hex: number, radius = 0.035, closed = false) =>
    tube(points.map(([x, y, z]) => new THREE.Vector3(x, GROUND_Y + y, z)), hex, radius, closed);
  const loop = (x: number, y: number, z: number, r: number, hex: number, shape: (a: number) => [number, number], count = 48) => {
    const points = Array.from({ length: count }, (_, i) => {
      const [px, py] = shape(i / count * Math.PI * 2);
      return [x + px * r, y + py * r, z];
    });
    line(points, hex, 0.038, true);
  };
  const plinth = (x: number, z: number, radius: number) => {
    // Flush stone inlays: visitors can pose inside the sculptures without sinking into a step.
    push(bases, new THREE.CylinderGeometry(radius, radius + 0.12, 0.16, 24), x, -0.068, z);
  };
  const spill = (x: number, z: number, size: number, hex: number) => {
    const geometry = new THREE.PlaneGeometry(size, size);
    geometry.rotateX(-Math.PI / 2);
    push(spills, colorize(geometry, hex), x, 0.025, z);
  };
  const star = (x: number, y: number, z: number, radius: number, hex: number) => {
    const points = Array.from({ length: 8 }, (_, i) => {
      const a = Math.PI / 2 + i * Math.PI / 4, r = radius * (i % 2 ? 0.25 : 1);
      return [x + Math.cos(a) * r, y + Math.sin(a) * r, z];
    });
    line(points, hex, 0.022, true);
  };
  const signPiece = (width: number, height: number, x: number, y: number, z: number, yaw: number, row: number) => {
    const geometry = new THREE.PlaneGeometry(width, height), uv = geometry.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setY(i, row === 0 ? 0.5 + uv.getY(i) * 0.5 : 0.5 - row * 0.125 + uv.getY(i) * 0.125);
    geometry.rotateY(yaw); geometry.translate(x, GROUND_Y + y, z); letteringPieces.push(geometry);
  };

  // Low stone paving follows the open photo court; its top stays at the ground plane.
  const pavement = new THREE.CircleGeometry(1, 64);
  pavement.rotateX(-Math.PI / 2); pavement.scale(GARDEN_PHOTO_ZONE.rx, 1, GARDEN_PHOTO_ZONE.rz);
  push(bases, pavement, GARDEN_PHOTO_ZONE.x, 0.008, GARDEN_PHOTO_ZONE.z);

  // A high, slender canopy carries lettering, with no wall behind or below it.
  for (const side of [-1, 1]) {
    const post = new THREE.CylinderGeometry(0.048, 0.065, 5.15, 8);
    push(frames, post, side * 5.3, 2.575, rearZ);
    line([[side * 5.3, 0.22, rearZ], [side * 5.3, 4.7, rearZ], [side * 4.7, 5.3, rearZ], [side * 2.65, 5.65, rearZ], [0, 5.8, rearZ]], side < 0 ? lavender : pink, 0.027);
    plinth(side * 5.3, rearZ, 0.3);
  }
  for (const [x, y, size] of [[-3.8, 5.55, 0.22], [3.8, 5.55, 0.22], [0, 6.12, 0.27]]) star(x, y, rearZ, size, cream);

  // Crescent and orbiting stars on one side; a heart and luminous flowers on the other.
  const entranceZ = (x: number) => LAKE.z - Math.sqrt(GARDEN_FESTIVAL_RADIUS * GARDEN_FESTIVAL_RADIUS - (x - LAKE.x) * (x - LAKE.x));
  const moonZ = entranceZ(-7.55), heartZ = entranceZ(7.35);
  plinth(-7.55, moonZ, 1.55);
  const moon: number[][] = [];
  for (let i = 0; i <= 42; i++) {
    const a = 0.8 + i / 42 * (Math.PI * 2 - 1.6);
    moon.push([-7.7 + Math.cos(a) * 1.65, 2.15 + Math.sin(a) * 1.65, moonZ]);
  }
  const tipX = Math.cos(0.8) * 1.65, tipY = Math.sin(0.8) * 1.65;
  for (let i = 1; i < 25; i++) {
    const t = i / 25;
    moon.push([-7.7 + tipX - Math.sin(t * Math.PI) * 1.32, 2.15 - tipY + 2 * tipY * t, moonZ]);
  }
  line(moon, cream, 0.055, true);
  star(-6.45, 3.65, moonZ, 0.3, lavender);
  star(-6.15, 2.7, moonZ, 0.2, teal);
  star(-8.85, 4.25, moonZ, 0.23, pink);
  spill(-7.55, moonZ, 5.8, cream);

  plinth(7.35, heartZ, 1.55);
  loop(7.35, 2.22, heartZ, 1.55, pink, a => [Math.pow(Math.sin(a), 3), (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16]);
  star(9.12, 3.4, heartZ, 0.32, cream);
  star(5.75, 3.7, heartZ, 0.21, lavender);
  spill(7.35, heartZ, 5.7, pink);

  for (const [x, height, hex] of [[-10.3, 1.6, lavender], [10.35, 1.8, teal], [11.4, 1.1, pink]]) {
    const z = entranceZ(x);
    plinth(x, z, 0.5);
    line([[x, 0.23, z], [x + 0.08, height * 0.7, z], [x, height, z]], teal, 0.026);
    loop(x, height + 0.45, z, 0.7, hex, a => {
      const r = 0.7 + 0.23 * Math.cos(a * 5);
      return [r * Math.sin(a), r * Math.cos(a)];
    });
    loop(x, height + 0.45, z, 0.16, cream, a => [Math.cos(a), Math.sin(a)], 24);
    line([[x, height * 0.62, z], [x - 0.48, height * 0.7, z], [x - 0.32, height * 0.95, z], [x, height * 0.62, z]], teal, 0.022);
    spill(x, z, 3.6, hex);
  }

  // Each little scene faces the lawn. A generous gap between scenes leaves room
  // for portraits, lake views and the existing path/bench approaches.
  const sites = gardenFestivalSites();
  const themeColors = { heart: pink, moon: cream, flower: teal, orbit: lavender };
  const themeRows = { heart: 1, moon: 2, flower: 3, orbit: 4 };
  for (const site of sites) {
    const c = Math.cos(site.angle), s = Math.sin(site.angle), accent = themeColors[site.theme];
    const at = (u: number, y: number, v = 0) => new THREE.Vector3(site.x + s * u - c * v, GROUND_Y + y, site.z - c * u - s * v);
    const stroke = (points: number[][], hex: number, radius = .035, closed = false, detail = 28, withHalo = true) =>
      tube(points.map(([u, y, v = 0]) => at(u, y, v)), hex, radius, closed, detail, withHalo);
    const shape = (u: number, y: number, radius: number, hex: number, form: (a: number) => [number, number], count = 40) =>
      stroke(Array.from({ length: count }, (_, i) => { const [x, z] = form(i / count * Math.PI * 2); return [u + x * radius, y + z * radius, 0]; }), hex, .042, true, radius < .3 ? 16 : 32);
    const sparkle = (u: number, y: number, radius: number, hex: number) => {
      const points = Array.from({ length: 8 }, (_, i) => {
        const a = Math.PI / 2 + i * Math.PI / 4, r = radius * (i % 2 ? .24 : 1);
        return [u + Math.cos(a) * r, y + Math.sin(a) * r, -.02];
      });
      stroke(points, hex, .027, true, 12);
    };
    const ground = at(0, 0, 0);
    push(bases, new THREE.CylinderGeometry(1.7, 1.8, .12, 24), ground.x, -.048, ground.z);
    spill(ground.x, ground.z, 5.6, accent);

    if (site.theme === "heart") {
      shape(0, 2.2, 1.65, pink, a => [Math.pow(Math.sin(a), 3), (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16]);
      sparkle(-1.9, 3.4, .24, cream); sparkle(1.82, 2.9, .34, lavender);
      stroke([[-1.55, .18], [-1.55, .5], [-1.25, .76]], cream, .025, false, 8);
      stroke([[1.55, .18], [1.55, .5], [1.25, .76]], cream, .025, false, 8);
    } else if (site.theme === "moon") {
      const points: number[][] = [];
      for (let i = 0; i <= 32; i++) {
        const a = .75 + i / 32 * (Math.PI * 2 - 1.5);
        points.push([Math.cos(a) * 1.55 - .2, 2.08 + Math.sin(a) * 1.55]);
      }
      const tipX = Math.cos(.75) * 1.55 - .2, tipY = Math.sin(.75) * 1.55;
      for (let i = 1; i < 20; i++) {
        const t = i / 20; points.push([tipX - Math.sin(t * Math.PI) * 1.28, 2.08 - tipY + 2 * tipY * t]);
      }
      stroke(points, cream, .056, true, 48);
      sparkle(1.45, 3.25, .4, lavender); sparkle(1.95, 2.35, .23, teal); sparkle(-1.72, 3.92, .23, pink);
    } else if (site.theme === "flower") {
      for (const [u, height, radius, hex] of [[-.95, 1.55, .65, pink], [.25, 2.8, .83, teal], [1.2, 1.98, .6, lavender]]) {
        stroke([[u, .12], [u - .1, height * .55], [u, height]], teal, .027, false, 8);
        shape(u, height, radius, hex, a => { const r = .8 + .22 * Math.cos(a * 5); return [r * Math.sin(a), r * Math.cos(a)]; });
        shape(u, height, .17, cream, a => [Math.cos(a), Math.sin(a)], 20);
        stroke([[u, height * .4], [u - .48, height * .48], [u - .45, height * .65], [u, height * .4]], teal, .024, true, 10);
      }
    } else {
      shape(0, 2.15, 1.62, lavender, a => [Math.cos(a), Math.sin(a)]);
      stroke(Array.from({ length: 40 }, (_, i) => {
        const a = i / 40 * Math.PI * 2; return [Math.cos(a) * 2.05, 2.15 + Math.sin(a) * .65 + Math.cos(a) * .45, Math.sin(a) * .28];
      }), teal, .027, true, 32);
      sparkle(-1.62, 2.95, .26, cream); sparkle(.72, 3.58, .34, pink); sparkle(1.48, 1.45, .2, cream);
    }
    const signPosition = at(0, 4.45, 0);
    signPiece(3.7, .46, signPosition.x, signPosition.y - GROUND_Y, signPosition.z, -Math.PI / 2 - site.angle, themeRows[site.theme]);
  }
  root.userData.festivalSites = sites;

  const core = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  core.name = "photo-neon-core";
  const halo = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  halo.name = "photo-neon-halo";
  const stone = new THREE.MeshStandardMaterial({ color: 0xc8c4be, roughness: 0.68, metalness: 0.08 });
  stone.name = "photo-limestone";
  const brass = new THREE.MeshStandardMaterial({ color: 0xa39677, roughness: 0.4, metalness: 0.5 });
  brass.name = "photo-champagne-metal";
  const wash = new THREE.ShaderMaterial({
    uniforms: { uNight: { value: 0 } }, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: "varying vec2 vUv; varying vec3 vColor; void main(){vUv=uv;vColor=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: "varying vec2 vUv; varying vec3 vColor; uniform float uNight; void main(){float r=length((vUv-.5)*2.);float a=pow(max(0.,1.-r),2.)*.23*uNight;gl_FragColor=vec4(vColor,a);}",
  });
  wash.name = "photo-light-pools";
  const merge = (pieces: THREE.BufferGeometry[], material: THREE.Material) => {
    const flat = pieces.map(p => p.index ? p.toNonIndexed() : p);
    const geometry = mergeGeometries(flat, false)!;
    for (const part of new Set([...pieces, ...flat])) part.dispose();
    geometries.push(geometry); materials.push(material);
    const mesh = new THREE.Mesh(geometry, material); mesh.name = material.name; mesh.layers.enable(2);
    if (material.transparent) mesh.renderOrder = 4;
    root.add(mesh);
  };
  merge(bases, stone); merge(frames, brass); merge(tubes, core); merge(halos, halo); merge(spills, wash);

  const texture = photoSignTexture(mobile);
  const sign = new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.02, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  sign.name = "photo-neon-lettering"; materials.push(sign);
  signPiece(9.6, 2.4, 0, 4.4, rearZ + .03, 0, 0);
  const signGeometry = mergeGeometries(letteringPieces, false)!; geometries.push(signGeometry);
  for (const piece of letteringPieces) piece.dispose();
  const lettering = new THREE.Mesh(signGeometry, sign);
  lettering.name = "garden-photo-sign"; lettering.layers.enable(2); root.add(lettering);
  let disposed = false;
  return {
    root,
    applyDaylight(lanterns: number) {
      const night = THREE.MathUtils.clamp(Number.isFinite(lanterns) ? lanterns : 0, 0, 1);
      core.color.setScalar(0.58 + night * 0.42);
      halo.opacity = night * 0.14;
      wash.uniforms.uNight.value = night;
      sign.color.setScalar(0.66 + night * 0.34);
      stone.emissive.setHex(0xb0a59a).multiplyScalar(night * .18);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent(); root.clear();
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      texture.dispose();
    },
  };
}


function photoSignTexture(mobile: boolean): THREE.Texture {
  if (typeof document === "undefined") return new THREE.Texture();
  const canvas = document.createElement("canvas");
  canvas.width = mobile ? 1024 : 1536; canvas.height = canvas.width / 2;
  const ctx = canvas.getContext("2d")!, scale = canvas.width / 1024;
  ctx.scale(scale, scale); ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.shadowColor = "#ffc3db"; ctx.shadowBlur = 12;
  ctx.fillStyle = "#fff1d8"; ctx.font = "300 116px Georgia, serif";
  const word = "SOROW", spacing = 15;
  const widths = [...word].map(letter => ctx.measureText(letter).width);
  let x = 512 - (widths.reduce((a, b) => a + b, 0) + spacing * (word.length - 1)) / 2;
  for (let i = 0; i < word.length; i++) { ctx.fillText(word[i], x + widths[i] / 2, 94); x += widths[i] + spacing; }
  ctx.shadowBlur = 7; ctx.fillStyle = "#dfcbff"; ctx.font = "500 27px Arial, sans-serif";
  ctx.fillText("N I G H T   G A R D E N", 512, 174);
  ctx.shadowBlur = 3; ctx.fillStyle = "#fae9d8"; ctx.font = "18px 'Malgun Gothic', sans-serif";
  ctx.fillText("우리의 밤이 빛나는 곳", 512, 220);
  ctx.font = "500 27px Arial, sans-serif"; ctx.shadowBlur = 8;
  for (const [index, label] of ["L O V E   I N   B L O O M", "M O O N L I T   W I S H E S", "F L O W E R   D R E A M S", "U N D E R   T H E   S T A R S"].entries()) {
    ctx.fillStyle = ["#ffc4dc", "#ffedc3", "#b2f8e8", "#dacdff"][index];
    ctx.fillText(label, 512, 288 + index * 64);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
  return texture;
}
