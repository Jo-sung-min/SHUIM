import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { assetLoader, assetUrl } from "../assets";
import { disposeModel } from "./campfire-model";
import { UYUNI_HOTELS } from "./uyuni-hotel-layout";
import { lightLodge, lodgeHalos } from "./uyuni-lodge-light";

// Each file replaces just its own placeholder, so a missing prop never removes a bed or a chair.
const replacements = {
  arch: [],
  bed: ["bed-bases", "mattresses", "headboards", "duvets", "pillows"],
  sofa: ["sofa-bases", "sofa-seats", "sofa-backs", "sofa-arms"],
  chaise: ["chaise-bases", "chaise-supports", "chaise-cushions", "chaise-pillows"],
  pampas: ["planters", "leaves"],
  lantern: [],
  tea: ["vases"],
};
type LodgeModel = keyof typeof replacements;

/** Grounded +Z Tripo models. Height is measured at the supporting surface, excluding bolsters. */
export function fitLodgeModel(kind: LodgeModel, mesh: THREE.Mesh) {
  const pair = kind === "bed" || kind === "chaise";
  const batch = new THREE.InstancedMesh(mesh.geometry, mesh.material, UYUNI_HOTELS.length * (pair ? 2 : 1));
  batch.name = "uyuni-luna-" + kind;
  const pose = new THREE.Object3D();
  let i = 0;
  for (const hotel of UYUNI_HOTELS) {
    const place = (x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0) => {
      pose.position.set(hotel.x + x, hotel.floorY + y, hotel.z + z);
      pose.scale.set(sx, sy, sz);
      pose.rotation.y = yaw;
      pose.updateMatrix();
      batch.setMatrixAt(i++, pose.matrix);
    };
    switch (kind) {
      case "arch": place(0, 0, -5.01, 10.12, 9.68, 10, Math.PI); break;
      case "bed":
        for (const side of [-1, 1]) place(side * 1.5, 0, 2.45, 2.1, 2.26, 2.7, Math.PI);
        break;
      case "chaise":
        for (const side of [-1, 1]) place(side * 3.3, 0, -6.6, 2.96, 2.16, 2.5, Math.PI);
        break;
      case "sofa": place(-3.44, 0, -1.3, 2.4, 1.81, 2.05, Math.PI / 2); break;
      case "pampas": place(3.71, 0, -2.5, 1.74, 1.8, 1.74, -Math.PI * .7); break;
      case "lantern": place(0, 3.05, -.65, 1.32, 1.28, 1.32); break;
      case "tea": place(0, .572, -2, .86, .86, .86, Math.PI * .88); break;
    }
  }
  return batch;
}

/** Both hotels share one request and one draw per design, with no waits on the entry path. */
export function installUyuniLodge(root: THREE.Group) {
  const night = new THREE.Uniform(0);
  lightLodge(root, night);
  root.add(lodgeHalos(night));
  const models = new THREE.Group();
  models.name = "uyuni-luna";
  root.add(models);
  const loader = assetLoader(new GLTFLoader()).setMeshoptDecoder(MeshoptDecoder);
  let closed = false;
  async function load(kind: LodgeModel) {
    const url = assetUrl(`/beach/models/luna-${kind}-mobile-v1.glb`);
    const gltf = await loader.loadAsync(url).catch(() => null);
    if (!gltf) return;
    const mesh = gltf.scene.children[0];
    if (closed || gltf.scene.children.length !== 1 || !(mesh instanceof THREE.Mesh) ||
        !(mesh.material instanceof THREE.MeshStandardMaterial) || !mesh.material.map) {
      disposeModel(gltf.scene);
      return;
    }
    const batch = fitLodgeModel(kind, mesh);
    lightLodge(batch, night);
    models.add(batch);
    for (const part of replacements[kind]) {
      const fallback = root.getObjectByName("uyuni-hotel-" + part);
      if (fallback) fallback.visible = false;
    }
  }
  // Keep geometry decode and texture uploads staggered on slower phones.
  const pending = Object.keys(replacements) as LodgeModel[];
  async function furnish() {
    while (!closed && pending.length) await load(pending.shift()!);
  }
  void furnish();
  void furnish();
  return {
    night,
    dispose() {
      if (closed) return;
      closed = true;
      for (const batch of models.children) if (batch instanceof THREE.InstancedMesh) batch.dispose();
      disposeModel(models);
    },
  };
}
