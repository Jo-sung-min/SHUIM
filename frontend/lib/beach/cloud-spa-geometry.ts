import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createShelterPillowGeometry } from "./shelter-textiles";
import { buildLoungeRoof, createLoungeHearth } from "./cloud-spa-lounge";
import { CLOUD_SPA_CHANNEL, CLOUD_SPA_CHANNELS, CLOUD_SPA_POOLS, CLOUD_SPA_RESORT, CLOUD_SPA_SEATS, CLOUD_SPA_TERRACE,
  cloudSpaChannelPoint, cloudSpaFloorHeight, cloudSpaGroundHeight, cloudSpaIslandRange, cloudSpaIslandSpan, cloudSpaWaterDepth } from "./cloud-spa-layout";
import { type CloudSpaCottonUniforms, createCloudSpaCottonMaterial } from "./cloud-spa-materials";

export interface CloudSpaOutlinePoint { x: number; y: number; z: number }
export interface CloudSpaGround { geometry: THREE.BufferGeometry; outline: readonly CloudSpaOutlinePoint[] }

/** Find the single height discontinuity inside a short probe interval. */
function locateWall(a: number, b: number, z: number): number {
  let ha = cloudSpaGroundHeight(a, z), hb = cloudSpaGroundHeight(b, z);
  for (let i = 0; i < 14; i++) {
    const mid = (a + b) / 2, hm = cloudSpaGroundHeight(mid, z);
    if (Math.abs(hm - ha) > Math.abs(hb - hm)) { b = mid; hb = hm; } else { a = mid; ha = hm; }
  }
  return (a + b) / 2;
}

