import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { assetLoader, assetUrl } from "../assets";

type Prop = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

// Each packed Tripo file has one floor-aligned, one-metre mesh facing +Z.
function attach(parent: THREE.Object3D, path: string, make: (source: Prop) => Prop) {
  let closed = false, mesh: Prop | undefined;
  function free(source: Prop) {
    source.removeFromParent();
    if (source instanceof THREE.InstancedMesh) source.dispose();
    source.geometry.dispose();
    for (const texture of new Set(Object.values(source.material))) {
      if (texture instanceof THREE.Texture) {
        texture.dispose();
        texture.image?.close?.();
      }
    }
    source.material.dispose();
  }
  void assetLoader(new GLTFLoader()).setMeshoptDecoder(MeshoptDecoder).loadAsync(assetUrl(path)).then(({ scene }) => {
    const source = scene.children[0] as Prop;
    if (closed) { free(source); return; }
    mesh = make(source);
    parent.add(mesh);
  }).catch(() => { /* The light portal and the original path lanterns also work offline. */ });
  return () => {
    if (closed) return;
    closed = true;
    if (mesh) free(mesh);
  };
}

export function attachStarlightGate(frame: THREE.Group) {
  return attach(frame, "/beach/models/willow-moon-arch-mobile-v1.glb", arch => {
    arch.name = "plum-moon-gate";
    arch.scale.setScalar(5.12);
    arch.position.y = -.34;
    arch.material.emissiveMap = arch.material.map;
    arch.material.emissive.set(0xffd69d);
    arch.material.emissiveIntensity = .52;
    return arch;
  });
}

export function attachStarlightLamps(parent: THREE.Scene, landscape: {
  lampSites: { x: number; z: number }[];
  hideLampBodies(): void;
}) {
  return attach(parent, "/beach/models/willow-path-lamp-mobile-v1.glb", ({geometry, material}) => {
    // Light the translucent paper, keeping the dark eaves and mullions readable.
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1.55,.72,.21)*smoothstep(.26,.68,diffuseColor.r);");
    };
    const lamps = new THREE.InstancedMesh(geometry, material, landscape.lampSites.length);
    lamps.name = "hanji-path-lamps";
    const placement = new THREE.Matrix4();
    landscape.lampSites.forEach(({x,z}, i) => {
      placement.makeScale(.88,.94,.88).setPosition(x,0,z);
      lamps.setMatrixAt(i, placement);
    });
    landscape.hideLampBodies();
    return lamps;
  });
}
