import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { assets } from "./assets-fixture.mjs";
import { readAssetBytes } from "./asset-bytes-fixture.mjs";
import { hotSpring } from "./beach-world-fixture.mjs";

async function loadModule(file, dependencies, exports) {
  const typed = await readFile(new URL(file, import.meta.url), "utf8");
  const source = stripTypeScriptTypes(typed)
    .replace(/^import\s+[^\n]+\n/gm, "")
    .replace(/\bexport\s+(?=(?:async\s+)?function\b|const\b|class\b)/g, "");
  const context = { ...hotSpring, ...dependencies };
  vm.runInNewContext(`${source}\nglobalThis.api = { ${exports.join(", ")} };`, context);
  return context.api;
}

const textiles = await loadModule("../lib/beach/shelter-textiles.ts", { THREE }, ["createShelterDuvetGeometry", "createShelterPillowGeometry", "createShelterTextileMaterial"]);
const shelters = await loadModule("../lib/beach/shelters.ts", { THREE, RoundedBoxGeometry, ...textiles }, ["SHELTERS", "SHELTER_SEATS", "SHELTER_COLLIDERS", "buildShelters", "BED_CAPACITY", "bedSlot", "claimedBedSlot"]);
const { SHELTERS, SHELTER_SEATS, SHELTER_COLLIDERS } = shelters;
const { disposeModel } = await loadModule("../lib/beach/campfire-model.ts", { THREE }, ["disposeModel"]);
const furnitureWith = (Loader) => loadModule("../lib/beach/shelter-furniture.ts",
  { THREE, ...shelters, ...assets, GLTFLoader: Loader, MeshoptDecoder, disposeModel }, ["loadShelterFurniture"]);
const { findClearApproach, findWalkingPath, resolveWalls } = await loadModule("../lib/beach/navigation.ts", {}, ["findClearApproach", "findWalkingPath", "resolveWalls"]);
const { buildNightLights } = await loadModule("../lib/beach/night-lights.ts", { THREE }, ["buildNightLights"]);
const benches = await loadModule("../lib/beach/fire-benches.ts", { THREE, RoundedBoxGeometry }, ["FIRE_BENCH_SEATS", "FIRE_BENCH_REACH", "claimedFireBenchSlot", "buildFireBenches"]);
const { Cove, CAMPFIRE } = await loadModule("../lib/beach/cove.ts", { THREE, ...shelters, ...benches, buildNightLights }, ["Cove", "CAMPFIRE"]);
const stargazing = await loadModule("../lib/beach/stargazing.ts", { THREE }, ["STARGAZING", "claimedStargazingSlot"]);
const { BeachEngine, PLACEMENT } = await loadModule("../lib/beach/engine.ts", {
  THREE, ...shelters, ...stargazing, ...benches, findClearApproach, findWalkingPath, resolveWalls, CAMPFIRE, CHAR_ANIM: { idle: { from: 0, length: 4 }, walk: { from: 4, length: 6 } },
}, ["BeachEngine", "PLACEMENT"]);
const backendSource = await readFile(new URL("../../backend/src/main/java/kr/co/shuim/beach/BeachRoom.java", import.meta.url), "utf8");
const boundValue = (name) => Number(backendSource.match(new RegExp(`\\b${name} = (-?\\d+(?:\\.\\d+)?)`))?.[1]);
const bounds = { minX: boundValue("MIN_X"), maxX: boundValue("MAX_X"), minZ: boundValue("MIN_Z"), maxZ: boundValue("MAX_Z") };
assert.ok(Object.values(bounds).every(Number.isFinite), "BeachRoom publishes finite movement bounds");

const scene = new THREE.Scene();
const obstacles = [];
const { shelterMeshes } = new Cove(scene, obstacles);
obstacles.push(...PLACEMENT.filter((p) => p.r).map(({ x, z, r }) => ({ x, z, r })), { ...CAMPFIRE, r: 1.35 });

