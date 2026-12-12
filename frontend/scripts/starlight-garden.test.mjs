import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";

async function load(file, names, dependencies = {}) {
  const typed = await readFile(new URL(`../lib/beach/${file}.ts`, import.meta.url), "utf8");
  const source = stripTypeScriptTypes(typed, { mode: "transform" })
    .replace(/^import\s+[^\n]+\n/gm, "").replace(/\bexport\s+(?=function\b|const\b|class\b)/g, "");
  return vm.runInNewContext(`${source}\n({${names.join(",")}})`, { THREE, ...dependencies });
}
const { buildStarlightPond, bridgeHeight, inStarlightWater } =
  await load("starlight-pond", ["buildStarlightPond", "bridgeHeight", "inStarlightWater"]);
const { buildStarlightWillow } = await load("starlight-willow", ["buildStarlightWillow"]);
const { seededRandom } = await load("bamboo-trail", ["seededRandom"]);
const { starlightSky } = await load("starlight-sky", ["starlightSky"]);
const { buildStarlightLandscape } = await load("starlight-landscape", ["buildStarlightLandscape"], { seededRandom, starlightSky });
const { BambooFestivalToys } = await load("bamboo-festival-toys", ["BambooFestivalToys"]);

test("the full walking lane connects both landings without a gap or a shortcut across the pond", () => {
  for (const x of [-1.34, 0, 1.34]) for (let i = -800; i <= 200; i++) {
    assert.equal(inStarlightWater(x, i / 100), false, `obstruction at ${x}, ${i / 100}`);
  }
  for (const side of [-1, 1]) {
    assert.equal(inStarlightWater(1.6 * side, -2.7), true, "outside the railing");
    assert.equal(inStarlightWater(2.9 * side, -10), false, "on the island");
    assert.equal(inStarlightWater(4 * side, -10), true, "past the island");
    assert.equal(inStarlightWater(14 * side, -6), false, "dry bank");
  }
  assert.equal(inStarlightWater(0, -13.2), true, "the back of the island stays closed");
  assert.equal(bridgeHeight(-7), 0);
  assert.equal(bridgeHeight(1.6), 0);
  assert.ok(Math.abs(bridgeHeight(-2.7) - .83) < .001);
});

for (const mobile of [true, false]) test(`pond and willow share one clock, fit the island and release their resources (${mobile ? "mobile" : "desktop"})`, () => {
  const scene = new THREE.Scene(), time = { value: 0 };
  const pond = buildStarlightPond(scene, time, mobile), tree = buildStarlightWillow(scene, time, mobile);
  tree.root.position.set(0, 0, -10);
  scene.updateMatrixWorld(true);
  const water = scene.getObjectByName("starlight-water"), island = scene.getObjectByName("willow-island");
  const surface = new THREE.Box3().setFromObject(water);
  assert.ok(surface.min.distanceTo(new THREE.Vector3(-13, -.035, -13.2)) < .001);
  assert.ok(surface.max.distanceTo(new THREE.Vector3(13, -.035, 1.2)) < .001);
  assert.ok(new THREE.Box3().setFromObject(island).containsPoint(tree.root.position));
  const crown = new THREE.Box3().setFromObject(tree.root);
  assert.ok(crown.min.x < -9 && crown.max.x > 9 && crown.max.y > 12 && crown.max.y < 17);
  assert.equal(water.material.uniforms.uTime, time);
  assert.equal(scene.getObjectByName("willow-buds").material.uniforms.uTime, time);

  const bridge = scene.getObjectByName("arched-cedar-bridge");
  for (const z of [-6.6, -5, -2.6, -.4, 1.2]) {
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 3, z), new THREE.Vector3(0, -1, 0));
    const [hit] = ray.intersectObject(bridge);
    assert.ok(hit && Math.abs(hit.point.y - bridgeHeight(z)) < .012, `plank height at z=${z}`);
  }

  const { draws, triangles, points, segments } = measureAndRelease(scene, tree, pond);
  assert.ok(draws <= 14 && triangles <= (mobile ? 34000 : 50000), `${draws} draws, ${triangles} triangles`);
  assert.ok(points <= (mobile ? 25000 : 45000) && segments <= (mobile ? 4500 : 9000), `${points} points, ${segments} segments`);
});

