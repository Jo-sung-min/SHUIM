import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { assetLoader, assetUrl } from "../assets";
import { applyCozyLighting } from "./baikal-cozy";
import type { BaikalCabin } from "./baikal-geometry";
import { buildBaikalKilims } from "./baikal-kilim";
import { BAIKAL_CABIN, BAIKAL_CABINS, BAIKAL_COZY_PER_ROOM, baikalRoofHeight } from "./baikal-layout";
import type { BaikalUniforms } from "./baikal-materials";

const models = ["gable", "logs", "portal", "library", "sofa", "fir", "tea", "star"] as const;
type Model = typeof models[number];
type Piece = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
type Placement = [x: number, y: number, z: number, yaw: number, width: number, height: number, depth: number];
const east = Math.PI / 2;
const fy = BAIKAL_CABIN.floorY;

function atEachCabin(...placements: Placement[]): Placement[] {
  return BAIKAL_CABINS.flatMap(site => placements.map(([x, y, z, yaw, w, h, d]): Placement =>
    [x + site.offsetX, y, z + site.offsetZ, yaw, w, h, d]));
}

// Workshop exports are centred on the floor and face +Z. Fit once in local
// coordinates so all copies can use the same mesh, even on a sloping wall.
function fit(geometry: THREE.BufferGeometry, rise?: (x: number, y: number, z: number) => number) {
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new THREE.Vector3());
  geometry.scale(1 / size.x, 1 / size.y, 1 / size.z);
  if (rise) {
    const pos = geometry.getAttribute("position");
    for (let i = 0; i < pos.count; ++i) pos.setY(i, rise(pos.getX(i), pos.getY(i), pos.getZ(i)));
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }
}

function release({ geometry, material }: Piece) {
  geometry.dispose();
  for (const slot of new Set(Object.values(material))) {
    if (slot instanceof THREE.Texture) {
      slot.dispose();
      slot.image?.close?.();
    }
  }
  material.dispose();
}