function createWalker(x, z, yaw = Math.PI) {
  const restEvents = [];
  const engine = Object.assign(Object.create(BeachEngine.prototype), {
    mapId: "beach", uyuni: null,
    disposed: false,
    self: { x, z, yaw, moving: false, pitch: 0, bobT: 0 },
    bounds, obstacles, keys: new Set(), move: { x: 0, y: 0 }, auto: null, faceGoal: null, view: "first",
    restSeat: null, returnFromSeat: null, lastRestState: "", eyeHeight: 1.55,
    players: new Map(), skyRest: null, lastStargazingState: "",
    camera: { position: new THREE.Vector3(), rotation: new THREE.Euler(), aspect: 16 / 9 },
    look: { active: false, moved: false },
    sky: { position: new THREE.Vector3() },
    handlers: { onJoystick() {}, onRestChange(value) { restEvents.push(value); } },
  });
  return { engine, restEvents };
}

function walk(engine, frames, yaw) {
  engine.self.yaw = yaw;
  engine.keys = new Set(["w", "Shift"]);
  for (let i = 0; i < frames; i++) engine.updateSelf(0.05);
  engine.keys.clear();
  engine.updateSelf(0.05);
}

test("fire approach avoids real benches from the star circle and all cardinal directions", async () => {
  const starts = [[7, 10.8], [0, 3], [9, 12], [0, 22], [-9, 12]];
  for (const aspect of [390 / 844, 16 / 9]) {
    for (const [x, z] of starts) {
      const { engine } = createWalker(x, z);
      engine.camera.aspect = aspect;
      const arrival = engine.walkToFire();
      const target = engine.auto.path[0];
      const description = `${aspect < 0.75 ? "mobile" : "desktop"} from (${x}, ${z})`;
      const targetRadius = Math.hypot(target.x - CAMPFIRE.x, target.z - CAMPFIRE.z);
      assert.ok(targetRadius >= 3.2 - 1e-8 && targetRadius <= 4.6, `${description} keeps a usable viewing distance`);
      if (aspect < 0.75) assert.ok(Math.abs(targetRadius - 4.2) < 1e-8, `${description} preserves the wider mobile view`);
      for (let i = 0; i <= 100; i++) {
        const px = x + (target.x - x) * i / 100, pz = z + (target.z - z) * i / 100;
        for (const obstacle of obstacles) {
          assert.ok(Math.hypot(px - obstacle.x, pz - obstacle.z) >= obstacle.r + 0.35 - 1e-5, `${description} has a clear route around the benches`);
        }
      }
      for (let frame = 0; frame < 600 && engine.auto; frame++) engine.stepAuto(0.05);
      if (engine.auto) engine.cancelAutoWalk();
      assert.equal(await arrival, "arrived", `${description} arrives without a detour loop`);
      assert.ok(Math.hypot(engine.self.x - CAMPFIRE.x, engine.self.z - CAMPFIRE.z) <= 5, `${description} stays inside the server interaction radius`);
    }
  }
});

test("each ocean-facing shelter and its seats stay inside the server's walkable beach", () => {
  assert.ok(SHELTERS.length >= 3);
  for (const shelter of SHELTERS) {
    assert.ok(shelter.x - shelter.width / 2 > bounds.minX + 0.4);
    assert.ok(shelter.x + shelter.width / 2 < bounds.maxX - 0.4);
    assert.ok(shelter.z - shelter.depth / 2 > bounds.minZ + 0.3);
    assert.ok(shelter.z + shelter.depth / 2 < bounds.maxZ - 0.4);
    const seats = SHELTER_SEATS.filter((seat) => seat.shelterId === shelter.id);
    assert.ok(seats.length > 1);
    for (const seat of seats) {
      assert.equal(seat.yaw, Math.sign(seat.x - shelter.x) * Math.PI / 2, "the two sofas face one another across the lounge");
      assert.ok(Math.abs(seat.x - shelter.x) < shelter.width / 2 - 0.4);
      assert.ok(Math.abs(seat.z - shelter.z) < shelter.depth / 2 - 0.4);
    }
  }
});