for (const mobile of [true, false]) test(`the sky and landscape share the light clock and fit the ${mobile ? "mobile" : "desktop"} budget`, () => {
  const scene = new THREE.Scene(), time = { value: 0 };
  const garden = buildStarlightLandscape(scene, time, mobile);
  const sky = scene.getObjectByName("starlight-night");
  assert.equal(sky.frustumCulled, false, "sky remains visible at the edge of the walk");
  assert.equal(sky.material.side, THREE.BackSide);
  assert.equal(sky.material.depthWrite, false);
  assert.equal(sky.material.uniforms.time, time);
  assert.ok(sky.geometry.index.count / 3 <= 2400);
  const lights = scene.getObjectsByProperty("isPoints", true).find(group => group.material.uniforms.viewportHeight);
  assert.equal(lights.material.uniforms.time, time);
  garden.resize(844);
  assert.equal(lights.material.uniforms.viewportHeight.value, 844);
  const { draws, triangles, points } = measureAndRelease(scene, garden);
  assert.ok(draws <= 16 && triangles <= (mobile ? 155000 : 240000), `${draws} draws, ${triangles} triangles`);
  assert.ok(points > 0 && points <= (mobile ? 9000 : 15000), `${points} lights`);
});

async function beachEngineFixture(dependencies = {}) {
  const { BeachEngine } = await load("engine", ["BeachEngine"], {
    CHAR_ANIM: { idle: [0] }, CAMPFIRE: {}, HORIZON_MELT: "", uyuniHotelForSpot: () => null,
    isNearBambooStarlightPortal: () => false, ...dependencies,
  });
  return Object.create(BeachEngine.prototype);
}

async function gardenFixture() {
  const { buildStarlightWishes } = await load("starlight-wishes", ["buildStarlightWishes"]);
  const canvas = Object.assign(new EventTarget(), { clientWidth: 390, clientHeight: 844 });
  const window = new EventTarget(), document = new EventTarget();
  const originalError = () => {};
  const state = { released: 0 };
  const renderer = {
    debug: { onShaderError: originalError }, toneMappingExposure: 1.05,
    getContext: () => ({ isContextLost: () => false }),
    setDrawingBufferSize(w,h,dpr) { canvas.height = h*dpr; },
    render(scene,camera) {
      assert.ok(camera.position.toArray().every(Number.isFinite));
      state.scene = scene;
      state.camera = camera;
    },
  };
  let ms = 0;
  const performance = { now: () => ms };
  const frames = n => { for (let i=0; i<n; i++) garden.draw(ms+=40); };
  const { createStarlightGarden } = await load("starlight-garden", ["createStarlightGarden"], {
    buildStarlightWillow, buildStarlightLandscape, buildStarlightPond, buildStarlightWishes,
    inStarlightWater, bridgeHeight, attachStarlightLamps: () => () => {}, window, document, performance, BambooFestivalToys,
    captureScenePhoto: (renderer, scene, camera) => ({ renderer, scene, camera }),
    ResizeObserver: class { observe(){} disconnect(){} }, devicePixelRatio: 2, AbortController,
  });
  const ranges = [], flights = [];
  const avatars = { async load(){}, create: () => ({
    root: new THREE.Group(), update(_dt,pose) { state.last=pose; },
    getSparklerGrip() { return null; },
    dispose(){ this.root.removeFromParent(); state.released++; },
  }) };
  const garden = createStarlightGarden({ canvas, renderer, avatars, low:true }, {
    onNearTree: near => ranges.push(near), onFlight: active => flights.push(active),
    onError: () => assert.fail("render error"),
  });
  await Promise.resolve();
  return { garden, avatars, frames, ranges, flights, state, renderer, window, originalError, performance };
}

