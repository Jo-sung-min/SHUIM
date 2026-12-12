import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import vm from "node:vm";
import * as THREE from "three";

async function load(file, symbols, deps = {}) {
  const source = await readFile(new URL(`../lib/beach/${file}.ts`, import.meta.url), "utf8");
  const body = stripTypeScriptTypes(source, { mode: "transform" })
    .replace(/^import\s+[\s\S]*?from\s+["'][^"']+["'];?\r?$/gm, "").replace(/\bexport\s+/g, "");
  return vm.runInNewContext(`${body}\n({${symbols}})`, { THREE, ...deps });
}

const trail = await load("bamboo-trail", "seededRandom,sampleCatmullRom,nearestOnTrail,PAVILION_RISE");
const { LAKE, GROUND_Y, WATER_Y } = await load("garden-layout", "LAKE,GROUND_Y,WATER_Y", trail);
const { buildWinterGrove } = await load("garden-winter-grove", "buildWinterGrove", { ...trail, LAKE, GROUND_Y, WATER_Y });

for (const mobile of [true, false]) test(`grove culling retains direct and reflected silhouettes (${mobile ? "mobile" : "desktop low"})`, t => {
  const scene = new THREE.Scene(), grove = buildWinterGrove(scene, mobile);
  const snow = scene.getObjectByName("garden-snow-drifts"), firs = scene.getObjectByName("garden-frost-firs");
  const original = firs.instanceMatrix.array.slice(), full = firs.count;
  const camera = new THREE.PerspectiveCamera(54, .56, .1, 270);
  camera.position.set(LAKE.x + 6, WATER_Y + 3, LAKE.z - 4);
  const frustum = new THREE.Frustum(), projection = new THREE.Matrix4();
  const face = (dx, dy, dz) => {
    camera.lookAt(camera.position.clone().add(new THREE.Vector3(dx, dy, dz)));
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    grove.cull(frustum);
  };
  const key = (buffer, i) => [buffer[i * 16 + 12], buffer[i * 16 + 14]].join();
  const poses = () => Array.from({ length: firs.count }, (_, i) => key(firs.instanceMatrix.array, i));
  for (const low of mobile ? [false, true] : [true]) {
    grove.setQuality(low);
    const limit = firs.count;
    const eligible = new Set(poses());
    face(0, 0, -1);
    const north = poses(), version = firs.instanceMatrix.version;
    assert.ok(firs.count > 0 && firs.count < limit / 4);
    const crown = i => new THREE.Vector3(0, .74, 0).applyMatrix4(new THREE.Matrix4().fromArray(original, i * 16)).applyMatrix4(firs.matrixWorld);
    for (let i = 0; i < limit; i++) {
      if (frustum.containsPoint(crown(i))) assert.ok(north.includes(key(original, i)), "keep every visible crown");
    }
    face(0, 0, -1);
    assert.equal(firs.instanceMatrix.version, version, "a stationary camera never uploads the same transforms twice");
    face(0, 0, 1);
    assert.ok(poses().every(id => eligible.has(id) && !north.includes(id)));
    face(0, 0, -1);
    assert.deepEqual(poses(), north, "turning back restores the same trees after compaction");
    face(0, -.68, -1);
    const reflected = new Set(poses());
    let mirrorOnly = 0;
    for (let i = 0; i < limit; i++) {
      const p = crown(i);
      if (frustum.containsPoint(p)) continue;
      p.y = 2 * WATER_Y - p.y;
      if (!frustum.containsPoint(p)) continue;
      mirrorOnly++;
      assert.ok(reflected.has(key(original, i)), "the lake keeps crowns above the top of the screen");
    }
    assert.ok(mirrorOnly > 0 && snow.layers.isEnabled(2) && firs.layers.isEnabled(2));
    t.diagnostic(`${north.length}/${limit} firs drawn facing north, ${mirrorOnly} mirror-only crowns looking down`);
  }
  grove.setQuality(false);
  if (!mobile) face(-1, 0, 0);
  assert.equal(firs.count, full);
  assert.deepEqual(firs.instanceMatrix.array, original, "restoring quality restores every original matrix");
  grove.dispose();
});

for (const mobile of [true, false]) test(`winter grove frames the complete horizon (${mobile ? "mobile" : "desktop"})`, t => {
  const scene = new THREE.Scene(), grove = buildWinterGrove(scene, mobile);
  const snow = scene.getObjectByName("garden-snow-drifts");
  const firs = scene.getObjectByName("garden-frost-firs");
  scene.updateMatrixWorld(true);
  let draws = 0, triangles = 0;
  scene.traverse(obj => {
    assert.ok(!obj.isLight);
    if (!obj.isMesh) return;
    draws++;
    triangles += obj.geometry.index.count / 3 * (obj.count ?? 1);
    assert.ok(obj.layers.isEnabled(2) && !obj.castShadow);
    for (const attr of Object.values(obj.geometry.attributes)) assert.ok(attr.array.every(Number.isFinite));
  });
  assert.equal(draws, 2);
  assert.ok(triangles < (mobile ? 45000 : 80000));
  const eye = new THREE.Vector3(LAKE.x, GROUND_Y + 1.5, LAKE.z);
  const ray = new THREE.Raycaster(eye, new THREE.Vector3(), 68, 120);
  for (let i = 0; i < 72; i++) {
    const angle = i * Math.PI / 36;
    ray.ray.direction.set(Math.cos(angle), 0, Math.sin(angle));
    assert.ok(ray.intersectObject(snow).length, "unbroken snowy horizon at eye level");
  }

  const point = new THREE.Vector3(), transform = new THREE.Matrix4();
  const full = firs.count, sectors = new Set();
  grove.setQuality(true);
  const reduced = firs.count;
  assert.ok(reduced < full);
  grove.setQuality(false);
  assert.equal(firs.count, full);
  ray.near = 0;
  ray.ray.direction.set(0, -1, 0);
  for (let i = 0; i < full; i++) {
    firs.getMatrixAt(i, transform);
    point.setFromMatrixPosition(transform);
    if (i < reduced) sectors.add(Math.floor(Math.atan2(point.z, point.x) * 16 / Math.PI));
    ray.ray.origin.set(point.x + LAKE.x, 20, point.z + LAKE.z);
    const hit = ray.intersectObject(snow)[0];
    assert.ok(hit && Math.abs(hit.point.y - point.y - .14) < .001, "roots sit just inside the snow");
    const vertices = firs.geometry.attributes.position;
    for (let j = 0; j < vertices.count; j++) {
      point.fromBufferAttribute(vertices, j).applyMatrix4(transform);
      const r = Math.hypot(point.x, point.z);
      assert.ok(r >= 68 && r <= 120 && point.y < 25, "clear of photo courts and upper sky");
    }
  }
  assert.equal(sectors.size, 32, "reduced quality keeps trees in every direction");
  for (const [value, expected] of [[.46, .46], [2, 1], [NaN, 0]]) {
    grove.setNight(value);
    for (const mesh of [snow, firs]) assert.equal(mesh.material.uniforms.uNight.value, expected);
  }
  const resources = new Set([snow.geometry, firs.geometry, snow.material, firs.material, firs]);
  let disposed = 0;
  for (const resource of resources) resource.addEventListener("dispose", () => disposed++);
  grove.dispose(); grove.dispose();
  assert.equal(disposed, resources.size);
  assert.equal(scene.children.length, 0);
  t.diagnostic(`${full} firs, ${reduced} on low, ${draws} draws, ${triangles} triangles`);
});
