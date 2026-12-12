import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { assetLoader, assetUrl } from "../assets";
import { GARDEN_HALL_SPOTS, GARDEN_POND_BENCHES, GARDEN_SEATS, GROUND_Y, HALL, HALL_BENCH_HEIGHT, WISTERIA_BENCH_ID } from "./garden-layout";
import { SPRING_PHOTO_COURTS } from "./garden-photo-zone";

interface Placement { x: number; y: number; z: number; yaw: number; scale: number }
type InstallChairs = (material: THREE.MeshStandardMaterial) => void;
type InstallDisplay = (geometry: THREE.BufferGeometry, material: THREE.MeshStandardMaterial) => void;
type Exhibit = { model: string; placements: Placement[]; ready?: () => void }
  | { model: string; locations: readonly { x: number; z: number }[]; install: InstallDisplay }
  | { model: "noel-boucle-chair"; replaceChairs: InstallChairs };

/** Stretch the upholstery above the cushion once for all four rows. Keep the
 * feet and seat fixed, with extra rake above the shoulders for the avatar's hair. */
function hallChairs(source: THREE.Mesh) {
  const seats = GARDEN_SEATS.filter(seat => GARDEN_HALL_SPOTS.includes(seat.spotId));
  const geometry = source.geometry;
  const positions = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const normal = new THREE.Vector3();
  for (let i = 0; i < positions.count; i++) {
    const y = positions.getY(i);
    if (y <= .4) continue;
    const rake = y > .56 ? .54 : 0;
    positions.setY(i, .4 + (y - .4) * 2.35);
    positions.setZ(i, positions.getZ(i) - Math.max(0, y - .56) * rake);
    // Transform the baked normals with the same profile, preserving UV seam shading.
    normal.fromBufferAttribute(normals, i);
    normal.y = (normal.y + rake * normal.z) / 2.35;
    normal.normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const batch = new THREE.InstancedMesh(geometry, source.material, seats.length);
  batch.name = "garden-boucle-chairs";
  batch.layers.enable(2);
  batch.receiveShadow = true;
  const pose = new THREE.Object3D();
  // Anchor the hips near the back of the cushion. Its centreline is offset
  // by the throw, and the front now supports the feet just shy of the desk.
  const origin = new THREE.Matrix4().makeTranslation(-.045, 0, 0);
  pose.scale.set(1.98, HALL_BENCH_HEIGHT / .38, 1.51);
  const cream = new THREE.Color(0xfff6e9), honey = new THREE.Color(0xffe5c6);
  for (const [i, seat] of seats.entries()) {
    pose.position.set(seat.x, seat.baseY, seat.z);
    pose.rotation.y = seat.yaw + Math.PI;
    pose.updateMatrix();
    batch.setMatrixAt(i, pose.matrix.multiply(origin));
    batch.setColorAt(i, GARDEN_HALL_SPOTS.indexOf(seat.spotId) % 2 ? honey : cream);
  }
  batch.computeBoundingSphere();
  return batch;
}

/** Stream one embedded-texture GLB at a time, nearest first. The original
 * seats remain usable until their replacements and textures finish loading. */
export class GardenFurniture {
  private readonly loader = assetLoader(new GLTFLoader()).setMeshoptDecoder(MeshoptDecoder);
  private readonly pending: Exhibit[];
  private readonly root = new THREE.Group();
  private readonly resources = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture | THREE.InstancedMesh>();
  private readonly bitmaps = new Set<ImageBitmap>();
  private loading = false;
  private disposed = false;

  constructor(parent: THREE.Object3D, replaceChairs: InstallChairs, replaceBench: () => void, private readonly mobile = false) {
    this.root.name = "garden-spring-furniture";
    parent.add(this.root);
    const bench = GARDEN_POND_BENCHES.find(b => b.id === WISTERIA_BENCH_ID)!;
    this.pending = [
      ...SPRING_PHOTO_COURTS.map(({ model, ...pose }) => ({ model, placements: [{ ...pose, y: GROUND_Y }] })),
      { model: "wisteria-bench", ready: replaceBench, placements: [{
        x: bench.x, y: bench.groundY, z: bench.z, yaw: Math.atan2(bench.fx, bench.fz),
        scale: (bench.floorY - bench.groundY) / .183,
      }] },
      { model: "noel-boucle-chair", replaceChairs },
    ];
  }

  /** Display batches own their instances. This queue owns the shared model and texture. */
  queueDisplay(model: string, locations: readonly { x: number; z: number }[], install: InstallDisplay) {
    if (!this.disposed && locations.length) this.pending.push({model, locations, install});
  }

  update(x: number, z: number) {
    if (this.disposed || this.loading || !this.pending.length) return;
    let next = -1, nearest = Infinity;
    for (const [i, exhibit] of this.pending.entries()) {
      const indoor = "replaceChairs" in exhibit;
      const targets = indoor ? [HALL] : "install" in exhibit ? exhibit.locations : exhibit.placements;
      let distance = Infinity;
      for (const p of targets) distance = Math.min(distance, Math.hypot(x - p.x, z - p.z));
      if (indoor && distance > 45) continue;
      if (distance < nearest) { nearest = distance; next = i; }
    }
    if (next < 0) return;
    this.loading = true;
    const [exhibit] = this.pending.splice(next, 1);
    // Fetch only one version. The lite GLBs retain the same axes, footprint and material layout.
    const model = this.mobile ? exhibit.model.replace(/^noel-/, "noel-lite-") : exhibit.model;
    void this.loader.loadAsync(assetUrl(`/garden/models/${model}-mobile-v1.glb`)).then(({ scene }) => {
      scene.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return;
        this.resources.add(node.geometry);
        for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
          this.resources.add(mat);
          if ("placements" in exhibit && mat instanceof THREE.MeshStandardMaterial && mat.map) {
            mat.emissiveMap = mat.map;
            mat.emissive.setHex(0xffddb8);
            mat.emissiveIntensity = .24;
          }
          for (const value of Object.values(mat)) if (value instanceof THREE.Texture) {
            this.resources.add(value);
            const image = value.source.data;
            if (image && typeof image.close === "function") this.bitmaps.add(image);
          }
        }
        node.layers.enable(2);
        node.receiveShadow = true;
      });
      if (this.disposed) { this.release(); return; }
      if ("replaceChairs" in exhibit || "install" in exhibit) {
        const mesh = scene.children[0];
        if (scene.children.length !== 1 || !(mesh instanceof THREE.Mesh)
            || !(mesh.material instanceof THREE.MeshStandardMaterial) || !mesh.material.map) return;
        if ("install" in exhibit) {
          exhibit.install(mesh.geometry, mesh.material);
          return;
        }
        const chairs = hallChairs(mesh);
        if (this.mobile) chairs.layers.disable(2);
        this.resources.add(chairs);
        exhibit.replaceChairs(mesh.material);
        this.root.add(chairs);
        return;
      }
      for (const [i, p] of exhibit.placements.entries()) {
        const instance = i === 0 ? scene : scene.clone();
        instance.position.set(p.x, p.y, p.z); instance.rotation.y = p.yaw; instance.scale.setScalar(p.scale);
        instance.name = `garden-${exhibit.model}-${i + 1}`;
        this.root.add(instance);
      }
      exhibit.ready?.();
    }).catch(() => { /* Keep the walk and seat fallbacks available if a model fails. */ })
      .finally(() => { this.loading = false; });
  }

  private release() {
    for (const resource of this.resources) resource.dispose();
    for (const bitmap of this.bitmaps) bitmap.close();
    this.resources.clear(); this.bitmaps.clear();
  }

  dispose() {
    this.disposed = true;
    this.root.removeFromParent(); this.root.clear(); this.release();
  }
}