test("the same canvas supports the walk, writing without movement, one flight and returning the renderer", async () => {
  const { garden, frames, ranges, flights, state, renderer, window, originalError } = await gardenFixture();
  frames(1);
  garden.releaseWish("아직 입구");
  assert.deepEqual(flights, []);
  garden.move(0,1);
  frames(155);
  assert.deepEqual(ranges,[true]);
  assert.ok(state.last.z < -6.4 && state.last.z > -8, "on the island, in front of the roots");
  const before = state.last.z;
  garden.setPaused(true);
  const key = Object.assign(new Event("keydown",{cancelable:true}), { code:"KeyS" });
  window.dispatchEvent(key);
  garden.move(0,-1);
  frames(25);
  assert.equal(key.defaultPrevented,false);
  assert.equal(state.last.z,before);
  garden.releaseWish("  ");
  garden.releaseWish("모두의 평안");
  garden.setPaused(false);
  assert.deepEqual(flights,[true]);
  frames(430);
  assert.deepEqual(flights,[true,false]);
  garden.move(0,-1);
  frames(24);
  assert.deepEqual(ranges,[true,false]);
  garden.dispose(); garden.dispose();
  assert.equal(state.released,1);
  assert.equal(renderer.debug.onShaderError,originalError);
  assert.equal(renderer.toneMappingExposure,1.05);
  window.dispatchEvent(key);
  assert.equal(key.defaultPrevented,false);
});

test("the HUD photographs the garden camera and switching views ends lantern tracking without intercepting text input", async () => {
  const { garden, frames, flights, state, renderer, window } = await gardenFixture();
  const engine = Object.assign(await beachEngineFixture(), {
    starlight: garden, renderer, camera: new THREE.PerspectiveCamera(), handlers: {},
    view: "third", self: { yaw: 0 }, orbitYaw: 0,
  });
  garden.jump("tree");
  frames(1);
  garden.releaseWish("다시 만나자");
  garden.setView("third");
  for (const target of [{ tagName: "TEXTAREA" }, { tagName: "INPUT" }, { isContentEditable: true }]) {
    const key = Object.assign(new Event("keydown", { cancelable: true }), { code: "KeyW" });
    Object.defineProperty(key, "target", { value: target });
    window.dispatchEvent(key);
    assert.equal(key.defaultPrevented, false);
  }
  frames(1);
  assert.deepEqual(flights, [true]);
  const photo = await engine.capturePhoto();
  assert.equal(photo.renderer, renderer);
  assert.equal(photo.scene, state.scene);
  assert.equal(photo.camera, state.camera);
  assert.ok(photo.scene.getObjectByName("starlight-water"));
  engine.toggleView();
  frames(1);
  assert.deepEqual(flights, [true, false]);
  assert.equal(state.last.visible, false);
  assert.equal(state.camera.position.z, state.last.z);
  engine.toggleView();
  frames(1);
  assert.equal(state.last.visible, true);
  assert.ok(state.camera.position.z > state.last.z + 6);
  const before = state.last.z;
  engine.setMove(0, -1);
  frames(1);
  assert.ok(state.last.z > before);
  garden.dispose();
  await assert.rejects(garden.capturePhoto(), /준비/);
});

