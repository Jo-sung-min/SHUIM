import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import vm from "node:vm";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { hotSpring } from "./beach-world-fixture.mjs";
import { assets } from "./assets-fixture.mjs";
import { readAssetBytes } from "./asset-bytes-fixture.mjs";

async function load(file, dependencies, names) {
  const source = stripTypeScriptTypes(await readFile(new URL(`../lib/beach/${file}.ts`, import.meta.url), "utf8"), { mode: "transform" })
    .replace(/^import\s+[\s\S]*?from\s+["'][^"']+["'];?\r?$/gm, "").replace(/\bexport\s+(?=function\b|const\b|class\b)/g, "");
  return vm.runInNewContext(`${source}\n({${names.join(",")}})`, { THREE, ...dependencies });
}

const layout = await load("garden-layout", hotSpring, ["GARDEN_POND_BENCHES", "GROUND_Y", "HALL", "HALL_BENCH_HEIGHT", "GARDEN_HALL_SPOTS",
  "WISTERIA_BENCH_ID", "GARDEN_PHOTO_ZONE", "LAKE", "GARDEN_SEATS"]);
const courts = await load("garden-photo-zone", layout, ["SPRING_PHOTO_COURTS"]);
const chairPath = "/garden/models/noel-boucle-chair-mobile-v1.glb";
const chairUrl = "https://cdn.sorow.co.kr" + chairPath;
const loadFurniture = Loader => load("garden-furniture", { ...layout, ...courts, ...assets,
  GLTFLoader: Loader, MeshoptDecoder }, ["GardenFurniture"]);

for (const mobile of [false, true]) test(`${mobile ? "mobile" : "desktop"} GLBs stream sequentially and one chair draw meets all 24 hall seat anchors`, async () => {
  const expectedPath = mobile ? chairPath.replace("noel-", "noel-lite-") : chairPath;
  const expectedUrl = assets.assetUrl(expectedPath);
  globalThis.self ??= globalThis;
  globalThis.createImageBitmap = async blob => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    assert.ok((bytes[0] === 255 && bytes[1] === 216) || Buffer.from(bytes).toString("ascii", 8, 12) === "WEBP");
    return { width: 1, height: 1, close() {} };
  };
  const requests = [];
  class LocalLoader extends GLTFLoader {
    loadAsync(url) {
      const request = (url === expectedUrl ? readAssetBytes(expectedPath) : readFile(new URL(`../public${url}`, import.meta.url))).then(bytes => {
        assert.ok(bytes.length < 1_000_000, url);
        return this.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
      });
      requests.push(request);
      return request;
    }
  }
  assert.equal(assets.assetUrl(chairPath), chairUrl);
  const { GardenFurniture } = await loadFurniture(LocalLoader);
  const scene = new THREE.Scene();
  let chairs = 0, bench = 0;
  const furniture = new GardenFurniture(scene, () => chairs++, () => bench++, mobile);
  for (let i = 0; i < 3; i++) {
    furniture.update(0, -11); furniture.update(0, -11);
    assert.equal(requests.length, i + 1);
    await requests[i]; await new Promise(resolve => setImmediate(resolve));
  }
  furniture.update(0, -11); assert.equal(requests.length, 3);
  assert.equal(bench, 1); assert.equal(chairs, 0);
  furniture.update(0, 62); await requests[3]; await new Promise(resolve => setImmediate(resolve));
  assert.equal(chairs, 1); scene.updateMatrixWorld(true);
  const batch = scene.getObjectByName("garden-boucle-chairs");
  assert.ok(batch.isInstancedMesh && batch.material.map);
  assert.equal(batch.layers.isEnabled(2), !mobile);
  assert.equal(batch.count, 24);
  assert.ok(batch.geometry.index.count / 3 <= (mobile ? 1500 : 3000), "keep 24 mobile seats within 36k triangles");
  batch.geometry.computeBoundingBox();
  const seats = layout.GARDEN_SEATS.filter(s => layout.GARDEN_HALL_SPOTS.includes(s.spotId));
  for (const [index, seat] of seats.entries()) {
    const pose = new THREE.Matrix4();
    batch.getMatrixAt(index, pose);
    const bounds = batch.geometry.boundingBox.clone().applyMatrix4(pose);
    assert.ok(Math.abs(bounds.min.y - seat.baseY) < .005, "feet touch the tier");
    assert.ok(bounds.max.y - seat.baseY > 1.45, "a high back frames the seated avatar");
    assert.ok(bounds.max.x - bounds.min.x >= 1.85, "leave room between the padded arms");
    assert.ok(bounds.min.z > seat.z - .675, "the armchair clears the desk");
    assert.ok(bounds.min.x > 2 || bounds.max.x < -2, "the central stair stays open");
    const legs = new THREE.Raycaster(new THREE.Vector3(seat.x, seat.avatarY + .12, seat.z - .53), new THREE.Vector3(0,-1,0), 0, .18);
    const support = legs.intersectObject(batch)[0];
    assert.ok(support && Math.abs(support.point.y - seat.avatarY) < .035, "the cushion supports outstretched legs");
    const behind = new THREE.Raycaster(new THREE.Vector3(seat.x, seat.avatarY + .34, seat.z), new THREE.Vector3(0,0,1), 0, .85);
    const back = behind.intersectObject(batch)[0];
    assert.ok(back && back.distance > .12 && back.distance < .24, `${seat.id} sits snug against the backrest`);
    behind.ray.direction.z = -1;
    assert.equal(behind.intersectObject(batch).length, 0, "the chair faces the lake");
  }
  const pergola = scene.getObjectByName("garden-wisteria-bench-1");
  for (const seat of layout.GARDEN_SEATS.filter(s => s.spotId === layout.WISTERIA_BENCH_ID || seats.includes(s))) {
    const object = seat.spotId === layout.WISTERIA_BENCH_ID ? pergola : batch;
    const ray = new THREE.Raycaster(new THREE.Vector3(seat.x, seat.avatarY + .12, seat.z), new THREE.Vector3(0, -1, 0), 0, .24);
    const hit = ray.intersectObject(object, true)[0];
    assert.ok(hit && Math.abs(hit.point.y - seat.avatarY) < .015, seat.id);
  }
  let disposed = 0;
  for (const item of [batch, batch.geometry, batch.material, batch.material.map]) item.addEventListener("dispose", () => disposed++);
  furniture.dispose(); furniture.dispose();
  assert.equal(disposed, 4); assert.equal(scene.children.length, 0);
});

test("missing, malformed and late chair models leave the seating fallback intact", async () => {
  for (const mode of ["missing", "malformed", "late"]) {
    let finish, replaced = 0, released = 0;
    const parent = new THREE.Group(), scene = new THREE.Group();
    const geometry = new THREE.BoxGeometry(), material = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
    geometry.addEventListener("dispose", () => released++);
    if (mode === "late") scene.add(new THREE.Mesh(geometry, material));
    class Delay extends GLTFLoader {
      loadAsync(url) {
        assert.equal(url,chairUrl);
        return new Promise((resolve,reject) => {
          finish = () => mode === "missing" ? reject(new Error("offline")) : resolve({ scene });
        });
      }
    }
    const { GardenFurniture } = await loadFurniture(Delay);
    const furniture = new GardenFurniture(parent, () => replaced++, () => {});
    furniture.update(layout.HALL.x,layout.HALL.z);
    if (mode === "late") furniture.dispose();
    finish(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(replaced,0);
    assert.equal(parent.getObjectByName("garden-boucle-chairs"),undefined);
    furniture.dispose();
    if (mode === "late") assert.equal(released,1);
  }
});
