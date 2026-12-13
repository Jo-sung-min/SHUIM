import * as THREE from "three";
import { applyCozyLighting } from "./baikal-cozy";
import { BAIKAL_CABINS } from "./baikal-layout";
import type { BaikalUniforms } from "./baikal-materials";

// Both pieces use the same loom scale. The narrower foot-of-bed runner reverses the ground and border dyes.
const rugs = [
  { room: "warm", x: -20.45, z: 6.9, length: 8.7, left: 8, width: 720, border: 74 },
  { room: "refuge", x: -21.45, z: 6.05, length: 6.4, left: 752, width: 264, border: 34 },
] as const;

function weave(ctx: CanvasRenderingContext2D) {
  const navy = "#293e51", madder = "#a34736", amber = "#daa25c", flax = "#eed7af", sage = "#7a9e90", wine = "#652f35";
  let seed = 574;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  // Stair-stepped edges follow the weft, with smaller steps on the banding.
  function diamond(x: number, y: number, radius: number, color: string) {
    const step = radius / Math.ceil(radius / 6);
    ctx.fillStyle = color;
    for (let d = 0; d < radius - .1; d += step) {
      ctx.fillRect(x - radius + d, y + d, 2 * (radius - d), step + .5);
      ctx.fillRect(x - radius + d, y - d - step, 2 * (radius - d), step + .5);
    }
  }
  function rose(x: number, y: number, r: number, ground: string, dye: string) {
    diamond(x, y, r, amber);
    diamond(x, y, r * .92, ground);
    ctx.save();
    ctx.translate(x, y);
    for (let i = 0; i < 8; i++) {
      const h = r * (i % 2 ? .56 : .8);
      ctx.fillStyle = i % 2 ? sage : flax;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.lineTo(-r * .124, -h * .56); ctx.lineTo(0, -h); ctx.lineTo(r * .124, -h * .56);
      ctx.fill();
      ctx.rotate(Math.PI / 4);
    }
    ctx.restore();
    diamond(x, y, r * .24, dye);
    diamond(x, y, r * .115, amber);
  }
  for (const { room, width, left, border } of rugs) {
    const wide = room === "warm", ground = wide ? madder : navy, band = wide ? navy : madder;
    const cx = left + width / 2, cy = 512, height = 976;
    for (const [inset, color] of [[0, wine], [.055, flax], [.1, band], [.75, amber], [.81, wine], [.94, flax], [1, ground]] as const) {
      const d = border * inset;
      ctx.fillStyle = color;
      ctx.fillRect(left + d, 24 + d, width - d * 2, height - d * 2);
    }
    // Turn the diamond chain through each corner without duplicating a knot.
    for (let side = 0; side < 4; side++) {
      const w = (width - .86 * border) / 2, h = (height - .86 * border) / 2;
      const count = 2 * Math.round((side % 2 ? h : w) * 1.7 / border);
      for (let i = 0; i < count; i++) {
        const t = 2 * i / count - 1;
        const x = cx + w * (side % 2 ? 1 : t) * (side < 2 ? 1 : -1);
        const y = cy + h * (side % 2 ? t : -1) * (side < 2 ? 1 : -1);
        diamond(x, y, border * .24, i % 2 ? amber : flax);
        diamond(x, y, border * .12, i % 2 ? wine : sage);
      }
    }
    if (wide) {
      for (let j = -5; j <= 5; j++) for (let i = -3; i <= 3; i++) {
        const x = cx + i * 83, y = cy + j * 75;
        const dx = Math.abs(cx - x), dy = Math.abs(cy - y);
        if (dx + dy < 286 || Math.abs(dx - 161) + Math.abs(dy - 253) < 126 || dx + Math.abs(dy - 336) < 94) continue;
        diamond(x, y, 17, wine); diamond(x, y, 7, (i + j) % 2 ? amber : flax);
      }
      for (const side of [-1, 1]) {
        rose(cx, cy + side * 336, 65, wine, madder);
        for (const end of [-1, 1]) rose(cx + end * 161, cy + side * 253, 99, navy, madder);
      }
      diamond(cx, cy, 259, wine); diamond(cx, cy, 246, flax); diamond(cx, cy, 232, wine);
      rose(cx, cy, 209, navy, madder);
      for (const i of [-1, 1]) for (const j of [-1, 1]) {
        diamond(cx + 116 * i, cy + 44 * j, 10, amber);
        diamond(cx + 44 * i, cy + 116 * j, 10, amber);
      }
    } else {
      for (let j = -2; j <= 2; j++) rose(cx, cy + j * 175, 81, j % 2 ? wine : madder, navy);
    }
    ctx.lineWidth = 3;
    for (const side of [-1, 1]) for (let x = left + 3; x < left + width - 1; x += 5) {
      const y = cy + side * height / 2;
      ctx.strokeStyle = random() < .36 ? "#c59e74" : flax;
      ctx.beginPath(); ctx.moveTo(x, y - side);
      ctx.lineTo(x + 5 * random() - 2.5, y + side * (13 + random() * 9)); ctx.stroke();
    }
  }
  // Small changes of yarn tone run across a whole row of the cloth.
  ctx.globalCompositeOperation = "source-atop";
  for (let i = 0; i < 1024; i += 2) {
    ctx.fillStyle = `rgba(60,25,19,${.04 + random() * .18})`;
    ctx.fillRect(0, i, 1024, 1);
    ctx.fillStyle = "rgba(255,236,196,.065)";
    ctx.fillRect(i, 0, 1, 1024);
  }
}

/** One cloth atlas and a single draw. Leave the floor occlusion bake to the furnishings above it. */
export function buildBaikalKilims(parent: THREE.Object3D, shared: BaikalUniforms, mobile: boolean) {
  const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (!canvas) return { dispose() {} };
  canvas.width = canvas.height = mobile ? 512 : 1024;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { dispose() {} };
  ctx.scale(canvas.width / 1024, canvas.height / 1024);
  weave(ctx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = mobile ? 2 : 4;
  const material = applyCozyLighting(new THREE.MeshStandardMaterial({ map, roughness: 1, alphaTest: .35 }),
    shared, { fabric: true, count: mobile ? 8 : undefined });
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (const { room, x, z, left, width, length } of rugs) {
    const site = BAIKAL_CABINS.find(c => c.id === room)!;
    const base = positions.length / 3;
    for (const v of [0, 1]) for (const u of [0, 1]) {
      positions.push(site.offsetX + x + (u - .5) * width * length / 1024, site.floorY + .014, site.offsetZ + z + (v - .5) * length);
      uvs.push((left + u * width) / 1024, 1 - v);
    }
    indices.push(base, base + 2, base + 1, base + 2, base + 3, base + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "baikal-kilims";
  parent.add(mesh);
  return { dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose(); map.dispose(); } };
}
