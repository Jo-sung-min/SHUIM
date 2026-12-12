import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import vm from "node:vm";
import * as THREE from "three";

const typed = await readFile(new URL("../lib/beach/starlight-wishes.ts", import.meta.url), "utf8");
const source = stripTypeScriptTypes(typed).replace(/^import .*$/gm, "").replace(/\bexport\s+/g, "");
const player = { x: 0, y: 0, z: -7.9 };

function setup(mobile) {
  const rows = [];
  // One em per Hangul syllable, independent of the fonts installed on the test host.
  const ink = {
    scale() {}, fillRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, beginPath() {}, fill() {},
    ellipse() {}, arc() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {}, stroke() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    measureText(text) { return { width: Array.from(text).length * parseInt(this.font.split(" ")[1], 10) }; },
    fillText(text, x, y) { rows.push({ text, x, y }); },
  };
  const document = { createElement(tag) { assert.equal(tag, "canvas"); return { getContext: () => ink }; } };
  const build = vm.runInNewContext(`${source}\nbuildStarlightWishes`, { THREE, document });
  const scene = new THREE.Scene();
  return { scene, rows, wishes: build(scene, mobile) };
}

function watchResources(group) {
  const disposed = new Map();
  group.traverse(node => {
    for (const resource of [node.geometry, node.material, node.material?.map]) {
      if (!resource || disposed.has(resource)) continue;
      disposed.set(resource, 0);
      resource.addEventListener("dispose", () => disposed.set(resource, disposed.get(resource) + 1));
    }
  });
  return () => {
    assert.equal(group.parent, null);
    assert.ok(disposed.size > 0);
    for (const [resource, count] of disposed) {
      assert.equal(count, 1, "each geometry, material and canvas texture is released exactly once");
      if (resource.isCanvasTexture) assert.equal(resource.image.width * resource.image.height, 1, "the writing is erased");
    }
  };
}

test("short Korean wishes wrap at word boundaries without leaving a particle alone", () => {
  const { rows, wishes } = setup(true);
  wishes.release("오늘도 모두가 평안하기를", player, 0);
  assert.deepEqual(rows.map(row => row.text), ["오늘도", "모두가", "평안하기를"]);
  wishes.dispose();
});

test("the wish fits on the lit front panel facing the player, with a closed underside", () => {
  const { scene, rows, wishes } = setup(true);
  const message = "소원을말해요".repeat(10), yaw = Math.PI / 3;
  wishes.release("   ", player, yaw);
  wishes.release(message, { ...player, z: NaN }, yaw);
  assert.equal(wishes.target, null);
  assert.equal(scene.children.length, 0);
  wishes.release(message + "초과", player, yaw);
  assert.equal(rows.map(row => row.text).join(""), message, "60 Hangul syllables without spaces");
  assert.ok(rows.length > 1 && rows.every(row => row.x === 400 && row.y > 185 && row.y < 844));
  const paper = scene.getObjectsByProperty("isMesh", true).find(node => node.material.map?.isCanvasTexture);
  assert.equal(paper.material.map.colorSpace, THREE.SRGBColorSpace);
  scene.updateMatrixWorld(true);
  function hitFrom(axis) {
    const origin = wishes.target.clone().addScaledVector(axis, 2);
    return new THREE.Raycaster(origin, axis.negate()).intersectObject(paper)[0];
  }
  const front = hitFrom(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)));
  assert.ok(front && Math.abs(front.uv.x - .4) < .01 && Math.abs(front.uv.y - .5) < .01);
  const bottom = hitFrom(new THREE.Vector3(0, -1, 0));
  assert.ok(bottom && bottom.uv.x > .8, "the underside uses blank paper");
  wishes.dispose();
});

for (const mobile of [true, false]) {
  const device = mobile ? "mobile" : "desktop";
  test(`the light rises beyond the willow, fades and expires on ${device}`, () => {
    const { scene, wishes } = setup(mobile);
    wishes.release("모두 건강하기", player, 0);
    const checkDisposed = watchResources(scene.children[0]);
    const start = wishes.target.clone();
    assert.ok(start.y > 1.6 && start.y < 2 && Math.abs(start.z - player.z) < .3);
    for (const invalid of [NaN, Infinity, -1]) wishes.update(invalid);
    assert.ok(start.equals(wishes.target));
    for (let second = 1; second <= 16; second++) {
      const previous = wishes.target.y;
      for (let i = 0; i < 60; i++) wishes.update(1 / 60);
      assert.ok(wishes.target.toArray().every(Number.isFinite) && wishes.target.y > previous);
      if (second === 6) assert.ok(Math.abs(wishes.target.x - 2.6) < .25 && Math.abs(wishes.target.z + 6) < .25);
      if (second === 11) assert.ok(wishes.target.y > 15);
    }
    const paper = scene.getObjectsByProperty("isMesh", true).find(node => node.material.map?.isCanvasTexture);
    assert.ok(paper.material.opacity > 0 && paper.material.opacity < 1);
    wishes.update(1.01);
    assert.equal(wishes.target, null);
    assert.equal(scene.children.length, 0);
    wishes.dispose();
    checkDisposed();
  });

  test(`repeated launches on ${device} follow the newest light and dispose evicted and active flights`, () => {
    const { scene, wishes } = setup(mobile);
    const limit = mobile ? 2 : 3;
    const checks = [];
    for (let i = 0; i <= limit; i++) {
      wishes.release("소원", { ...player, x: i === limit ? -.2 : 0 }, 0);
      checks.push(watchResources(scene.children.at(-1)));
    }
    assert.equal(scene.children.length, limit);
    assert.ok(wishes.target.x < 0);
    checks[0]();
    wishes.dispose();
    wishes.dispose();
    wishes.release("새 소원", player, 0);
    wishes.update(20);
    assert.equal(wishes.target, null);
    assert.equal(scene.children.length, 0);
    for (const check of checks) check();
  });
}
