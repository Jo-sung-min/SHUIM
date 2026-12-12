import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { assetLoader, assetUrl } from "../assets";
import { disposeModel } from "./campfire-model";
import { SHELTERS, BED_CAPACITY, bedSlot, type ShelterFurniture } from "./shelters";

/** A single batch of soft contact shadows also works with mobile shadows off. */
function contactShadows() {
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shade = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: `
      varying vec2 vOffset;
      void main() {
        vOffset = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vOffset;
      void main() {
        vec2 q = vOffset * vOffset;
        float fade = 1.0 - smoothstep(0.055, 1.0, dot(q, q));
        gl_FragColor = vec4(0.075, 0.04, 0.025, 0.42 * fade);
      }`,
  });
  const batch = new THREE.InstancedMesh(plane, shade, SHELTERS.length * (BED_CAPACITY + 3));
  batch.name = "shelters-contact-shadows";
  batch.count = 0;
  return batch;
}

// Packed Tripo meshes have a centred base and face +Z. Fit the existing
// collision footprints, measuring height at the linen/seat/tabletop, not the back.
function furnish(kind: ShelterFurniture, source: THREE.Mesh, shadows: THREE.InstancedMesh) {
  const count = kind === "bed" ? BED_CAPACITY : kind === "sofa" ? 2 : 1;
  const batch = new THREE.InstancedMesh(source.geometry, source.material, count * SHELTERS.length);
  batch.name = "shelters-tide-" + kind;
  batch.receiveShadow = true;
  const pose = new THREE.Object3D();
  const shade = new THREE.Object3D();
  let index = 0;
  function place(x: number, y: number, z: number, yaw: number) {
    pose.position.set(x, y, z);
    pose.rotation.y = yaw;
    pose.updateMatrix();
    batch.setMatrixAt(index++, pose.matrix);
    shade.position.set(x, y + 0.004, z);
    shade.rotation.y = yaw;
    shade.updateMatrix();
    shadows.setMatrixAt(shadows.count++, shade.matrix);
  }
  for (const { id, x, floorY, z } of SHELTERS) {
    if (kind === "bed") {
      pose.scale.set(1.85, 2.25, 2.46);
      shade.scale.set(2.15, 1, 2.92);
      for (let i = 0; i < BED_CAPACITY; i++) {
        const slot = bedSlot("hut-" + id, i)!;
        place(slot.x, floorY, slot.z + 0.94, slot.yaw);
      }
    } else if (kind === "sofa") {
      // Set the soft back just behind the seat anchors. Cushions sit at y=0.70.
      pose.scale.set(2.68, 0.52 / 0.29, 1.87);
      shade.scale.set(3.12, 1, 1.58);
      for (const side of [-1, 1]) place(x + side * 4.18, floorY, z - 3.7, -side * Math.PI / 2);
    } else {
      pose.scale.set(2.36, 0.494 / 0.284, 2.36);
      shade.scale.set(2.51, 1, 1.16);
      place(x, floorY + 0.0465, z - 3.95, 0);
    }
  }
  shadows.instanceMatrix.needsUpdate = true;
  shadows.boundingSphere = null;
  return batch;
}

/** One draw per design across all cabins. The engine owns installed batches
 * through scene traversal. A late or malformed model still belongs to us. */
export async function loadShelterFurniture(
  scene: THREE.Object3D, replaceFallback: (kind: ShelterFurniture) => void, disposed: () => boolean,
) {
  const loader = assetLoader(new GLTFLoader()).setMeshoptDecoder(MeshoptDecoder);
  let shadows: THREE.InstancedMesh | undefined;
  await Promise.all((["bed", "sofa", "table"] as const).map(async kind => {
    const url = assetUrl(`/beach/models/tide-${kind}-mobile-v1.glb`);
    const gltf = await loader.loadAsync(url).catch(() => null);
    if (!gltf) return;
    const mesh = gltf.scene.children[0];
    if (disposed() || !(mesh instanceof THREE.Mesh) || !(mesh.material instanceof THREE.MeshStandardMaterial)
      || !mesh.material.map || gltf.scene.children.length !== 1) {
      disposeModel(gltf.scene);
      return;
    }
    mesh.material.emissiveMap = mesh.material.map;
    mesh.material.emissive.set(0xffdfb8);
    mesh.material.emissiveIntensity = 0.12;
    if (!shadows) {
      shadows = contactShadows();
      scene.add(shadows);
    }
    scene.add(furnish(kind, mesh, shadows));
    replaceFallback(kind);
  }));
}
