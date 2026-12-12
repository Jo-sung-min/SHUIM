import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import vm from "node:vm";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { readAssetBytes } from "./asset-bytes-fixture.mjs";
import { assets } from "./assets-fixture.mjs";
import { hotSpring } from "./beach-world-fixture.mjs";

const kinds = ["arch", "bed", "sofa", "chaise", "tea", "pampas", "lantern"];
const { UYUNI_HOTELS, UYUNI_HOTEL_SEATS, UYUNI_HOTEL_COLLIDERS, uyuniHotelBedSlot } = hotSpring;

async function readModel(kind) {
  const path = `/beach/models/luna-${kind}-mobile-v1.glb`;
  assert.equal(assets.assetUrl(path), "https://cdn.sorow.co.kr" + path);
  const bytes = await readAssetBytes(path);
  assert.equal(bytes.toString("ascii", 0, 4), "glTF", path);
  assert.equal(bytes.readUInt32LE(4), 2, path);
  assert.equal(bytes.readUInt32LE(8), bytes.length, path);
  assert.equal(bytes.toString("ascii", 16, 20), "JSON", path);
  const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
  assert.ok(gltf.extensionsRequired?.includes("EXT_meshopt_compression"), path);
  assert.ok(gltf.bufferViews.some(view => view.extensions?.EXT_meshopt_compression), path);
  for (const dependency of [...gltf.buffers, ...gltf.images]) {
    assert.equal(dependency.uri, undefined, `${path} must not fetch external resources`);
  }
  return bytes;
}

test("the seven self-contained Uyuni lodge GLBs fit the shared mobile download budget", async t => {
  const files = await Promise.all(kinds.map(readModel));
  const total = files.reduce((sum, bytes) => sum + bytes.length, 0);
  assert.ok(total < 1_500_000, `${total} bytes for both hotels`);
  t.diagnostic(`${files.length} models, ${total} bytes`);
});

async function lodgeModule(extras = {}) {
  const typed = await readFile(new URL("../lib/beach/uyuni-lodge.ts", import.meta.url), "utf8");
  const source = stripTypeScriptTypes(typed)
    .replace(/^import\s+[\s\S]*?from\s+["'][^"']+["'];?\r?$/gm, "")
    .replace(/\bexport\s+(?=(?:async\s+)?function\b|const\b|class\b)/g, "");
  return vm.runInNewContext(source + "\n({ fitLodgeModel, installUyuniLodge })", { THREE, UYUNI_HOTELS, ...extras });
}

async function fittedModels() {
  const { fitLodgeModel: fit } = await lodgeModule();
  // Decode real Meshopt buffers and PBR bindings. Only the browser image decoder is substituted.
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(parser => ({
    name: "test-lodge-images",
    async loadTexture(index) {
      const image = parser.json.images[parser.json.textures[index].source];
      assert.equal(image.mimeType, "image/jpeg");
      const data = await parser.getDependency("bufferView", image.bufferView);
      assert.deepEqual([...new Uint8Array(data, 0, 2)], [0xff, 0xd8]);
      return new THREE.Texture();
    },
  }));
  const models = {};
  for (const kind of kinds) {
    const bytes = await readModel(kind);
    const { scene } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), "");
    assert.equal(scene.children.length, 1, kind);
    const [mesh] = scene.children;
    assert.ok(mesh.isMesh && mesh.material.map && mesh.material.normalMap && mesh.material.roughnessMap, kind);
    const batch = fit(kind, mesh);
    assert.ok(batch.isInstancedMesh, kind);
    assert.equal(batch.count, UYUNI_HOTELS.length * (kind === "bed" || kind === "chaise" ? 2 : 1), kind);
    batch.updateMatrixWorld(true);
    batch.computeBoundingBox();
    assert.ok(!batch.boundingBox.isEmpty() && batch.boundingBox.getSize(new THREE.Vector3()).toArray().every(Number.isFinite), kind);
    models[kind] = batch;
  }
  return models;
}

function surfaceAt(batch, x, z) {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, 8, z), new THREE.Vector3(0, -1, 0));
  const hit = ray.intersectObject(batch)[0];
  assert.ok(hit, `${batch.name} has no support at (${x}, ${z})`);
  return hit.point.y;
}

