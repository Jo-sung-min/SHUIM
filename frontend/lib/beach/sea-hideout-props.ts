import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { assetLoader, assetUrl } from "../assets";

type Placement = [x: number, y: number, z: number, yaw: number, width: number, height?: number, depth?: number];

// The packed Tripo meshes are floor aligned, one metre on the longest
// axis. Share geometry and PBR maps across all copies of the same piece.
export async function loadHideoutProps(scene: THREE.Scene, disposed: () => boolean) {
  const loader = assetLoader(new GLTFLoader()).setMeshoptDecoder(MeshoptDecoder);
  async function place(id: string, locations: Placement[]) {
    const path = assetUrl(`/seahideout/models/${id}-mobile-v1.glb`);
    const model = await loader.loadAsync(path);
    const { geometry, material } = model.scene.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    if (disposed()) {
      geometry.dispose();
      for (const value of new Set(Object.values(material))) {
        if (value instanceof THREE.Texture) { value.dispose(); value.image?.close?.(); }
      }
      material.dispose();
      return;
    }
    if (id === "lantern") {
      // Only the honey glass emits light. Keep the copper cage in silhouette.
      material.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(3.8,1.35,.26)*smoothstep(.13,.53,diffuseColor.g);");
      };
    } else if (id === "stove") {
      material.emissiveMap = material.map;
      material.emissive.setHex(0xffbb72);
      material.emissiveIntensity = 1.6;
    } else if (id === "beacon") {
      material.onBeforeCompile = shader => {
        shader.vertexShader = "varying float height;\n" + shader.vertexShader.replace("#include <begin_vertex>",
          "#include <begin_vertex>\n height=position.y;");
        shader.fragmentShader = "varying float height;\n" + shader.fragmentShader.replace("#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(3.,1.8,.48)*smoothstep(.04,.43,diffuseColor.r)*step(.77,height);");
      };
    } else {
      material.metalness = 0;
      material.normalScale.setScalar(id === "reef" ? 1 : .65);
    }
    for (const [x,y,z,yaw,w,h=w,d=w] of locations) {
      const prop = new THREE.Mesh(geometry,material);
      prop.name = id;
      prop.position.set(x,y,z); prop.scale.set(w,h,d); prop.rotation.y = yaw;
      scene.add(prop);
    }
  }
  // Each prop is optional. A failed download must not block entering the room.
  await Promise.allSettled([
    place("beacon", [[15.6,1.32,-61,-.18,8.61]]),
    place("stove", [[1.34,.2,-2.27,-.25,1.51]]),
    // Stand the headlands at different angles so the foam wraps around
    // their broken edges. Keep the moon path free from both window seats.
    place("reef", [
      [-7.8,-5.37,-15,2.78,6.45,4.76,9.5], [5.3,-5.38,-19,-.51,7.32,4.56,11],
      [-15,-5.32,-33,2.92,15.9,12.1,21], [-11.49,-5.25,-31,-.59,5.55,7.74,8.65],
      [14.62,-5.66,-61,.23,19.65,11.45,28], [16.3,-5.68,-59,2.92,14.36,10.67,21],
      [-51,-7.63,-68,-.53,61,16,54], [67,-6.4,-109,.37,82,14,64],
      [35,-5.9,40,-.72,28,17,47], [49,-5.86,16,2.34,22,13,44],
      [9.82,-5.8,-.46,1.55,12.8,18.2,10.45],
    ]),
    place("pillow-nest", [
      [-4.96,.07,-1.94,.81,2.06,2.42,1.77], [-.45,.06,-1.79,-.83,1.69,2.45,1.85],
      [-5.46,.58,3.60,1.86,1.62,1.8,1.53], [2.93,.05,1.97,-1.48,2.32,2.74,1.8],
      [-3.75,.02,5.37,2.64,1.83,1.96,1.52],
    ]),
    place("quilt", [
      [-2.72,.22,-2.32,-.03,3.12,1.14,1.79],
      [-5.51,.48,1.93,1.48,3.36,1.84,1.94],
      [-1.26,.035,5.48,3.06,3.58,1.95,1.88],
      [2.94,.015,.28,-1.87,2.27,1.77,1.95],
    ]),
    place("lantern", [
      [-4.49,1.49,-2.05,.22,.57], [-.91,1.43,-2.05,-.34,.57],
      [-5.09,1.7,3.88,1.43,.65], [3.9,1.48,5.92,-1.28,.72],
    ]),
    place("bear", [[-4.13,.545,-1.47,.53,.50], [1.32,.13,5.27,-2.87,.74]]),
  ]);
}