test("furniture swaps leave missing models, rugs and bedside lanterns in their shared batches", () => {
  const panorama = new THREE.Texture();
  const { replaceShelterFurniture, shelterMeshes: room } = new Cove(new THREE.Scene(), [], panorama);
  const prints = room.getObjectByName("shelters-seascapes");
  assert.equal(prints.count, SHELTERS.length * 2);
  assert.equal(prints.material.uniforms.uPhoto.value, panorama);
  room.updateMatrixWorld(true);
  const batches = room.children.filter(node => node.name.startsWith("shelters-"));
  const meshes = ["timber", "weave", "cushions", "duvets", "pillows", "rattan-glow"].map(name => room.getObjectByName("shelters-" + name));
  const height = (x, z) => new THREE.Raycaster(new THREE.Vector3(x, 1.8, z), new THREE.Vector3(0, -1, 0))
    .intersectObjects(meshes, false)[0]?.point.y ?? 0;
  const check = (table, bed, sofa) => {
    for (const { x, z } of SHELTERS) {
      assert.equal(height(x, z - 3.95) > 0.6, table);
      assert.ok(height(x, z - 3.95) > 0.22, "the rug remains beneath the table");
      for (const offset of [-1.9, 0, 1.9]) assert.equal(height(x + offset, z + 2) > 0.8, bed);
      for (const side of [-1, 1]) {
        assert.equal(height(x + side * 4.08, z - 4.35) > 0.6, sofa);
        assert.ok(height(x + side * 3.6, z + 2.9) > 1, "bedside lamp stays on its own table");
      }
    }
  };
  check(true, true, true);
  replaceShelterFurniture("table");
  check(false, true, true);
  replaceShelterFurniture("bed");
  replaceShelterFurniture("bed");
  check(false, false, true);
  replaceShelterFurniture("sofa");
  check(false, false, false);
  assert.equal(room.getObjectByName("shelters-duvets").count, 0);
  assert.equal(room.getObjectByName("shelters-pillows").visible, false);
  assert.deepEqual(room.children.filter(node => node.name.startsWith("shelters-")), batches);
});

test("the three packed cabin models match every seat, lying pose and coffee table", async () => {
  const requests = [];
  class VerifiedLoader extends GLTFLoader {
    constructor() {
      super();
      this.register(() => ({ name: "test-images", async loadTexture() { return new THREE.Texture(); } }));
    }
    loadAsync(url) {
      assert.equal(new URL(url).origin, "https://cdn.sorow.co.kr");
      const request = readAssetBytes(new URL(url).pathname).then(bytes => this.parseAsync(
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), ""));
      requests.push(request);
      return request;
    }
  }
  const { loadShelterFurniture } = await furnitureWith(VerifiedLoader);
  const { replaceShelterFurniture, shelterMeshes: room } = new Cove(new THREE.Scene(), []);
  await loadShelterFurniture(room, replaceShelterFurniture, () => false);
  await Promise.all(requests);
  room.updateMatrixWorld(true);
  const batch = kind => room.getObjectByName("shelters-tide-" + kind);
  for (const [kind, count] of Object.entries({ bed: shelters.BED_CAPACITY, sofa: 2, table: 1 })) {
    assert.ok(batch(kind)?.isInstancedMesh);
    assert.equal(batch(kind).count, SHELTERS.length * count);
  }
  assert.equal(room.getObjectByName("shelters-contact-shadows").count, (shelters.BED_CAPACITY + 3) * SHELTERS.length);
  assert.equal(room.getObjectByName("shelters-duvets").count, 0);
  const check = (kind, x, z, target, tolerance) => {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 2, z), new THREE.Vector3(0, -1, 0));
    const y = ray.intersectObject(batch(kind))[0]?.point.y;
    assert.ok(Math.abs(y - target) < tolerance, `${kind} at (${x}, ${z}) height ${y}, expected ${target} ± ${tolerance}`);
  };
  for (const seat of SHELTER_SEATS) check("sofa", seat.x, seat.z, 0.70, 0.035);
  for (const { id, x, z } of SHELTERS) {
    check("table", x + 0.85, z - 3.95, 0.72, 0.03);
    for (let i = 0; i < shelters.BED_CAPACITY; i++) {
      const slot = shelters.bedSlot("hut-" + id, i);
      const chest = slot.avatarY + 0.7 * Math.sin(slot.incline);
      check("bed", slot.x, slot.z + 0.7 * Math.cos(slot.incline), chest + 0.05, 0.05);
    }
  }
});