function checkFootprints(batch, facing) {
  const matrix = new THREE.Matrix4();
  batch.geometry.computeBoundingBox();
  for (let index = 0; index < batch.count; index++) {
    batch.getMatrixAt(index, matrix);
    const bounds = batch.geometry.boundingBox.clone().applyMatrix4(matrix);
    const center = bounds.getCenter(new THREE.Vector3());
    const footprint = UYUNI_HOTEL_COLLIDERS.find(r => center.x > r.minX && center.x < r.maxX && center.z > r.minZ && center.z < r.maxZ);
    const id = `${batch.name}/${index}`;
    assert.ok(footprint, `${id} must be centered inside a blocked area`);
    assert.ok(bounds.min.x >= footprint.minX - .04 && bounds.max.x <= footprint.maxX + .04 &&
      bounds.min.z >= footprint.minZ - .04 && bounds.max.z <= footprint.maxZ + .04, `${id} extends into a walkway`);
    assert.ok(Math.abs(bounds.min.y - hotSpring.uyuniHotelFloorHeight(center.x, center.z)) < .02, `${id} must meet the deck`);
    // Packed models have a +Z front. Both beds and loungers face the lake, sofas face the room.
    assert.ok(new THREE.Vector3(0, 0, 1).transformDirection(matrix).dot(facing) > .99, `${id} facing`);
  }
}

test("the fitted lodge furniture supports every shared seat and leaves both sleeping views open", async () => {
  const models = await fittedModels();
  const { sofa, bed, chaise } = models;
  checkFootprints(sofa, new THREE.Vector3(1, 0, 0));
  checkFootprints(bed, new THREE.Vector3(0, 0, -1));
  checkFootprints(chaise, new THREE.Vector3(0, 0, -1));
  for (const seat of UYUNI_HOTEL_SEATS) {
    const top = surfaceAt(sofa, seat.x, seat.z);
    assert.ok(Math.abs(top - 1.04) <= .08, `${seat.id} seat at ${top}`);
  }
  for (const hotel of UYUNI_HOTELS) {
    const eye = new THREE.Vector3(hotel.x, hotel.floorY + 1.55, hotel.z - 8);
    const entrance = new THREE.Raycaster(eye, new THREE.Vector3(0, 0, 1), 0, 8);
    const obstacle = entrance.intersectObjects(Object.values(models))[0];
    assert.ok(!obstacle, `${hotel.id} entrance blocked by ${obstacle?.object.name}`);
  }
  for (const hotel of UYUNI_HOTELS) for (const slot of [0, 1]) {
    const inside = uyuniHotelBedSlot("hotel-" + hotel.id, slot);
    const outside = uyuniHotelBedSlot("hotel-" + hotel.id + "-chaise", slot);
    const quilt = surfaceAt(bed, inside.x, inside.z);
    assert.ok(Math.abs(quilt - 1.36) <= .08, `${inside.spotId}/${slot} quilt at ${quilt}`);
    for (const rest of [inside, outside]) {
      const eye = new THREE.Vector3(rest.x, rest.avatarY + 1.42 * Math.sin(rest.incline) + .16,
        rest.z + 1.42 * Math.cos(rest.incline));
      const support = surfaceAt(rest === inside ? bed : chaise, eye.x, eye.z);
      assert.ok(eye.y - support > .12, `${rest.spotId}/${slot} eye clearance ${eye.y - support}`);
      const sight = new THREE.Raycaster(eye, new THREE.Vector3(0, 0, -1), .1, 16);
      const blocker = sight.intersectObjects(Object.values(models))[0];
      assert.ok(!blocker, `${rest.spotId}/${slot} view blocked by ${blocker?.object.name}`);
    }
  }
});

test("late downloads after leaving release their GLBs and failed requests keep the matching furniture", async () => {
  const requests = new Map(), released = [];
  class Loader {
    setMeshoptDecoder() { return this; }
    loadAsync(url) {
      const request = Promise.withResolvers();
      requests.set(url.split("/luna-")[1].split("-mobile")[0], request);
      return request.promise;
    }
  }
  const { installUyuniLodge } = await lodgeModule({
    GLTFLoader: Loader, assetLoader: loader => loader, assetUrl: assets.assetUrl, MeshoptDecoder,
    lightLodge() {}, lodgeHalos: () => new THREE.Group(), disposeModel: group => released.push(group),
  });
  const root = new THREE.Group();
  const placeholder = name => {
    const node = new THREE.Group(); node.name = "uyuni-hotel-" + name;
    root.add(node);
    return node;
  };
  const bed = placeholder("mattresses"), sofa = placeholder("sofa-seats");
  function model() {
    const scene = new THREE.Group();
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map: new THREE.Texture() })));
    return { scene };
  }
  const lodge = installUyuniLodge(root);
  assert.equal(requests.size, 2);
  requests.get("bed").reject(new Error("offline"));
  requests.get("arch").resolve(model());
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(bed.visible && sofa.visible);
  assert.ok(root.getObjectByName("uyuni-luna-arch"));
  requests.get("sofa").resolve(model());
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(!sofa.visible && bed.visible);
  const installed = root.getObjectByName("uyuni-luna");
  const pending = [...requests.values()].slice(-2);
  const late = pending.map(model);
  lodge.dispose(); lodge.dispose();
  pending.forEach((request, i) => request.resolve(late[i]));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(installed.children.length, 2);
  assert.equal(requests.size, 5);
  assert.equal(released.length, 3);
  assert.ok(released.includes(installed) && late.every(({ scene }) => released.includes(scene)));
});