test("bamboo festival tools follow the player through the gate and launch from the garden position", async () => {
  const { garden, frames, state, avatars, performance } = await gardenFixture();
  const engine = Object.assign(await beachEngineFixture({ performance }), {
    bamboo: {}, portalRange: "near", view: "first", inputPaused: false,
    self: { x: 12, z: 84 }, keys: new Set(), look: {}, resize() {}, prepareFestival() {},
    avatarKind: () => "female", baseAvatarPool: () => avatars,
  });
  const serverNow = () => 100000 + performance.now();
  frames(1);
  assert.equal(state.scene.getObjectByName("bamboo-festival-toys"), undefined);
  engine.setOwnFestival({ held: "balloon", balloonHue: 215, flight: null }, serverNow(), "visitor");
  engine.beginStarlight(() => garden, {});
  frames(1);
  const toys = state.scene.getObjectByName("bamboo-festival-toys");
  const balloon = toys.getObjectByName("festival-balloon-film");
  assert.equal(balloon.count, 1);
  assert.equal(balloon.geometry.getAttribute("firstPersonToy").getX(0), 1);
  const color = new THREE.Color();
  balloon.getColorAt(0, color);
  assert.equal(Math.round(color.getHSL({}, THREE.SRGBColorSpace).h * 360), 215);

  garden.setView("third");
  garden.jump("tree");
  engine.setOwnFestival({ held: "fan", flight: null }, serverNow());
  frames(1);
  assert.equal(balloon.count, 0);
  const fan = toys.getObjectByName("festival-taegeuk-fan");
  assert.equal(fan.count, 1);
  garden.releaseWish("평안한 밤");
  frames(1);
  assert.equal(fan.count, 0, "the fan stays out of the lantern close-up");
  garden.endFlight();
  frames(1);
  assert.equal(fan.count, 1);
  const flight = { id: "spin", x: 12, z: 84, yaw: Math.PI, startedAt: serverNow(), durationMs: 6000 };
  engine.setOwnFestival({ held: "propeller", flight }, serverNow());
  frames(1);
  const blades = toys.getObjectByName("festival-propeller"), world = new THREE.Matrix4();
  assert.equal(blades.count, 1, "no second copy remains in the hand");
  blades.getMatrixAt(0, world);
  const launch = new THREE.Vector3().setFromMatrixPosition(world);
  assert.ok(Math.hypot(launch.x - state.last.x, launch.z - state.last.z) < .75);
  frames(40);
  blades.getMatrixAt(0, world);
  const flying = new THREE.Vector3().setFromMatrixPosition(world);
  assert.ok(flying.y > launch.y + 2 && flying.z < launch.z, "flight uses the garden heading and server clock");
  frames(110);
  engine.setOwnFestival(undefined, serverNow());
  frames(1);
  assert.equal(blades.count, 0, "putting away a tool clears the garden too");
  engine.endStarlight();
  assert.equal(toys.parent, null);
  assert.equal(toys.children.length, 0);
});

test("avatar swaps keep the current actor until the newest model loads and ignore late loads on exit", async () => {
  const { garden, avatars, frames, state } = await gardenFixture();
  const slow = Promise.withResolvers(), late = Promise.withResolvers();
  const stale = { load: () => slow.promise, create: () => assert.fail("stale actor created") };
  const next = new THREE.Group();
  let loads = 0, disposed = 0;
  const replacement = {
    async load() { loads++; },
    create: () => ({ root: next, update() {}, dispose() { next.removeFromParent(); disposed++; } }),
  };
  frames(1);
  garden.setAvatars(avatars);
  garden.setAvatars(stale);
  const engine = Object.assign(await beachEngineFixture(), {
    starlight: garden, avatarKind: () => "female", baseAvatarPool: () => replacement,
  });
  engine.setSkin(3);
  assert.equal(loads, 1, "the shared skin selector loads the garden avatar");
  garden.setAvatars(replacement);
  assert.equal(state.released, 0);
  await Promise.resolve();
  slow.resolve();
  await Promise.resolve();
  garden.setAvatars(replacement);
  assert.equal(loads, 1);
  assert.equal(state.released, 1);
  assert.equal(next.parent, state.scene);
  garden.setAvatars({ async load() {}, create: () => null });
  await Promise.resolve();
  assert.equal(disposed, 0);
  garden.setAvatars({ ...stale, load: () => late.promise });
  garden.dispose();
  late.resolve();
  await Promise.resolve();
  assert.equal(disposed, 1);
});