test("missing or late furniture leaves its fallback alone and releases late resources", async () => {
  const room = new THREE.Scene(), replaced = [];
  let gone = false, cleaned = 0;
  class PartialLoader extends GLTFLoader {
    async loadAsync(url) {
      if (url.includes("tide-table")) throw new Error("offline");
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map: new THREE.Texture() }));
      if (url.includes("tide-bed")) {
        for (const resource of [mesh.geometry, mesh.material, mesh.material.map]) resource.addEventListener("dispose", () => cleaned++);
        await new Promise(resolve => setImmediate(resolve));
      }
      return { scene: new THREE.Group().add(mesh) };
    }
  }
  const { loadShelterFurniture } = await furnitureWith(PartialLoader);
  await loadShelterFurniture(room, kind => { replaced.push(kind); gone = true; }, () => gone);
  assert.deepEqual(replaced, ["sofa"]);
  assert.deepEqual(room.children.map(node => node.name).sort(), ["shelters-contact-shadows", "shelters-tide-sofa"]);
  assert.equal(room.getObjectByName("shelters-contact-shadows").count, 2 * SHELTERS.length);
  assert.equal(cleaned, 3);
});

test("walkers follow the actual cabin landing, rug, step and threshold above the sand", () => {
  scene.updateMatrixWorld(true);
  const surfaces = ["deck", "timber", "weave"].map(name => shelterMeshes.getObjectByName("shelters-" + name));
  for (const shelter of SHELTERS) {
    const front = shelter.z - shelter.depth / 2;
    const { engine } = createWalker(shelter.x, front - 1.5);
    for (const [offset, distance, height] of [
      [0, 1.5, 0], [0, 1.35, 0.08], [0, 0.9, 0.102], [0, 0.3, 0.102],
      [0, 0.14, 0.09], [0, 0.05, 0.15], [0, -0.12, shelter.floorY],
      [-2.35, 0.9, 0], [2.35, 0.45, 0.09],
    ]) {
      const x = shelter.x + offset, z = front - distance;
      const ray = new THREE.Raycaster(new THREE.Vector3(x, 0.3, z), new THREE.Vector3(0, -1, 0));
      const top = ray.intersectObjects(surfaces, false)[0]?.point.y ?? 0;
      assert.ok(Math.abs(top - height) < 0.001, `${shelter.id} at (${x}, ${z}) surface ${top}, expected ${height}`);
      assert.equal(engine.deckHeight(x, z), height);
    }
  }
});

test("players enter through the central doorway, reach both sofa aisles and walk back out", () => {
  for (const shelter of SHELTERS) {
    for (const seat of SHELTER_SEATS.filter((candidate) => candidate.shelterId === shelter.id)) {
      const front = shelter.z - shelter.depth / 2;
      const side = Math.sign(seat.x - shelter.x);
      const { engine } = createWalker(shelter.x, front - 0.7);
      walk(engine, 5, Math.PI);
      const entranceZ = engine.self.z;
      assert.ok(entranceZ > front + 0.55 && entranceZ < front + 0.9, "a clear turning space remains between the door and table");
      walk(engine, 9, side < 0 ? Math.PI / 2 : -Math.PI / 2);
      const aisleX = engine.self.x;
      assert.ok(Math.abs(aisleX - shelter.x) > 2.2, "the doorway connects to either side of the coffee table");
      const approachFrames = Math.round((seat.z - entranceZ) / 0.256);
      walk(engine, approachFrames, Math.PI);
      assert.ok(Math.abs(engine.self.z - seat.z) < 0.15, `${seat.id} has a usable entrance`);
      assert.equal(engine.nearbySeat()?.id, seat.id, `${seat.id} can be reached from its entrance`);
      assert.ok(Math.abs(engine.self.x - aisleX) < 1e-8);
      walk(engine, approachFrames, 0);
      walk(engine, 9, side < 0 ? -Math.PI / 2 : Math.PI / 2);
      assert.ok(Math.abs(engine.self.x - shelter.x) < 1e-8);
      walk(engine, 6, 0);
      assert.ok(engine.self.z < front - 0.7, `${seat.id} has a usable exit`);
    }
  }
});

