import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { readAssetBytes } from "./asset-bytes-fixture.mjs";
import { assets } from "./assets-fixture.mjs";
import { hotSpring } from "./beach-world-fixture.mjs";

const modules = {
  three: THREE, "../assets": assets, "./bamboo-trail": hotSpring,
  "three/addons/utils/BufferGeometryUtils.js": { mergeGeometries },
  "three/addons/libs/meshopt_decoder.module.js": { MeshoptDecoder },
};
async function load(name) {
  const source = await readFile(new URL(`../lib/beach/${name}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } });
  const exports = {};
  vm.runInNewContext(outputText, { exports, require: id => modules[id] });
  modules["./" + name] = exports;
  return exports;
}
const layout = await load("garden-layout");
const { gardenFestivalSites, SPRING_PHOTO_COURTS } = await load("garden-photo-zone");
await load("garden-winter-grove");
await load("garden-illuminations");
const { buildGardenNoel, villageDisplays } = await load("garden-noel");
const courts = [...gardenFestivalSites(), ...SPRING_PHOTO_COURTS];

// Check the transformed mesh below head height. In particular, an animal's
// antlers can cross a trail even when the centre of its collider is off it.
function checkClearance(mesh) {
  const p = mesh.geometry.getAttribute("position"), vertex = new THREE.Vector3();
  const matrix = new THREE.Matrix4(), centre = new THREE.Vector3(), bounds = new THREE.Box3();
  const trailDistance = (x, z) => hotSpring.nearestOnTrail(x, z, layout.GARDEN_POLYLINES).distance;
  const halfPath = layout.GARDEN_PATH_WIDTH / 2;
  mesh.geometry.computeBoundingBox();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    matrix.premultiply(mesh.matrixWorld);
    bounds.copy(mesh.geometry.boundingBox).applyMatrix4(matrix);
    bounds.getCenter(centre);
    const label = `${mesh.name} at ${centre.x.toFixed(1)}, ${centre.z.toFixed(1)}`;
    assert.ok(Math.abs(bounds.min.y - layout.GROUND_Y) < .04, label + " is grounded");
    const radius = .5 * Math.hypot(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z);
    const nearTrail = trailDistance(centre.x, centre.z) < radius + halfPath;
    const nearby = courts.filter(c => Math.hypot(centre.x - c.x, centre.z - c.z) < radius + 1.7);
    const court = layout.GARDEN_PHOTO_ZONE;
    const nearSouth = Math.abs(centre.x - court.x) < radius + court.rx && Math.abs(centre.z - court.z) < radius + court.rz;
    const nearHall = layout.insideHall(centre.x, centre.z, radius + .5);
    if (!nearTrail && !nearSouth && !nearHall && !nearby.length) continue;
    for (let j = 0; j < p.count; j++) {
      vertex.fromBufferAttribute(p, j).applyMatrix4(matrix);
      const { x, y, z } = vertex;
      if (y > layout.GROUND_Y + 2.2) continue;
      if (nearSouth && layout.insideGardenPhotoZone(x, z)) assert.fail(label + " blocks the south court");
      if (nearHall && layout.insideHall(x, z, .5)) assert.fail(label + " intrudes on the hall");
      if (nearTrail && trailDistance(x, z) < halfPath) assert.fail(label + " intrudes on the path");
      for (const c of nearby) {
        if (Math.hypot(x - c.x, z - c.z) < 1.7) assert.fail(label + " blocks a posing pad");
      }
    }
  }
}

function checkWindowFirs(root) {
  const indoor = root.getObjectByName("garden-noel-window-firs");
  const outdoor = root.getObjectByName("garden-noel-grand-fir");
  assert.ok(indoor?.isInstancedMesh && indoor.geometry === outdoor.geometry);
  assert.equal(indoor.count, 4);
  const stars = root.getObjectByName("garden-noel-stars");
  assert.equal(stars.count, indoor.count + outdoor.count, "one topper per tree");
  const pose = new THREE.Matrix4(), tree = new THREE.Vector3();
  const occupied = new Set();
  for (let i = 0; i < indoor.count; i++) {
    indoor.getMatrixAt(i, pose);
    tree.setFromMatrixPosition(pose.premultiply(indoor.matrixWorld));
    const floor = layout.hallFloorHeight(tree.x, tree.z);
    assert.ok(layout.insideHall(tree.x, tree.z) && Math.abs(tree.y - floor) < .04);
    const edge = Math.abs(tree.x - layout.HALL.x);
    assert.ok(edge > Math.max(...layout.HALL_SEAT_LX) + 1, "trees stand beside the seats");
    occupied.add([Math.sign(tree.x - layout.HALL.x), floor].join());
  }
  assert.equal(occupied.size, indoor.count, "the trees occupy separate window bays");
}

function checkCameraCulling(noel, batches, mobile) {
  const camera = new THREE.PerspectiveCamera(51, .9, .1, 220);
  const { x, z } = layout.GARDEN_SPAWN;
  camera.position.set(x, layout.GROUND_Y + 2, z);
  const matrix = new THREE.Matrix4();
  const centres = () => {
    const result = [];
    for (const batch of batches) {
      if (!batch.visible) continue;
      for (let i = 0; i < batch.count; i++) {
        batch.getMatrixAt(i, matrix);
        result.push(new THREE.Vector3().setFromMatrixPosition(matrix.premultiply(batch.matrixWorld)));
      }
    }
    return result;
  };
  const all = centres();
  const target = all.filter(p => p.z < z - 10).sort((a, b) => a.distanceTo(camera.position) - b.distanceTo(camera.position))[0];
  assert.ok(target, "the southern skyline has a visible village backdrop");
  const away = camera.position.clone().multiplyScalar(2).sub(target);
  let time = 10;
  for (const low of [false, true, false]) {
    noel.setQuality(low);
    for (const direction of [target, away, target]) {
      camera.lookAt(direction);
      camera.updateMatrixWorld();
      noel.update(time++, camera.position, 0, camera);
      const shown = centres();
      if (mobile || low) {
        assert.ok(shown.length > 0 && shown.length < all.length, "compact offscreen instances");
        assert.equal(shown.some(p => p.equals(target)), direction === target, "turning back restores the southern display");
      } else {
        assert.equal(shown.length, all.length);
        assert.ok(all.every(p => shown.some(q => p.equals(q))), "desktop retains the full set for lake reflections");
      }
    }
  }
}

for (const mobile of [true, false]) test(`Noël village streams four shared models (${mobile ? "mobile" : "desktop"})`, async t => {
  const previous = { self: globalThis.self, createImageBitmap: globalThis.createImageBitmap };
  t.after(() => Object.assign(globalThis, previous));
  globalThis.self ??= globalThis;
  globalThis.createImageBitmap = async blob => {
    assert.ok(blob.size > 0);
    return { width: 1, height: 1, close() {} };
  };
  const requests = [], models = new Set();
  class AssetLoader extends GLTFLoader {
    loadAsync(url) {
      const path = new URL(url, "https://local.invalid").pathname;
      const display = path.startsWith("/garden/models/noel-");
      if (display) {
        assert.ok(url.startsWith("https://") && url === assets.assetUrl(path));
        assert.equal(path.startsWith("/garden/models/noel-lite-"), mobile);
        assert.ok(!models.has(path), "each village GLB is fetched once");
        models.add(path);
      }
      const bytes = display ? readAssetBytes(path) : readFile(new URL("../public" + path, import.meta.url));
      const request = bytes.then(data => {
        if (display) assert.ok(data.length < 1_000_000, path);
        return this.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), "");
      });
      requests.push(request);
      return request;
    }
  }
  modules["three/addons/loaders/GLTFLoader.js"] = { GLTFLoader: AssetLoader };
  const { GardenFurniture } = await load("garden-furniture");
  const scene = new THREE.Scene();
  const furniture = new GardenFurniture(scene, () => {}, () => {}, mobile);
  const noel = buildGardenNoel(scene, mobile, furniture);
  t.after(() => { noel.dispose(); furniture.dispose(); });
  const { x, z } = layout.GARDEN_SPAWN;
  // Let the actual queue prioritize outdoor models and install them as they finish.
  for (let i = 0; i < 16; i++) {
    furniture.update(x, z);
    if (requests.length === i) break;
    furniture.update(x, z);
    assert.equal(requests.length, i + 1, "only one model in flight");
    await requests[i];
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.equal(models.size, 4);
  scene.updateMatrixWorld(true);
  const root = scene.getObjectByName("garden-noel");
  const sites = villageDisplays();
  const batches = [...new Set(sites.map(site => site.kind))].map(kind => {
    const batch = root.getObjectByName("garden-noel-" + kind);
    assert.ok(batch?.isInstancedMesh && batch.material.uniforms.uMap.value.isTexture, kind);
    assert.equal(batch.count, sites.filter(site => site.kind === kind).length);
    assert.ok(batch.instanceMatrix.array.every(Number.isFinite));
    return batch;
  });
  assert.equal(batches.length, 4);
  for (const mesh of [...batches, root.getObjectByName("garden-noel-posts")]) checkClearance(mesh);
  checkWindowFirs(root);

  let draws = 0, triangles = 0, points = 0;
  const resources = new Set();
  root.traverse(obj => {
    assert.ok(!obj.isLight && !obj.castShadow);
    if (!obj.geometry) return;
    draws++;
    resources.add(obj.geometry);
    resources.add(obj.material);
    if (obj.isInstancedMesh) resources.add(obj);
    const p = obj.geometry.getAttribute("position");
    assert.ok(p.array.every(Number.isFinite));
    if (obj.isMesh && !obj.geometry.isInstancedBufferGeometry) triangles += (obj.geometry.index?.count ?? p.count) / 3 * (obj.isInstancedMesh ? obj.count : 1);
    if (obj.isPoints && obj.name !== "garden-illuminations") points += p.count;
  });
  for (const batch of batches) resources.add(batch.material.uniforms.uMap.value);
  assert.ok(draws <= 16 && triangles < (mobile ? 255000 : 340000));
  assert.ok(points > 1000 && points < 14000);
  const blossoms = root.getObjectByName("garden-illuminations");
  assert.ok(blossoms?.isPoints && !blossoms.layers.isEnabled(2));
  const extra = blossoms.geometry.getAttribute("position").count;
  assert.ok(extra > 7000 && extra < (mobile ? 22000 : 36000));
  const cups=root.getObjectByName("garden-light-flowers");
  assert.ok(cups?.geometry.isInstancedBufferGeometry && !cups.layers.isEnabled(2));
  const allCups=cups.geometry.instanceCount;
  const flowerTriangles = cups.geometry.attributes.position.count/3;
  assert.ok(allCups > 350 && allCups*flowerTriangles < (mobile ? 44000 : 76000));
  const anchors=cups.geometry.attributes.anchor;
  for (let i=0;i<allCups;i++) {
    const x=anchors.getX(i), z=anchors.getZ(i);
    assert.ok(!layout.insideHall(x,z,1) && !layout.insideGardenPhotoZone(x,z));
    assert.ok(hotSpring.nearestOnTrail(x,z,layout.GARDEN_POLYLINES).distance > 1.46);
    assert.ok(layout.lakeSigned(x,z) > .47 && !layout.onPier(x,z) && !layout.onBridge(x,z));
  }
  t.diagnostic(`${draws} draws, ${triangles} village + ${allCups*flowerTriangles} flower triangles, ${points} original + ${extra} sparkle points before culling`);

  const lights = root.getObjectsByProperty("name", "garden-noel-fairy-lights");
  assert.ok(lights.length > 0);
  for (const value of [1, .36, 0]) {
    noel.setNight(value);
    for (const mesh of [...batches, ...lights]) assert.equal(mesh.material.uniforms.uNight.value, value);
  }
  const snow = root.getObjectByName("garden-noel-snow");
  noel.update(3, new THREE.Vector3(x, 2, z), 0);
  assert.ok(snow.visible && lights.every(mesh => mesh.material.uniforms.uTime.value === 3));
  noel.update(4, new THREE.Vector3(x, 2, z), 1);
  assert.equal(snow.visible, false);
  noel.update(5, new THREE.Vector3(layout.HALL.x, 3, layout.HALL.z), 0);
  assert.equal(snow.visible, false);
  noel.setQuality(true);
  assert.ok(snow.geometry.drawRange.count < snow.geometry.attributes.position.count);
  assert.ok(batches.every(mesh => !mesh.layers.isEnabled(2)));
  noel.setQuality(false);
  assert.ok(batches.every(mesh => mesh.layers.isEnabled(2) === !mobile));
  checkCameraCulling(noel, batches, mobile);
  const camera = new THREE.PerspectiveCamera(68,390/844,.1,240);
  camera.position.set(0,2.8,-15);
  camera.lookAt(0,2,3);
  noel.setNight(1);
  const render = () => noel.update(15,camera.position,0,camera);
  render();
  const filtered=blossoms.geometry.drawRange.count, flowers=cups.geometry.instanceCount;
  assert.ok(filtered > 0 && filtered < extra*.6);
  assert.ok(flowers > 30 && flowers < allCups*.6);
  const upload = blossoms.geometry.index.version, cupUpload = anchors.version;
  render();
  assert.equal(blossoms.geometry.index.version,upload,"stationary view doesn't re-upload lights");
  assert.equal(anchors.version,cupUpload,"flower instances stay cached");
  noel.setQuality(true);render();
  assert.ok(blossoms.geometry.drawRange.count < filtered && cups.geometry.instanceCount < flowers);
  noel.setQuality(false);render();
  assert.equal(blossoms.geometry.drawRange.count,filtered);
  assert.equal(cups.geometry.instanceCount,flowers);
  noel.setNight(0);render();
  assert.ok(!blossoms.visible && !cups.visible);

  const disposed = new Map();
  for (const resource of resources) resource.addEventListener("dispose", () => {
    disposed.set(resource, (disposed.get(resource) ?? 0) + 1);
  });
  noel.dispose(); noel.dispose();
  furniture.dispose(); furniture.dispose();
  assert.equal(scene.children.length, 0);
  for (const resource of resources) assert.equal(disposed.get(resource), 1, resource.type);
});