test("one frame loop keeps bamboo audio across the gate and resumes only the garden after a hidden tab", async () => {
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { hidden: false, visibilityState: "visible" });
  const { attachBeachLifecycle } = await load("continuity", ["attachBeachLifecycle"], {
    window, document, navigator: { onLine: true },
  });
  let now = 0, id = 0;
  const pending = new Map(), audioStates = [], mixes = [], garden = [], forest = [];
  const engine = await beachEngineFixture({
    document, performance: { now: () => now },
    requestAnimationFrame(callback) { pending.set(++id, callback); return id; },
    cancelAnimationFrame(key) { pending.delete(key); },
  });
  Object.assign(engine, {
    mapId: "bamboo", bamboo: {}, portalRange: "near", starlight: null, quality: "high",
    view: "first", inputPaused: false,
    self: { x: 0, z: 0 }, keys: new Set(), look: {}, players: new Map(),
    time: 0, lastDaylightAt: 0, qualityWarmupUntil: Infinity,
    avatarKind: () => "female", baseAvatarPool: () => ({}),
    clock: { reset() {}, update() {}, getDelta: () => .04 },
    fireworkAudio: {
      setSceneRunning(value) { audioStates.push(value); },
      updateBambooSound(dt) { mixes.push(dt); },
    },
    cancelBunkerTransition() {}, resize() {}, syncSkyResolution() {},
    updateSelf() {}, updatePlayers() {}, updateWorld() {}, updateOrb() {}, updateFx() {},
    renderer: { render() { forest.push(now); } },
  });
  const detach = attachBeachLifecycle({
    suspend: () => engine.stop(), resume: () => engine.start(), offline() {}, pageHidden() {},
  });
  function tick() {
    assert.equal(pending.size, 1, "only one scheduled frame");
    const [[key, frame]] = pending;
    pending.delete(key);
    frame(now += 40);
  }
  function visibility(hidden) {
    document.hidden = hidden;
    document.visibilityState = hidden ? "hidden" : "visible";
    document.dispatchEvent(new Event("visibilitychange"));
  }

  engine.start();
  tick();
  const [scheduled] = pending.keys();
  const instance = {
    setView(view) { this.view = view; },
    setPaused(paused) { this.paused = paused; },
    draw(stamp) { garden.push(stamp); },
    dispose() { this.disposed = true; },
  };
  assert.equal(engine.beginStarlight(() => instance, {}), instance);
  assert.equal(instance.view, "first");
  assert.equal(instance.paused, false);
  assert.ok(pending.has(scheduled), "the gate keeps the pending frame");
  tick();
  assert.deepEqual(audioStates, [true]);
  assert.deepEqual(mixes, [.04, .04]);
  assert.deepEqual(forest, [40]);
  assert.deepEqual(garden, [80]);

  visibility(true);
  assert.equal(pending.size, 0);
  assert.deepEqual(audioStates, [true, false]);
  visibility(false);
  tick();
  assert.deepEqual(audioStates, [true, false, true]);
  assert.deepEqual(garden, [80, 120]);
  assert.deepEqual(forest, [40]);

  engine.endStarlight();
  assert.equal(instance.disposed, true);
  tick();
  assert.deepEqual(garden, [80, 120]);
  assert.deepEqual(forest, [40, 160]);
  assert.deepEqual(mixes, [.04, .04, .04, .04]);
  assert.deepEqual(audioStates, [true, false, true]);
  detach();
  engine.stop();
  assert.equal(pending.size, 0);
});

function measureAndRelease(scene, ...parts) {
  let draws = 0, triangles = 0, points = 0, segments = 0;
  const released = new Map();
  scene.traverse(node => {
    if (!node.geometry) return;
    draws++;
    const geometry = node.geometry;
    const copies = geometry.isInstancedBufferGeometry ? geometry.instanceCount : node.count ?? 1;
    const vertices = (geometry.index?.count ?? geometry.attributes.position.count) * copies;
    if (node.isMesh) triangles += vertices / 3;
    if (node.isPoints) points += vertices;
    if (node.isLineSegments) segments += vertices / 2;
    for (const asset of [node.geometry, node.material, ...(node.isInstancedMesh ? [node] : [])]) {
      if (released.has(asset)) continue;
      released.set(asset, 0);
      asset.addEventListener("dispose", () => released.set(asset, released.get(asset) + 1));
    }
  });
  for (const part of parts) { part.dispose(); part.dispose(); }
  assert.equal(scene.children.length, 0);
  for (const [asset, count] of released) assert.equal(count, 1, asset.type);
  return { draws, triangles, points, segments };
}