test("sofas, bedside tables and coffee tables are solid while the bed approach stays open", () => {
  for (const shelter of SHELTERS) {
    const bedZ = shelter.z + 1.6, loungeZ = shelter.z - 1.8;
    for (const side of [-1, 1]) {
      const tableX = shelter.x + side * 3.6;
      const { engine } = createWalker(tableX, bedZ + 0.1);
      walk(engine, 6, Math.PI);
      assert.ok(engine.self.z <= bedZ + 0.501, "a bedside table blocks walking through its front");
      const sofa = createWalker(shelter.x + side * 2.25, loungeZ - 2.1).engine;
      walk(sofa, 10, side < 0 ? Math.PI / 2 : -Math.PI / 2);
      assert.ok(Math.abs(sofa.self.x - shelter.x) <= 2.951, "the sofa blocks walking across its cushions");
    }
    const coffee = createWalker(shelter.x, loungeZ - 3.5).engine;
    walk(coffee, 12, Math.PI);
    assert.ok(coffee.self.z <= loungeZ - 2.999, "the coffee table blocks walking through its front");
    const { engine } = createWalker(shelter.x - 2.25, bedZ - 0.95);
    walk(engine, 17, -Math.PI / 2);
    assert.ok(engine.self.x > shelter.x + 2, "guests can cross behind the coffee table to all three bed places");
    assert.ok(Math.abs(engine.self.z - (bedZ - 0.95)) < 1e-8);
  }
});

test("walls and bed frame stop walking at maximum sprint step without sealing the opening", () => {
  for (const shelter of SHELTERS) {
    for (const direction of [-1, 1]) {
      const { engine } = createWalker(shelter.x + direction * 3.8, shelter.z + 0.15);
      walk(engine, 30, direction < 0 ? Math.PI / 2 : -Math.PI / 2);
      assert.ok(Math.abs(engine.self.x - shelter.x) <= shelter.width / 2 - 0.54);
      assert.ok(Math.abs(engine.self.x - shelter.x) > shelter.width / 2 - 0.6, "the side wall itself stops the clear side aisle");
    }
    const bedZ = shelter.z + 1.6;
    const { engine } = createWalker(shelter.x, bedZ - 0.95);
    walk(engine, 30, Math.PI);
    assert.ok(engine.self.z <= bedZ - 0.749, "the bed frame stays solid until the player chooses to lie down");
    let x = shelter.x, z = shelter.z + shelter.depth / 2 + 1;
    for (let i = 0; i < 30; i++) [x, z] = resolveWalls(x, z - 0.256, SHELTER_COLLIDERS);
    assert.ok(z >= shelter.z + shelter.depth / 2 + 0.349, "back wall blocks entry from behind");
  }
});

test("the glass front admits the sea view while it still stops walking through it", () => {
  scene.updateMatrixWorld(true);
  const roomMeshes = shelterMeshes.children.filter(node => node.name.startsWith("shelters-") && !node.material.transparent);
  assert.ok(roomMeshes.some(node => node.name === "shelters-walls"), "the sightline includes the solid walls");
  for (const shelter of SHELTERS) {
    const front = shelter.z - shelter.depth / 2;
    for (const offset of [-2.8, 0, 2.8]) {
      const view = new THREE.Raycaster(new THREE.Vector3(shelter.x + offset, 1.6, front + 1.5), new THREE.Vector3(0, 0, -1), 0.05, 2);
      assert.equal(view.intersectObjects(roomMeshes, false).length, 0, "door and both actual window openings reveal the beach at eye level");
      if (offset !== 0) {
        const { engine } = createWalker(shelter.x + offset, front - 0.7);
        walk(engine, 8, Math.PI);
        assert.ok(engine.self.z <= front - 0.349, "window sill walls cannot be used as doorways");
      }
    }
  }
});

test("each house has a tall glass gable and a solid hearth without losing a walking route", () => {
  scene.updateMatrixWorld(true);
  const named = (name) => shelterMeshes.getObjectByName(name);
  assert.equal(named("shelter-glass-gable").count, SHELTERS.length);
  assert.equal(named("shelter-glass-gable").material.transparent, true);
  assert.equal(named("shelters-stove-flames").count, SHELTERS.length);
  const roof = new THREE.Box3().setFromObject(named("shelters-roof"));
  assert.ok(roof.max.y > 7 && roof.max.y < 7.5, `the ridge clears the room and stays under the lantern lines: ${roof.max.y}`);
  for (const shelter of SHELTERS) for (const side of [-1, 1]) {
    const [x] = resolveWalls(shelter.x + side * 4.82, shelter.z - 1.35, SHELTER_COLLIDERS);
    assert.ok(Math.abs(x - (shelter.x + side * 4.82)) > 0.1, "the hearth and the console are solid");
    const up = new THREE.Raycaster(new THREE.Vector3(shelter.x, 1.8, shelter.z - 0.5), new THREE.Vector3(0, 1, 0), 0, 3.5);
    assert.equal(up.intersectObject(named("shelters-roof"), false).length, 0, "the middle of the room is open well above head height");
    const eaves = new THREE.Raycaster(new THREE.Vector3(shelter.x + side * 4.8, 3.9, shelter.z + 1.5), new THREE.Vector3(side, 0, 0), 0, 1);
    assert.ok(eaves.intersectObject(named("shelters-walls"), false).length > 0, "no strip of sky shows between the side walls and the taller roof");
  }
});

