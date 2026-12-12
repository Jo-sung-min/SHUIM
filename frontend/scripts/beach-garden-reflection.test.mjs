import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as THREE from "three";
import { hotSpring } from "./beach-world-fixture.mjs";

async function load(name, deps) {
  const source = await readFile(new URL(`../lib/beach/${name}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } });
  const exports = {};
  vm.runInNewContext(outputText, { exports, require: id => deps[id] });
  return exports;
}
const layout = await load("garden-layout", { "./bamboo-trail": hotSpring });
const { GardenLakeReflection, GardenWorld } = await load("garden", { three: THREE, "./garden-layout": layout });
const { LAKE, WATER_Y, GARDEN_SPAWN } = layout;

// Use the real pass, projection, layer masks and render target. Only GPU I/O
// is replaced, with a pre-existing offscreen pass to catch leaked state.
function setup(t, mobile) {
  const scene = new THREE.Scene(), reflection = new GardenLakeReflection(scene, mobile);
  const camera = new THREE.PerspectiveCamera(55, 9 / 16, .05, 500);
  camera.position.set(GARDEN_SPAWN.x, 2.8, GARDEN_SPAWN.z);
  camera.lookAt(LAKE.x, WATER_Y, LAKE.z);
  const uReflect = { value: 0 };
  const water = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({ uniforms: { uReflect } }));
  scene.add(water);
  const prior = new THREE.WebGLCubeRenderTarget(16);
  const clear = new THREE.Color(0x574950);
  const renderer = {
    captures: 0, autoClear: true, buffer: new THREE.Vector2(1080, 1920), fail: false,
    target: prior, face: 3, level: 1, color: clear.clone(), alpha: .74,
    getDrawingBufferSize: v => v.copy(renderer.buffer),
    getRenderTarget() { return this.target; },
    getActiveCubeFace() { return this.face; },
    getActiveMipmapLevel() { return this.level; },
    getClearColor(v) { return v.copy(this.color); },
    getClearAlpha() { return this.alpha; },
    setClearColor(color, alpha) { this.color.set(color); this.alpha = alpha; },
    setRenderTarget(target, face = 0, level = 0) { Object.assign(this, { target, face, level }); },
    clear() { assert.equal(this.alpha, 0); },
    render(subject, mirror) {
      this.captures++;
      assert.equal(subject, scene);
      assert.equal(this.target, reflection.target);
      assert.equal(mirror.layers.mask, 1 << 2);
      assert.equal(water.visible, false);
      assert.ok(!this.autoClear && reflection.matrix.elements.every(Number.isFinite));
      assert.equal(mirror.position.y, 2 * WATER_Y - camera.position.y);
      if (this.fail) throw new Error("mirror interrupted");
    },
  };
  const world = { water, reflection, low: false, time: { value: 0 } };
  function draw(time) {
    world.time.value = time;
    GardenWorld.prototype.renderReflection.call(world, renderer, camera);
    return uReflect.value;
  }
  function restored() {
    assert.equal(renderer.target, prior);
    assert.ok(renderer.autoClear && renderer.color.equals(clear));
    assert.equal(renderer.alpha, .74);
    assert.equal(renderer.face, 3);
    assert.equal(renderer.level, 1);
    assert.equal(water.visible, true);
  }
  t.after(() => { water.geometry.dispose(); water.material.dispose(); prior.dispose(); reflection.target.dispose(); });
  return { camera, renderer, world, draw, restored, target: reflection.target, matrix: reflection.matrix };
}

test("mobile reuses a complete reflection between animation samples and responds immediately to motion", t => {
  const { camera, renderer, draw, target, matrix, restored } = setup(t, true);
  assert.equal(draw(0), 1);
  assert.equal(target.samples, 0);
  assert.ok(target.height <= 576 && Math.abs(target.width / target.height - camera.aspect) < .005);
  const initial = matrix.clone();
  camera.position.x += .001;
  for (const time of [.01, .02, .04]) assert.equal(draw(time), 1, "cached frames keep the reflection enabled");
  assert.equal(renderer.captures, 1);
  assert.ok(initial.equals(matrix));
  draw(.075);
  assert.equal(renderer.captures, 2, "boats and branches continue to refresh");
  camera.rotateY(.04); draw(.08);
  assert.ok(!initial.equals(matrix));
  camera.position.z += .1; draw(.09);
  camera.zoom = 1.1; camera.updateProjectionMatrix(); draw(.10);
  renderer.buffer.set(540, 960); draw(.11);
  assert.equal(renderer.captures, 6);
  restored();
});

test("mobile skips the hidden lake but always captures the first frame back and grazing shore views", t => {
  const { camera, renderer, draw, world } = setup(t, true);
  draw(0);
  camera.lookAt(0, 2, GARDEN_SPAWN.z - 5);
  assert.equal(draw(.01), 0);
  camera.lookAt(0, 6, GARDEN_SPAWN.z);
  assert.equal(draw(.02), 0);
  assert.equal(renderer.captures, 1);
  camera.lookAt(LAKE.x, WATER_Y, LAKE.z);
  assert.equal(draw(.03), 1);
  assert.equal(renderer.captures, 2);
  world.water.visible = false;
  assert.equal(draw(.04), 0);
  world.water.visible = true;
  camera.position.y = WATER_Y;
  assert.equal(draw(.05), 0);
  assert.equal(renderer.captures, 2);
  camera.fov = 4; camera.updateProjectionMatrix();
  for (let i = 0; i < 24; i++) {
    const angle = i * Math.PI / 12, x = Math.cos(angle), z = Math.sin(angle);
    const r = layout.lakeRadiusAt(angle);
    camera.position.set(LAKE.x + x * (r + 3), 2, LAKE.z + z * (r + 3));
    camera.lookAt(LAKE.x + x * r, WATER_Y, LAKE.z + z * r);
    assert.equal(draw(1 + i), 1);
  }
});

test("desktop captures every frame, low quality bounds the target and restores full resolution on return", t => {
  const { renderer, camera, draw, world, target } = setup(t, false);
  renderer.buffer.set(2160, 3840);
  draw(0); draw(.01);
  assert.equal(renderer.captures, 2);
  assert.equal(target.height, 1280);
  assert.equal(target.samples, 2);
  world.low = true;
  draw(.02); draw(.08);
  assert.equal(renderer.captures, 3);
  assert.ok(target.height <= 384 && target.samples === 0);
  draw(.13);
  assert.equal(renderer.captures, 4);
  camera.rotateY(Math.PI);
  assert.equal(draw(.14), 0);
  camera.rotateY(Math.PI);
  world.low = false;
  assert.equal(draw(.15), 1);
  assert.equal(target.height, 1280);
  assert.equal(target.samples, 2);
});

test("a failed mirror pass restores renderer state and forces a fresh capture on retry", t => {
  const { renderer, draw, restored } = setup(t, true);
  renderer.fail = true;
  assert.throws(() => draw(1), /mirror interrupted/);
  restored();
  renderer.fail = false;
  assert.equal(draw(1.005), 1);
  assert.equal(renderer.captures, 2);
  restored();
});
