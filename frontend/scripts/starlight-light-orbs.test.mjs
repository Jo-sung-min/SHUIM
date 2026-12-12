import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import vm from "node:vm";
import * as THREE from "three";

async function load(file, name, deps = {}) {
  const typed = await readFile(new URL(`../lib/beach/${file}.ts`, import.meta.url), "utf8");
  const js = stripTypeScriptTypes(typed).replace(/^import .*$/gm, "").replace(/\bexport\s+/g, "");
  return vm.runInNewContext(`${js}\n${name}`, { THREE, ...deps });
}
const build = await load("starlight-landscape", "buildStarlightLandscape", {
  seededRandom: await load("bamboo-trail", "seededRandom"),
  starlightSky: await load("starlight-sky", "starlightSky"),
});

for (const mobile of [false, true]) test(`light globes hover over clear beds with no hidden opaque core (${mobile ? "mobile" : "desktop"})`, () => {
  const time = { value: 0 }, scene = new THREE.Scene(), garden = build(scene, time, mobile);
  const lights = scene.getObjectByName("starlight-fairy-globes");
  assert.ok(lights.isPoints);
  assert.equal(lights.material.transparent, true);
  assert.equal(lights.material.blending, THREE.AdditiveBlending);
  assert.equal(lights.material.depthWrite, false);
  assert.equal(lights.material.depthTest, true);
  assert.equal(lights.material.uniforms.time, time);
  garden.resize(810);
  assert.equal(lights.material.uniforms.viewportHeight.value, 810);

  const { position, center } = lights.geometry.attributes;
  const shells = new Map(), point = new THREE.Vector3(), origin = new THREE.Vector3();
  for (let i = 0; i < center.count; i++) {
    origin.fromBufferAttribute(center, i);
    const key = origin.toArray().join();
    const r = point.fromBufferAttribute(position, i).distanceTo(origin);
    if (!shells.has(key)) shells.set(key, { x:origin.x, z:origin.z, radius:r });
    assert.ok(origin.y - r > .13, "clear of the ground even at the lowest phase of the bob");
    assert.ok(Math.abs(shells.get(key).radius - r) < .00001, "every light is on the outer shell");
  }
  assert.equal(shells.size, 22);
  const sites = [...shells.values()];
  function checkClear(p, margin) {
    if (p.y > 2.25) return;
    for (const {x,z,radius} of sites) {
      if ((p.x - x)**2 + (p.z - z)**2 < (radius + margin)**2) {
        assert.fail(`plant or opaque mesh enters the light bed at ${x}, ${z}`);
      }
    }
  }
  const leaves = scene.getObjectByName("starlight-flowers-and-leaves").geometry.attributes.position;
  for (let i=0; i<leaves.count; i++) checkClear(point.fromBufferAttribute(leaves, i), .25);
  const matrix = new THREE.Matrix4();
  for (const mesh of scene.getObjectsByProperty("isInstancedMesh", true)) {
    for (let i=0; i<mesh.count; i++) {
      mesh.getMatrixAt(i,matrix);
      checkClear(point.setFromMatrixPosition(matrix), 0);
    }
  }
  garden.dispose();
});

test("swapping path lantern bodies keeps every pool and point light active", () => {
  const scene = new THREE.Scene(), garden = build(scene, {value: 0}, true);
  const bodies = scene.getObjectByName("starlight-lamp-bodies");
  const lamps = bodies.getObjectByName("starlight-lanterns");
  const lampTransform = new THREE.Matrix4();
  assert.equal(garden.lampSites.length, 16);
  assert.equal(lamps.count, garden.lampSites.length);
  const pools = scene.getObjectByName("starlight-ground-pools").geometry.attributes.site;
  const poolSites = new Set(Array.from({length:pools.count}, (_, i) => [pools.getX(i), pools.getY(i)].join()));
  garden.lampSites.forEach(({x,z}, i) => {
    lamps.getMatrixAt(i, lampTransform);
    assert.ok(Math.hypot(x-lampTransform.elements[12], z-lampTransform.elements[14]) < .00001);
    assert.ok(poolSites.has([Math.fround(x), Math.fround(z)].join()));
  });
  const lit = [];
  scene.traverseVisible(node => { if (node.isPoints || node.geometry?.attributes.site) lit.push(node); });
  assert.ok(bodies.visible && lit.length >= 3);
  garden.hideLampBodies();
  garden.hideLampBodies();
  assert.equal(bodies.visible, false);
  const visible = new Set();
  scene.traverseVisible(node => visible.add(node));
  assert.ok(lit.every(node => visible.has(node)));
  assert.ok(!visible.has(lamps));
  garden.dispose();
});