/** The walkable cloud top as one height field. Each row spans exactly the island, and every terrace wall gets a doubled vertex so it stands straight. */
export function buildCloudSpaGround(mobile: boolean): CloudSpaGround {
  const rows = mobile ? 300 : 470, spacing = mobile ? .6 : .42, probe = .15, range = cloudSpaIslandRange();
  const positions: number[] = [], depths: number[] = [], indices: number[] = [], left: CloudSpaOutlinePoint[] = [], right: CloudSpaOutlinePoint[] = [];
  const xOf = (index: number) => positions[index * 3];
  let previous: number[] | null = null;
  for (let r = 0; r <= rows; r++) {
    const z = range.minZ + (range.maxZ - range.minZ) * r / rows, span = cloudSpaIslandSpan(z);
    if (!span) continue;
    const [x0, x1] = span, width = x1 - x0, columns = Math.max(2, Math.ceil(width / spacing));
    const walls: number[] = [];
    let a = x0, ha = cloudSpaGroundHeight(a, z);
    for (let b = x0 + probe; b < x1 + probe; b += probe) {
      const xb = Math.min(b, x1), hb = cloudSpaGroundHeight(xb, z);
      if (Math.abs(hb - ha) > .2) walls.push(locateWall(a, xb, z));
      a = xb; ha = hb;
      if (xb >= x1) break;
    }
    const xs: number[] = [];
    for (let c = 0; c <= columns; c++) {
      const x = x0 + width * c / columns;
      if (!walls.some(w => Math.abs(w - x) < 2e-3)) xs.push(x);
    }
    for (const w of walls) xs.push(Math.max(x0, w - 5e-4), Math.min(x1, w + 5e-4));
    xs.sort((p, q) => p - q);
    const row: number[] = [];
    for (const x of xs) {
      const y = cloudSpaGroundHeight(x, z);
      row.push(positions.length / 3); positions.push(x, y, z); depths.push(cloudSpaWaterDepth(x, z, y));
    }
    left.push({ x: x0, y: positions[row[0] * 3 + 1], z }); right.push({ x: x1, y: positions[row[row.length - 1] * 3 + 1], z });
    if (previous) {
      // Zip two rows of differing column counts, always advancing the vertex with the smaller x.
      let i = 0, j = 0;
      while (i < previous.length - 1 || j < row.length - 1) {
        const advanceA = j >= row.length - 1 || (i < previous.length - 1 && xOf(previous[i + 1]) <= xOf(row[j + 1]));
        if (advanceA) { indices.push(previous[i], row[j], previous[i + 1]); i++; }
        else { indices.push(previous[i], row[j], row[j + 1]); j++; }
      }
    }
    previous = row;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aDepth", new THREE.Float32BufferAttribute(depths, 1));
  geometry.setIndex(indices); geometry.computeVertexNormals(); geometry.name = "cloud-spa-terraced-cotton-top";
  return { geometry, outline: [...left, ...right.reverse()] };
}

export interface CloudSpaFixture {
  model: "cloud-sofa" | "cedar-light" | "tassel-pendant" | "pine-island" | "tea-ritual";
  x: number; y: number; z: number; yaw: number; size: number;
}

export interface CloudSpaScenery {
  fixtures: readonly CloudSpaFixture[];
  root: THREE.Group; lanterns: readonly THREE.Vector3[]; hearthLight: THREE.Vector3;
  applyNight(amount: number): void; dispose(): void;
}

/** Cotton shell beneath the terraces, rill tread slabs, lanterns, seats and the storm-cloud resort. */
export function buildCloudSpaScenery(parent: THREE.Object3D, textures: { wood: THREE.Texture; cotton: THREE.Texture; surface: THREE.Texture; mural: THREE.Texture }, mobile: boolean,
  outline: readonly CloudSpaOutlinePoint[], cotton: CloudSpaCottonUniforms): CloudSpaScenery {
  const root = new THREE.Group(); root.name = "cloud-spa-scenery"; parent.add(root);
  const fixtures: CloudSpaFixture[] = [];
  const owned: THREE.BufferGeometry[] = [], materials: THREE.Material[] = [], lanterns: THREE.Vector3[] = [];
  const standard = (name: string, color: number, options: THREE.MeshStandardMaterialParameters = {}) => {
    const material = new THREE.MeshStandardMaterial({ color, roughness: .92, ...options, fog: false }); material.name = name; materials.push(material); return material;
  };
  const cloud = createCloudSpaCottonMaterial("cloud", textures.surface, cotton); materials.push(cloud);
  const marble = standard("cloud-spa-travertine", 0xe8ebe7, { roughness: .6 });
  const ivory = standard("cloud-spa-limestone", 0xf1ce9a, { map: textures.cotton, emissive: 0xc67d38, emissiveIntensity: .18 });
  const wood = standard("cloud-spa-oak", 0xffd59a, { map: textures.wood, emissiveMap: textures.wood, emissive: 0xffa357, emissiveIntensity: .45, roughness: .58 });
  const brass = standard("cloud-spa-brass", 0xf1bd68, { roughness: .38, metalness: .56, emissive: 0xad5722, emissiveIntensity: .3 });
  const tile = standard("cloud-spa-roof-tiles", 0x42495b, { roughness: .47 });
  const amber = standard("cloud-spa-lantern-glass", 0xffad52, { emissive: 0xff8d31, emissiveIntensity: 1.1, roughness: .5 });
  // Keep a seat at the exact avatar height even if a model fails to load.
  const sofa = standard("cloud-spa-seat-fallback", 0xebe4d7, { map: textures.cotton });
  const lamp = standard("cloud-spa-light-fallback", 0xffe4b4, { emissive: 0xffbe6a, emissiveIntensity: .7 });
  const pendant = standard("cloud-spa-pendant-fallback", 0xffe4b4, { emissive: 0xffbe6a, emissiveIntensity: .7 });
  const plaster = standard("cloud-spa-plaster", 0xc48556, { map: textures.cotton, emissive: 0xaa4920, emissiveIntensity: .32 });
  const rug = standard("cloud-spa-rug", 0xffce89, { vertexColors: true, map: textures.cotton });
  const mural = new THREE.MeshBasicMaterial({ map: textures.mural, fog: false, toneMapped: false });
  mural.name = "cloud-spa-moon-window";
  const hearth = createLoungeHearth(cotton.uTime);
  materials.push(mural, hearth);
  const screen = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  screen.name = "cloud-spa-lit-paper"; materials.push(screen);
  const glass = new THREE.MeshBasicMaterial({ color: 0xdce7eb, transparent: true, opacity: .026, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false });
  glass.name = "cloud-spa-clear-windows"; materials.push(glass);
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const sphere = new THREE.SphereGeometry(1, mobile ? 12 : 20, mobile ? 8 : 14), box = new THREE.BoxGeometry(1, 1, 1);
  const soft = new RoundedBoxGeometry(1, 1, 1, 2, .12), cylinder = new THREE.CylinderGeometry(1, 1, 1, 16);
  const pillow = createShelterPillowGeometry(); pillow.deleteAttribute("color");
  const plane = new THREE.PlaneGeometry(1, 1);
  const matrix = new THREE.Matrix4(), quaternion = new THREE.Quaternion(), euler = new THREE.Euler();
  let detailZ = 0;
  const place = (material: THREE.Material, geometry: THREE.BufferGeometry, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0) => {
    const piece = geometry.clone(); matrix.compose(new THREE.Vector3(x, y, z + detailZ), quaternion.setFromEuler(euler.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    piece.applyMatrix4(matrix);
    if (!batches.has(material)) batches.set(material, []); batches.get(material)!.push(piece);
  };
  // Anchors are shared by the models, the water's reflections and the point lights.
  const fixture = (model: CloudSpaFixture["model"], x: number, y: number, z: number, size: number, yaw = 0) => {
    fixtures.push({ model, x, y, z: z + detailZ, size, yaw });
    if (model !== "cedar-light" && model !== "tassel-pendant") return;
    const hanging = model === "tassel-pendant";
    const cy = y + size * (hanging ? .60 : .395);
    lanterns.push(new THREE.Vector3(x, cy, z + detailZ));
    place(hanging ? pendant : lamp, cylinder, x, cy, z, size * .23, size * .8, size * .23);
  };
  // One tapered cotton body hangs beneath the whole scalloped outline, meeting the terrace top exactly along its edge.
  const shell = new THREE.BufferGeometry(), shellPositions: number[] = [], shellUvs: number[] = [], shellIndices: number[] = [], shellLayers = 10;
  const ring = outline.length, centreZ = (cloudSpaIslandRange().minZ + cloudSpaIslandRange().maxZ) / 2;
  for (let layer = 0; layer <= shellLayers; layer++) for (let i = 0; i < ring; i++) {
    const point = outline[i], t = layer / shellLayers, scale = 1 - t * .4;
    shellPositions.push(point.x * scale, point.y + (-27 - point.y) * t, centreZ + (point.z - centreZ) * scale); shellUvs.push(i / ring, t);
    if (layer < shellLayers) { const p = layer * ring + i, pNext = layer * ring + (i + 1) % ring, q = p + ring, qNext = pNext + ring; shellIndices.push(p, q, pNext, pNext, q, qNext); }
  }
  shell.setAttribute("position", new THREE.Float32BufferAttribute(shellPositions, 3)); shell.setAttribute("uv", new THREE.Float32BufferAttribute(shellUvs, 2)); shell.setIndex(shellIndices); shell.computeVertexNormals();
  batches.set(cloud, [shell]);
  // Beneath the lowest pool the city-facing lip curls inward so the view over its edge stays open.
  const lowest = CLOUD_SPA_POOLS[CLOUD_SPA_POOLS.length - 1], lipRadius = lowest.radius + CLOUD_SPA_TERRACE.lip + .01;
  const lip = new THREE.BufferGeometry(), lipPositions: number[] = [], lipUvs: number[] = [], lipIndices: number[] = [], lipSides = mobile ? 60 : 96;
  for (let ringIndex = 0; ringIndex <= 6; ringIndex++) for (let i = 0; i <= lipSides; i++) {
    const angle = Math.PI * .66 + i / lipSides * Math.PI * .68, t = ringIndex / 6, radius = lipRadius - t * 3.2;
    lipPositions.push(lowest.x + Math.sin(angle) * radius, lowest.deckY - .01 - t * 9.7, lowest.z + Math.cos(angle) * radius); lipUvs.push(i / lipSides, t);
    if (ringIndex < 6 && i < lipSides) { const a = ringIndex * (lipSides + 1) + i, c = a + lipSides + 1; lipIndices.push(a, c, a + 1, a + 1, c, c + 1); }
  }
  lip.setAttribute("position", new THREE.Float32BufferAttribute(lipPositions, 3)); lip.setAttribute("uv", new THREE.Float32BufferAttribute(lipUvs, 2)); lip.setIndex(lipIndices); lip.computeVertexNormals();
  batches.get(cloud)!.push(lip);
  // Keep the water and the skyline uninterrupted. The submerged ledges are the
  // physical seats shared with the server, not decorative furniture.
  for (const seat of CLOUD_SPA_SEATS) {
    if (seat.spotId !== "cloud-lounge") place(marble, sphere, seat.x, seat.avatarY - .52, seat.z, 1.24, .52, .95, 0, seat.yaw);
  }
  // Rill treads are real slabs resting on the hidden ramp, so the steps stay crisp whatever the terrain grid does.
  const { halfWidth, steps, rise, run, sill } = CLOUD_SPA_CHANNEL;
  for (const channel of CLOUD_SPA_CHANNELS) {
    const yaw = Math.atan2(channel.ux, channel.uz), top = channel.upper.deckY - sill;
    for (let k = 0; k < steps; k++) {
      const [x, z] = cloudSpaChannelPoint(channel, channel.lipEnd + (k + .5) * run, 0);
      place(marble, box, x, top - rise * (k + 1) - .3, z, halfWidth * 2 - .1, .6, run + .02, 0, yaw);
    }
    for (const side of [-1, 1]) {
      const [x, z] = cloudSpaChannelPoint(channel, channel.upper.radius - .06, side * (halfWidth + .54));
      const y = cloudSpaFloorHeight(x, z);
      place(marble, soft, x, y - .07, z, .94, .4, .84, 0, yaw);
      place(brass, box, x, y + .15, z, .75, .04, .7, 0, yaw);
      fixture("cedar-light", x, y + .17, z, .89, yaw);
    }
  }

  // The roof, facade and tea room share the same centreline as the walkable hall.
  const hall = CLOUD_SPA_RESORT, fy = hall.floorY;
  detailZ = hall.z - 101;
  const roofMaterials = { tile, wood, brass, light: amber };
  buildLoungeRoof(mobile, (kind, part) => {
    place(roofMaterials[kind], part, 0, hall.ceilingY, 101, 1, 1, 1);
    part.dispose();
  });
  for (const x of [-19, 19]) place(plaster, box, x, fy + 5.2, 101, .5, 10.4, 25);
  place(plaster, box, 0, fy + 5.2, 113.5, 38, 10.4, .5);
  // Bake the diffuse falloff of the light behind each paper screen into its
  // vertices. All the screens share one draw and require no extra point lights.
  const panel = new THREE.PlaneGeometry(1, 1, 18, 24);
  const uv = panel.getAttribute("uv"), paper: number[] = [];
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    const glow = Math.sin(Math.PI * u) ** .42 * Math.sin(Math.PI * v) ** .62;
    const falloff = glow * (.44 + .56 * Math.exp(-11 * (v - .34) ** 2));
    const fibre = 1 + .032 * Math.sin(i * 14.28);
    paper.push((.26 + 1.48 * falloff) * fibre, (.068 + .60 * falloff) * fibre, (.022 + .15 * falloff) * fibre);
  }
  panel.setAttribute("color", new THREE.Float32BufferAttribute(paper, 3));
  const shoji = (x: number, z: number, width: number, yaw: number) => {
    const dx = Math.cos(yaw), dz = -Math.sin(yaw);
    place(screen, panel, x, fy + 4.55, z, width, 6.9, 1, 0, yaw);
    const frameX = x - dz * .064, frameZ = z + dx * .064;
    for (let i = -3; i <= 3; i++) {
      const offset = width * i / 6;
      place(wood, box, frameX + dx * offset, fy + 4.55, frameZ + dz * offset, i % 3 ? .047 : .16, 7.1, .10, 0, yaw);
    }
    for (const h of [1.1, 1.55, 2, 5.9, 7.47, 8]) {
      place(wood, box, frameX, fy + h, frameZ, width + .18, h === 8 || h === 1.1 ? .19 : .06, .12, 0, yaw);
    }
  };
  // Deep timber soffits, fan rafters and warm recessed light wells.
  const ceiling = hall.ceilingY;
  place(wood, box, 0, ceiling + .1, 101, 39.1, .35, 26.2);
  for (let i = -21; i <= 21; i++) {
    const x = i * .97, lift = 1.95 * (x / 22) ** 4;
    place(wood, cylinder, x, ceiling - .27 + lift * .53, 87.34, .15, 3.55, .15, Math.PI / 2 + Math.atan(lift / 3.55));
    place(brass, cylinder, x, ceiling - .27 + lift, 85.6, .151, .09, .151, Math.PI / 2);
  }
  for (const x of [-17.95, -11.8, -5.1, 5.1, 11.8, 17.95]) {
    place(wood, box, x, ceiling - .36, 101, .42, .72, 25.2);
    place(amber, box, x, ceiling - .725, 101, .065, .016, 24.9);
  }
  for (const z of [89, 95, 101, 107, 113]) {
    place(wood, box, 0, ceiling - .58, z, 37.6, .62, .46);
    place(brass, box, 0, ceiling - .90, z, 37.6, .036, .35);
  }
  for (let i = -4; i <= 4; i++) {
    place(wood, box, i * 1.05, ceiling - .2, 101, .15, .35, 24);
  }
  // Light on both sides of the upper paper screens. The large lower windows
  // stay clear at eye height, including the entire width of the central opening.
  for (const x of [-15.5, -8.5, 0, 8.5, 15.5]) {
    const width = x === 0 ? 10 : 7;
    for (const sign of [-1, 1]) {
      place(screen, panel, x, fy + 8.51, 88.5 + sign * .14, width, 2.12, 1, 0, sign === -1 ? Math.PI : 0);
      for (let i = -4; i <= 4; i++) {
        place(wood, box, x + i * width / 8, fy + 8.51, 88.5 + sign * .2, i % 4 ? .065 : .17, 2.23, .11);
      }
      for (const h of [7.8, 9.19]) place(wood, box, x, fy + h, 88.5 + sign * .2, width, .066, .12);
    }
  }
  place(wood, box, 0, fy + 9.83, 88.5, 39, .72, .85);
  place(wood, box, 0, fy + 7.28, 88.5, 38.6, .48, .84);
  place(brass, box, 0, fy + 7.05, 88.5, 38.7, .085, .9);
  for (const side of [-1, 1]) {
    place(wood, box, side * 12, fy + .35, 88.5, 14, .7, .48);
    place(brass, box, side * 12, fy + .7, 88.5, 14, .085, .54);
    place(glass, plane, side * 12, fy + 3.87, 88.49, 13.7, 6.35, 1);
    for (const bay of [8.52, 15.43]) {
      for (const edge of [-1, 1]) {
        for (const offset of [2.28, 2.68]) place(wood, box, side * (bay + edge * offset), fy + 3.9, 88.45, .08, 6.39, .16);
        for (const h of [1.16, 1.59, 6.18, 6.58]) place(wood, box, side * (bay + edge * 2.78), fy + h, 88.45, 1.08, .08, .16);
      }
    }
    for (const offset of [5.17, 12, 18.83]) {
      const x = side * offset;
      place(wood, cylinder, x, fy + 3.64, 88.4, .31, 7.28, .31);
      place(ivory, cylinder, x, fy + .28, 88.4, .40, .56, .40);
      for (const h of [.59, 6.26, 6.49]) place(brass, cylinder, x, fy + h, 88.4, .35, .094, .35);
      for (let k = 0; k < 3; k++) place(wood, box, x, fy + 6.57 + k * .2, 88.4, 1.03 + k * .72, .21, .95 + k * .21);
    }
    const lampX = side * 5.84;
    place(wood, box, lampX, fy + 7.21, 87.6, .21, .28, 1.9);
    place(brass, cylinder, lampX - .072, fy + 6.48, 86.94, .028, 1.32, .028);
    fixture("tassel-pendant", lampX, fy + 3.44, 86.94, 2.4);
    shoji(side * 14.33, 113.12, 6.3, Math.PI);
    for (const offset of [-4.3, 4.3]) shoji(side * 18.56, 101 + offset, 8.43, -side * Math.PI / 2);
    place(wood, box, side * 18.52, fy + 8.65, 101, .38, .6, 24.5);
    place(wood, box, side * 18.52, fy + .38, 101, .38, .76, 24.5);
    place(sofa, soft, side * 10.7, fy + .16, 101, 2.05, .32, 6.65);
    place(sofa, soft, side * 11.42, fy + .95, 101, .46, 1.58, 6.55);
    for (const dz of [-3.12, 3.12]) place(sofa, soft, side * 10.7, fy + .74, 101 + dz, 2.03, .84, .38);
    for (const dz of [-2, 0, 2]) place(sofa, soft, side * 10.5, fy + .46, 101 + dz, 1.55, .28, 1.9);
    for (const dz of [-2, 2]) place(sofa, pillow, side * 11.12, fy + 1.13, 101 + dz, .84, .28, .72, 0, 0, side * Math.PI / 2);
    fixture("cloud-sofa", side * 10.58, fy + .064, 101, 6.64, -side * Math.PI / 2);
    // Short end tables complete each seating group. The long wall niche holds the pine.
    for (const dz of [-4.08, 4.08]) {
      const x = side * 10.68;
      place(wood, soft, x, fy + .395, 101 + dz, 1.50, .66, 1.18);
      place(brass, box, x, fy + .735, 101 + dz, 1.50, .035, 1.18);
      place(ivory, soft, x, fy + .796, 101 + dz, 1.55, .09, 1.23);
      fixture("cedar-light", x, fy + .841, 101 + dz, 1.08, -side * Math.PI / 2);
    }
    place(wood, box, side * 17.16, fy + .44, 101, 2.75, .88, 8.07);
    place(ivory, soft, side * 17.16, fy + .94, 101, 2.8, .12, 8.2);
    fixture("pine-island", side * 17.05, fy + 1, 101, 2.64, -side * Math.PI / 2);
    fixture("cedar-light", side * 17.05, fy + 1, 101 + side * 3, .95);
  }
  place(wood, box, 0, fy + 9.34, 113, 37.5, .32, .38);
  place(wood, box, 0, fy + .38, 113, 37.5, .76, .38);
  // Thin walnut floorboards and a brass-bound textile below the conversation area.
  place(wood, box, 0, fy - .02, 101, 37.6, .054, 25);
  const boards = standard("cloud-spa-walnut-floor", 0xffd498, { map: textures.wood, roughness: .42, vertexColors: true });
  const plank = new THREE.PlaneGeometry(37.6, .493, 72, 1);
  const boardPos = plank.getAttribute("position"), boardUv = plank.getAttribute("uv");
  for (let row = 0; row < 50; row++) {
    const z = 88.75 + row * .5, wash: number[] = [];
    for (let i = 0; i < boardPos.count; i++) {
      const x = Math.abs(boardPos.getX(i));
      // Bake broad pools of indirect light so they remain visible from the baths.
      const fire = Math.exp(-((z - 110) ** 2 + Math.max(x - 3, 0) ** 2) * .24);
      const paper = Math.exp(-Math.min(19 - x, 114 - z) * .35);
      const light = .75 + .08 * Math.sin(row * 8) + 1.6 * fire + 2.1 * paper;
      wash.push(light * 2, light * 1.36, light);
      boardUv.setXY(i, boardPos.getX(i) / 6 + row * .37, boardPos.getY(i) * .31 + row * .22);
    }
    plank.setAttribute("color", new THREE.Float32BufferAttribute(wash, 3));
    place(boards, plank, 0, fy + .014, z, 1, 1, 1, -Math.PI / 2);
  }
  plank.dispose();
  place(brass, soft, 0, fy + .025, 101, 25.13, .056, 10.33);
  // Soft contact shadows ground the table and both seating groups on the rug.
  // World-space distances keep the edge the same width on either axis.
  const weave = new THREE.PlaneGeometry(25, 10.2, 100, 48);
  const pos = weave.getAttribute("position"), threads: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = Math.abs(pos.getX(i)), z = Math.abs(pos.getY(i));
    const table = Math.hypot(Math.max(0, x - 2.19), Math.max(0, z - 1.35));
    const sofa = Math.hypot(Math.max(0, Math.abs(x - 10.6) - .95), Math.max(0, z - 4.55));
    const distance = Math.min(table, sofa);
    const shade = 1 - .77 * Math.exp(-distance * 2.2);
    const rim = Math.min(12.5 - x, 5.1 - z);
    const border = rim < .42 || (rim > .6 && rim < .82);
    const light = shade * (.62 + .65 * Math.exp(-.045 * (x ** 2 + z ** 2)) +
      .85 * Math.exp(-.3 * ((x - 10.68) ** 2 + (z - 4) ** 2)));
    threads.push(light * (border ? .46 : 1.48), light * (border ? .12 : 1.04), light * (border ? .075 : .86));
  }
  weave.setAttribute("color", new THREE.Float32BufferAttribute(threads, 3));
  place(rug, weave, 0, fy + .064, 101, 1, 1, 1, -Math.PI / 2); weave.dispose();
  place(wood, soft, 0, fy + .24, 101, 4.1, .4, 2.4);
  place(amber, box, 0, fy + .38, 101, 4.18, .04, 2.47);
  place(wood, soft, 0, fy + .62, 101, 4.6, .44, 2.9);
  place(brass, box, 0, fy + .82, 101, 4.64, .032, 2.94);
  place(ivory, soft, 0, fy + .9, 101, 4.7, .12, 3);
  const tray = (x: number, y: number, z: number, size: number, yaw: number) => {
    // The tray stands on four short feet. Shade the stone directly underneath.
    const shadow = new THREE.PlaneGeometry(size * 1.5, size, 20, 16);
    const uv = shadow.getAttribute("uv"), tones: number[] = [];
    for (let i = 0; i < uv.count; i++) {
      const r = Math.hypot(uv.getX(i) - .5, uv.getY(i) - .5);
      const shade = .32 + .68 * THREE.MathUtils.smoothstep(r, .13, .48);
      tones.push(shade, shade, shade);
    }
    shadow.setAttribute("color", new THREE.Float32BufferAttribute(tones, 3));
    shadow.rotateX(-Math.PI / 2);
    place(stoneTop, shadow, x, y + .002, z, 1, 1, 1, 0, yaw);
    shadow.dispose();
    fixture("tea-ritual", x, y, z, size, yaw);
  };
  const stoneTop = standard("cloud-spa-tea-stone", 0xf1ce9a, { vertexColors: true, roughness: .6, map: textures.cotton, emissive: 0xc67d38, emissiveIntensity: .18 });
  tray(0, fy + .96, 101, 2.35, Math.PI + .25);
  // A luminous landscape recessed into the slatted wall. The overlapping
  // walnut, brass and paper rings keep their depth when seen from the sofas.
  const moonY = fy + 5.92;
  place(screen, panel, 0, fy + 5.1, 113.16, 20, 8.5, 1, 0, Math.PI);
  for (let i = -25; i <= 25; i++) {
    place(wood, box, i * .4, fy + 5.1, 112.97, .30, 8.6, .24);
  }
  const disc = new THREE.CircleGeometry(1, 80);
  const moonFrame = new THREE.TorusGeometry(1, .031, 8, 80);
  place(mural, disc, 0, moonY, 112.69, 2.96, 2.96, 1, 0, Math.PI);
  place(brass, moonFrame, 0, moonY, 112.65, 2.98, 2.98, 2);
  place(wood, moonFrame, 0, moonY, 112.66, 3.13, 3.13, 6);
  place(amber, moonFrame, 0, moonY, 112.82, 3.23, 3.23, 2.5);
  for (const side of [-1, 1]) {
    place(wood, box, side * 10.25, fy + 4.78, 112.95, .39, 9.56, .54);
    place(brass, box, side * 10.25, fy + 4.78, 112.66, .053, 9.56, .04);
    for (const h of [2.96, 3.24, 7.74, 8.02]) place(wood, box, side * 5.02, fy + h, 112.8, 10, .1, .1);
  }
  panel.dispose(); disc.dispose(); moonFrame.dispose();
  // The recessed hearth fits the existing console footprint. A deep sill,
  // gilded surround and charred billets stand in front of the moving flame.
  place(wood, box, 0, fy + .44, 110.86, 12.85, .88, 1.49);
  place(ivory, box, 0, fy + .82, 110.81, 13.02, .18, 1.64);
  const hearthLight = new THREE.Vector3(0, fy + 1.55, 109.1 + detailZ);
  place(tile, box, 0, fy + 1.61, 110.98, 8.15, 1.52, 1.02);
  place(hearth, plane, 0, fy + 1.61, 110.46, 7.95, 1.45, 1, 0, Math.PI);
  for (let i = -6; i <= 6; i++) {
    const tilt = Math.sin(i * 4);
    place(tile, cylinder, i * .565, fy + 1.01, 110.32, .081, .68, .081, 0, .16 * tilt, Math.PI / 2 + .25 * tilt);
    place(tile, cylinder, i * .565, fy + .945, 110.19, .059, .57, .059, 0, 0, Math.PI / 2);
  }
  for (const side of [-1, 1]) {
    place(ivory, box, side * 5.23, fy + 1.63, 110.86, 2.39, 1.46, 1.48);
    place(brass, box, side * 4.04, fy + 1.63, 110.13, .085, 1.46, .14);
    for (let i = 0; i < 7; i++) place(wood, box, side * (4.31 + i * .33), fy + 1.63, 110.1, .19, 1.46, .14);
  }
  place(brass, box, 0, fy + 2.35, 110.8, 13, .08, 1.55);
  place(ivory, box, 0, fy + 2.47, 110.8, 13.2, .16, 1.7);
  for (const x of [-5.5, 5.5]) fixture("cedar-light", x, fy + 2.55, 110.8, 1.36);
  fixture("pine-island", -3.32, fy + 2.55, 110.8, 1.7, Math.PI);
  tray(3.32, fy + 2.55, 110.8, 1.31, Math.PI - .12);
  // Pendants hang from the ceiling above the tea table, clear of the entrance.
  for (const x of [-2.8, 0, 2.8]) {
    const height = x === 0 ? 2.12 : 1.76;
    const drop = x === 0 ? 2.55 : 3.97;
    place(brass, cylinder, x + .03 * height, hall.ceilingY - drop / 2, 101, .024, drop, .024);
    fixture("tassel-pendant", x, hall.ceilingY - drop - height, 101, height, Math.PI);
  }
  // Warm coves separate the clear indoor lounge from the storm-cloud shell above it.
  for (const side of [-1, 1]) place(amber, box, side * 18.5, hall.ceilingY - .12, 101, .10, .08, 24);
  place(amber, box, 0, hall.ceilingY - .12, 112.9, 37, .08, .1);
  for (const [material, pieces] of batches) {
    const normalized = pieces.map(piece => piece.index ? piece.toNonIndexed() : piece), geometry = mergeGeometries(normalized, false)!;
    for (const piece of new Set([...pieces, ...normalized])) piece.dispose();
    owned.push(geometry); const mesh = new THREE.Mesh(geometry, material); mesh.name = material.name; root.add(mesh);
    if (material === glass) mesh.renderOrder = 4;
    if (material === cloud) mesh.renderOrder = 1;
  }
  for (const geometry of [sphere, box, soft, cylinder, pillow, plane]) geometry.dispose();
  let disposed = false;
  return { root, lanterns, fixtures, hearthLight,
    applyNight(amount) {
      if (disposed) return;
      const value = THREE.MathUtils.clamp(amount, 0, 1);
      screen.color.setRGB(.65 + .35 * value, .74 + .26 * value, 1 - .16 * value);
      wood.emissiveIntensity = .12 + value * .30;
      plaster.emissiveIntensity = .065 + value * .24;
      amber.emissiveIntensity = .35 + value * .87;
      lamp.emissiveIntensity = pendant.emissiveIntensity = .35 + value * .85;
    },
    dispose() { if (disposed) return; disposed = true; root.removeFromParent(); root.clear(); owned.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); },
  };
}