// The eave lights graze the carved pediment. The snow on the same atlas
// reflects the sky instead. Reuse the lamp fade rather than adding lights.
function lightGable(material: THREE.MeshStandardMaterial, shared: BaikalUniforms) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uLamp = shared.uLamp;
    shader.vertexShader = "varying vec3 vRoof;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n vRoof = position;");
    shader.fragmentShader = "varying vec3 vRoof; uniform float uLamp;\n" + shader.fragmentShader.replace(
      "#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      float snow = smoothstep(.17,.47,diffuseColor.b);
      float lantern = smoothstep(.22,.38,vRoof.z) * exp(-.42 * abs(vRoof.y-7.68));
      vec3 timber = vec3(.38,.28,.20) + lantern * vec3(2.32,1.28,.54);
      totalEmissiveRadiance += diffuseColor.rgb * mix(timber,vec3(.094,.15,.29),snow) * uLamp;`);
  };
}

/** The glass, thresholds and insulated ceiling are the structural shell.
 * Tripo timberwork fits around them without moving any of the 36 seats. */
export function buildBaikalLodge(cabin: BaikalCabin, shared: BaikalUniforms, mobile: boolean) {
  const loader = assetLoader(new GLTFLoader()).setMeshoptDecoder(MeshoptDecoder);
  const rugs = buildBaikalKilims(cabin.root, shared, mobile);
  const pieces: Piece[] = [], batches: THREE.InstancedMesh[] = [];
  const adjusted: THREE.BufferGeometry[] = [];
  let disposed = false;

  async function load(id: Model) {
    const gltf = await loader.loadAsync(assetUrl(`/baikal/models/${id}-mobile-v1.glb`));
    const piece = gltf.scene.children[0] as Piece;
    if (disposed) { release(piece); return; }
    pieces.push(piece);
    const { geometry, material } = piece;
    material.metalness = 0;
    material.normalScale.setScalar(.65);
    const batch = (places: Placement[], shape = geometry) => {
      const mesh = new THREE.InstancedMesh(shape, material, places.length);
      mesh.name = `baikal-tripo-${id}`;
      places.forEach(([x, y, z, yaw, w, h, d], index) => {
        mesh.setMatrixAt(index, new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(w, h, d)).setPosition(x, y, z));
      });
      mesh.computeBoundingSphere();
      cabin.root.add(mesh);
      batches.push(mesh);
      if (id !== "gable" && id !== "logs" && id !== "star") cabin.occluders.push(mesh);
    };
    if (id === "gable") {
      // The original ceiling climbs towards the lake. Keep the new ridge
      // horizontal while seating both eaves on that inclined plane.
      const mid = -22, run = 19.3;
      fit(geometry, (_, y, z) => THREE.MathUtils.lerp(baikalRoofHeight(mid + run * z) + .04, 12.35, y));
      lightGable(material, shared);
      batch(atEachCabin([mid, 0, 6, east, 20.5, 1, run]));
      const oldSnow = cabin.root.getObjectByName("baikal-roof-quilt");
      if (oldSnow) oldSnow.visible = false;
      return;
    }
    if (id === "logs") {
      material.emissiveMap = material.map;
      material.emissive.setRGB(.23, .155, .115);
      // Two widths leave the first room's corner glazing uncovered.
      for (const end of [-22, -16]) {
        const side = geometry.clone(), width = end + 30;
        adjusted.push(side);
        fit(side, (x, y) => y * (baikalRoofHeight(-30 + width * (x + .5)) - fy + .2));
        batch(BAIKAL_CABINS.filter(site => (site.id === "warm") === (end === -22)).flatMap(site =>
          [site.minZ, site.maxZ].map((z): Placement => [site.minX + width / 2, fy - .2, z, 0, width + .68, 1, .61])), side);
      }
      fit(geometry);
      batch(atEachCabin([-30, fy - .2, 2, -east, 8.35, 3.9, .62], [-30, fy - .2, 10, -east, 8.35, 3.9, .62]));
      return;
    }
    fit(geometry);
    if (id === "sofa" || id === "library" || id === "tea") {
      applyCozyLighting(material, shared, { count: mobile ? 8 : BAIKAL_COZY_PER_ROOM, fabric: id === "sofa" });
      material.emissiveMap = material.map;
      material.emissive.setRGB(.065, .041, .026);
    }
    const refuge = BAIKAL_CABINS[1];
    switch (id) {
      case "portal":
        material.emissiveMap = material.map;
        material.emissive.setRGB(.56, .35, .21);
        batch(atEachCabin([-15.45, fy, 0, east, 4.18, 3.88, 1.14]));
        break;
      case "library":
        batch([[-29.43, fy, 7, east, 3.12, 3.05, .77], [-26.3, fy, 13.32, Math.PI, 2.43, 2.64, .82],
          [refuge.minX + 2.55, fy, refuge.minZ + .63, 0, 2.1, 2.32, .76]]);
        break;
      case "sofa":
        // Allow for the back cushions and keep the seated hips just below
        // the crown of the cushions, facing east and south respectively.
        batch([[-23.28, fy, 6.05, east, 6.64, 1.08, 1.47], [-22, fy, 11.4, Math.PI, 4.54, 1.07, 1.38]]);
        cabin.sofaFallback.forEach(mesh => { mesh.visible = false; });
        break;
      case "fir":
        // Light the dried citrus and gold ornaments, leaving the pine dark.
        material.onBeforeCompile = shader => {
          shader.vertexShader = "varying float vBranch;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vBranch=position.y;");
          shader.fragmentShader = "varying float vBranch;\n" + shader.fragmentShader.replace("#include <emissivemap_fragment>",
            `#include <emissivemap_fragment>
            totalEmissiveRadiance += diffuseColor.rgb * vec3(.35,.30,.19)
              + vec3(1.5,.63,.14) * smoothstep(.17,.22,vBranch) * smoothstep(.32,.74,diffuseColor.r) * smoothstep(.07,.35,diffuseColor.g);`);
        };
        batch([[-27.75, fy, -.5, 1.2, 1.81, 3.25, 1.81], ...atEachCabin([-14.3, fy, 4.8, 1.81, 1.28, 2.35, 1.28])]);
        break;
      case "tea":
        batch([[-20.45, fy + .52, 6.05, -1.18, .95, .46, .95]]);
        break;
      case "star":
        material.emissiveMap = material.map;
        material.emissive.setHex(0xffd688);
        material.emissiveIntensity = 2.8;
        batch([
          [-20.4, 3.02, 4.95, 1.02, .66, .72, .24],
          [-20.4, 2.74, 6, 1.81, .84, .90, .32],
          [-20.4, 3.18, 7.05, 2.16, .61, .66, .21],
          ...atEachCabin([-13.30, 5.49, 6, east, 1.13, 1.29, .35]),
          ...[3.4, 7, 10.6].map((z): Placement => [refuge.maxX + .38, 4.36, refuge.offsetZ + z, east, .91, 1.03, .28]),
        ]);
        break;
    }
  }

  // Each file has an independent fallback. Never hold up the other rooms
  // because one decoration is unavailable on the network.
  const ready = Promise.allSettled(models.map(load)).then(() => {});
  return {
    ready,
    dispose() {
      if (disposed) return;
      disposed = true;
      rugs.dispose();
      for (const batch of batches) {
        batch.removeFromParent(); batch.dispose();
        const index = cabin.occluders.indexOf(batch);
        if (index >= 0) cabin.occluders.splice(index, 1);
      }
      for (const geometry of adjusted) geometry.dispose();
      for (const piece of pieces) release(piece);
    },
  };
}
