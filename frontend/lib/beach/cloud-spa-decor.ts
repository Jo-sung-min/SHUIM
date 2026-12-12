import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { assetLoader, assetUrl } from "../assets";
import type { CloudSpaFixture, CloudSpaScenery } from "./cloud-spa-geometry";

type Model = CloudSpaFixture["model"];
const fallbackNames: Partial<Record<Model, string>> = {
  "cloud-sofa": "cloud-spa-seat-fallback",
  "cedar-light": "cloud-spa-light-fallback",
  "tassel-pendant": "cloud-spa-pendant-fallback",
};

function release(root: THREE.Object3D) {
  const textures = new Set<THREE.Texture>();
  root.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    if (node instanceof THREE.InstancedMesh) node.dispose();
    node.geometry.dispose();
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
      material.dispose();
    }
  });
  for (const texture of textures) {
    texture.dispose();
    (texture.source.data as { close?: () => void } | null)?.close?.();
  }
  root.clear();
}

/** Each packed GLB is one textured mesh, centred at its base, facing local +Z.
 * Repeated fixtures use one instanced draw per model across all five terraces. */
export function createCloudSpaDecor(scenery: CloudSpaScenery) {
  const root = new THREE.Group();
  root.name = "cloud-spa-tripo-decor";
  scenery.root.add(root);
  let active = true, night = 1;
  const lights: THREE.MeshStandardMaterial[] = [];
  function applyNight(amount: number) {
    night = THREE.MathUtils.clamp(amount, 0, 1);
    for (const light of lights) light.emissiveIntensity = .32 + .85 * night;
  }

  async function install(loader: GLTFLoader, model: Model) {
    const gltf = await loader.loadAsync(assetUrl(`/cloudspa/models/${model}-mobile-v1.glb`)).catch(() => null);
    if (!gltf) return; // Keep the matching fallback batch available offline.
    const source = gltf.scene.getObjectByProperty("isMesh", true);
    if (!active || !(source instanceof THREE.Mesh) || !(source.material instanceof THREE.MeshStandardMaterial)) {
      release(gltf.scene);
      return;
    }
    const material = source.material;
    material.emissiveMap = material.map;
    material.emissive.set(0xffdfb5);
    material.emissiveIntensity = .14;
    if (model === "cedar-light" || model === "tassel-pendant") {
      lights.push(material);
      applyNight(night);
    }
    const placements = scenery.fixtures.filter(f => f.model === model);
    const batch = new THREE.InstancedMesh(source.geometry, material, placements.length);
    batch.name = "cloud-spa-" + model;
    const pose = new THREE.Object3D();
    placements.forEach(({ x, y, z, size, yaw }, i) => {
      pose.position.set(x, y, z);
      pose.rotation.y = yaw;
      pose.scale.setScalar(size);
      if (model === "cloud-sofa") {
        // Keep the authored seat centres and collision footprint.
        pose.scale.z = 2.05 / .50623;
        pose.scale.y = .536 / .219;
      }
      pose.updateMatrix();
      batch.setMatrixAt(i, pose.matrix);
    });
    root.add(batch);
    const name = fallbackNames[model];
    const fallback = name && scenery.root.getObjectByName(name);
    if (fallback) fallback.visible = false;
  }

  async function load() {
    if (typeof window === "undefined") return;
    const loader = assetLoader(new GLTFLoader()).setMeshoptDecoder(MeshoptDecoder);
    const models = new Set(scenery.fixtures.map(f => f.model));
    await Promise.all(Array.from(models, model => install(loader, model)));
  }
  return {
    ready: load(),
    applyNight,
    dispose() {
      if (!active) return;
      active = false;
      root.removeFromParent();
      lights.length = 0;
      release(root);
    },
  };
}