test("all rear walls remain closed while the outside aisle leads to the cave entrance", () => {
  scene.updateMatrixWorld(true);
  const roomMeshes = shelterMeshes.children.filter(node => node.name.startsWith("shelters-"));
  for (const house of SHELTERS) {
    const view = new THREE.Raycaster(new THREE.Vector3(house.x + 3.9, 1.6, house.z + house.depth / 2 - 0.6), new THREE.Vector3(0, 0, 1), 0.05, 1.2);
    const hits = view.intersectObjects(roomMeshes, false);
    assert.ok(hits.length > 0, "a continuous timber wall closes the former rear doorway in every house");
    let x = house.x + 3.9, z = house.z + house.depth / 2 - 0.6;
    for (let frame = 0; frame < 8; frame++) [x, z] = resolveWalls(x, z + 0.256, SHELTER_COLLIDERS);
    assert.ok(z <= house.z + house.depth / 2 - 0.549, "the visible rear wall also blocks walking");
  }
  const { engine } = createWalker(6.5, 19);
  walk(engine, 56, Math.PI);
  assert.ok(Math.abs(engine.self.x - 6.5) < 1e-8 && Math.abs(engine.self.z - 33.336) < 1e-8,
    "guests walk between the houses to the external cave mouth without entering a bedroom");
  const atMouth = engine.collide(6.5, 33.5);
  assert.ok(Math.abs(atMouth[0] - 6.5) < 1e-8 && Math.abs(atMouth[1] - 33.5) < 1e-8,
    "the cave threshold remains clear of house walls and restored furniture");
  walk(engine, 56, 0);
  assert.ok(Math.abs(engine.self.x - 6.5) < 1e-8 && Math.abs(engine.self.z - 19) < 1e-8,
    "the same outdoor path provides a clear return to the beach");
});

test("all sofa seats lower the viewpoint, face the lounge and allow getting up or walking away", () => {
  for (const seat of SHELTER_SEATS) {
    const { engine, restEvents } = createWalker(seat.x + Math.sin(seat.yaw) * -1.25, seat.z);
    const start = { x: engine.self.x, z: engine.self.z };
    const standingEye = engine.deckHeight(start.x, start.z) + 1.55;
    engine.toggleRest();
    assert.equal(engine.restSeat.id, seat.id);
    assert.equal(engine.self.x, seat.x);
    assert.equal(engine.self.z, seat.z);
    assert.equal(engine.self.yaw, seat.yaw);
    for (let i = 0; i < 20; i++) engine.updateSelf(0.05);
    assert.ok(engine.camera.position.y < standingEye - 0.2);
    assert.equal(restEvents.at(-1).seated, true);
    engine.toggleRest();
    assert.equal(engine.restSeat, null);
    assert.equal(engine.self.x, start.x);
    assert.equal(engine.self.z, start.z);
    const clear = engine.collide(engine.self.x, engine.self.z);
    assert.equal(clear[0], start.x);
    assert.equal(clear[1], start.z);
    engine.toggleRest();
    walk(engine, 1, 0);
    assert.equal(engine.restSeat, null, "walking automatically gets the player up");
    assert.ok(engine.self.z < start.z);
    assert.equal(restEvents.at(-1).seated, false);
  }
});

test("players cannot sit through the outside side or back walls", () => {
  for (const shelter of SHELTERS) {
    for (const [x, z] of [
      [shelter.x - shelter.width / 2 - 0.1, shelter.z + 0.9],
      [shelter.x + shelter.width / 2 + 0.1, shelter.z + 0.9],
      [shelter.x, shelter.z + shelter.depth / 2 + 0.1],
    ]) {
      const { engine } = createWalker(x, z);
      engine.toggleRest();
      assert.equal(engine.restSeat, null);
      assert.equal(engine.self.x, x);
      assert.equal(engine.self.z, z);
    }
  }
});
