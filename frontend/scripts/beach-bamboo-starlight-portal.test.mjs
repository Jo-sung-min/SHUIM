import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";

async function load(file, dependencies, names) {
  const typed = await readFile(new URL("../lib/beach/" + file, import.meta.url), "utf8");
  const source = stripTypeScriptTypes(typed).replace(/^import\s+[^\n]+\n/gm, "")
    .replace(/\bexport\s+(?=function\b|const\b|class\b)/g, "");
  const context = { ...dependencies };
  vm.runInNewContext(`${source}\nglobalThis.api={${names.join(",")}};`, context);
  return context.api;
}
const trail = await load("bamboo-trail.ts", {}, [
  "BAMBOO_STARLIGHT_PORTAL", "STARLIGHT_TRAIL", "STARLIGHT_BEND", "groundHeight", "seededRandom",
  "BAMBOO_PAVILIONS", "BAMBOO_PAVILION_SEATS", "BAMBOO_PAVILION_COLLIDERS", "BAMBOO_PAVILION_OBSTACLES",
  "TRAIL_POLYLINES", "TRAIL_WALK_HALF", "isBehindStarlightPavilion",
  "BAMBOO_LANTERNS", "BAMBOO_FENCES", "bambooStalkSites", "nearestOnTrail", "onTrail",
  "resolveTrail", "isNearBambooStarlightPortal", "isAtBambooStarlightPortal",
]);
const { resolveWalls } = await load("navigation.ts", {}, ["resolveWalls"]);
const gate = trail.BAMBOO_STARLIGHT_PORTAL;
const forward = new THREE.Vector3(Math.sin(gate.yaw), 0, Math.cos(gate.yaw));
const local = (side, depth) => [gate.x + side * forward.z + depth * forward.x, gate.z - side * forward.x + depth * forward.z];

const step = trail.BAMBOO_PAVILIONS.find(site => site.id === "step");
const publicTrails = trail.TRAIL_POLYLINES.filter(line => line.id !== "starlight");

test("a nearby gate offers the normal action button without taking over the camera or HUD", async () => {
  const [scene, engine, css] = await Promise.all([
    "../components/beach/BeachScene.tsx", "../lib/beach/engine.ts", "../components/beach/beach.module.css",
  ].map(file => readFile(new URL(file, import.meta.url), "utf8")));
  const label = scene.indexOf('aria-label="별빛 정원 들어가기"');
  assert.ok(label >= 0, "the entrance action has an accessible name");
  const start = scene.lastIndexOf("<button", label);
  const end = scene.indexOf("</button>", label);
  assert.ok(start >= 0 && end > label, "the entrance action is a button");
  const button = scene.slice(start, end);
  assert.ok(/const portalVisible\s*=[^;]*portalRange\s*!==\s*["']far["']/.test(scene), "the action requires proximity");
  assert.ok(/portalVisible\s*&&\s*\(?\s*$/.test(scene.slice(0,start)), "only render the button while nearby");
  assert.match(button, /styles\.contextButton\b/);
  assert.match(button, /onClick=\{[^}]*setGardenOpen\(true\)/);
  assert.equal(scene.match(/setGardenOpen\(true\)/g)?.length, 1, "only a click opens the garden");
  assert.ok(!/StarlightInvite/.test(scene), "no modal invitation");
  assert.ok(!/framingGate|setGateFraming/.test(engine), "approaching the gate keeps the current view");
  assert.ok(!/\.root\[data-starlight=["']?true["']?\][^{]*\{[^}]*(?:display:\s*none|visibility:\s*hidden|opacity:\s*0\b)/.test(css),
    "the garden action does not hide the regular controls");
});

test("only the rear yard connects to the portal, with room to pass either end of the rail and return", () => {
  assert.equal(trail.onTrail(-16,9), false, "the old entrance shortcut is closed");
  const [blockedX] = resolveWalls(16.08, step.z, trail.BAMBOO_PAVILION_COLLIDERS);
  assert.ok(blockedX < 16.08, "walking straight across the deck still stops at the rear rail");
  for (const [x,z] of trail.STARLIGHT_TRAIL.points) {
    assert.ok(trail.nearestOnTrail(x,z,publicTrails).distance > 2 * trail.TRAIL_WALK_HALF);
    assert.ok(trail.isBehindStarlightPavilion(x,z));
  }
  for (const side of [-1,1]) {
    const corner = step.z + side * 3.08;
    const path = [[step.x,step.z], [step.x+1,step.z], [step.x+1,corner], [17.35,corner],
      ...trail.STARLIGHT_TRAIL.points, local(0,.6)];
    let warned = false, arrived = false;
    for (const route of [path, [...path].reverse()]) {
      for (let i = 1; i < route.length; i++) {
        const [a,b] = route[i-1], [c,d] = route[i], steps = Math.ceil(Math.hypot(c-a,d-b) / .08);
        for (let j = 1; j <= steps; j++) {
          const x = a + (c-a)*j/steps, z = b + (d-b)*j/steps;
          const [wx,wz] = resolveWalls(x,z,trail.BAMBOO_PAVILION_COLLIDERS);
          assert.deepEqual([...trail.resolveTrail(wx,wz)], [x,z], "no collision or snap in either direction");
          for (const post of trail.BAMBOO_PAVILION_OBSTACLES) {
            assert.ok(Math.hypot(x-post.x,z-post.z) >= post.r + .35);
          }
          if (trail.isAtBambooStarlightPortal(x,z)) {
            assert.ok(warned, "near precedes arrival");
            arrived = true;
          }
          warned = trail.isNearBambooStarlightPortal(x,z);
        }
      }
    }
    assert.ok(arrived && !warned, "the return walk leaves the gate");
  }
  const [x,z] = trail.resolveTrail(...local(0,-.2));
  assert.ok((x-gate.x)*forward.x + (z-gate.z)*forward.z >= .299);
  assert.equal(trail.onTrail(...local(0,-.2)), false);
  assert.equal(trail.isAtBambooStarlightPortal(...local(0,-.2)), false);
  assert.equal(trail.isAtBambooStarlightPortal(...local(1.51,1.4)), false);
  assert.equal(trail.isAtBambooStarlightPortal(...local(0,1)), true);
  assert.equal(trail.isNearBambooStarlightPortal(-22,80), false);
});

test("the portal and both shoulders of its branch are clear of bamboo and the old rails", () => {
  const distance = (x,z) => trail.nearestOnTrail(x,z,[trail.STARLIGHT_TRAIL]).distance;
  for (const p of trail.bambooStalkSites()) {
    assert.ok(distance(p.x,p.z) >= 2.6);
    assert.ok(Math.hypot(p.x - gate.x,p.z - gate.z) >= 3.4);
    const depth = (p.x-gate.x)*forward.x + (p.z-gate.z)*forward.z;
    const side = (p.x-gate.x)*forward.z - (p.z-gate.z)*forward.x;
    if (depth >= 0 && depth <= 10) assert.ok(Math.abs(side) > 2.4 * (1-depth/10) + .2,
      "the arch stays visible from the bend on desktop or portrait phones");
  }
  for (const p of trail.BAMBOO_LANTERNS) assert.ok(distance(p.x,p.z) > 1.8);
  for (const { ax, az, bx, bz } of trail.BAMBOO_FENCES) {
    for (const t of [0,.5,1]) assert.ok(distance(ax + t*(bx-ax),az + t*(bz-az)) > 1.45);
  }
  for (const side of [-2.4,2.4]) {
    assert.ok(Math.abs(trail.groundHeight(...local(side,0)) - trail.groundHeight(gate.x,gate.z)) < 1e-5);
  }
});

test("the mobile portal shares one frame with the model and renders its effects in three draws", async () => {
  let frame, detaches = 0;
  const { buildBambooStarlightPortal } = await load("bamboo-starlight-portal.ts", {
    THREE, ...trail, gate, attachStarlightGate(group) { frame = group; return () => detaches++; },
  }, ["buildBambooStarlightPortal"]);
  const parent = new THREE.Group(), time = { value: 0 }, night = { value: 1 };
  const portal = buildBambooStarlightPortal(parent, time, night, trail.groundHeight, true);
  const root = parent.getObjectByName("bamboo-starlight"), meshes = [];
  root.traverse(child => { if (child.isMesh) meshes.push(child); });
  assert.equal(meshes.length,3);
  const disc = frame.getObjectByName("starlight-opening");
  assert.equal(disc.position.y,gate.centerY);
  assert.ok(frame.getWorldDirection(new THREE.Vector3()).dot(forward) > .9999);
  const dust = root.getObjectByName("starlight-dust").geometry;
  const count = dust.instanceCount;
  assert.ok(count <= 90);
  portal.setQuality(true); assert.ok(dust.instanceCount < count);
  portal.setQuality(false); assert.equal(dust.instanceCount,count);
  const camera = frame.position.clone().addScaledVector(forward,7);
  for (const line of publicTrails) for (const [x,z] of line.points) {
    portal.update(camera, {x,z});
    assert.equal(root.visible,false, line.id + " cannot reveal the portal by orbiting the camera");
  }
  for (const seat of [step,...trail.BAMBOO_PAVILION_SEATS.filter(p => p.pavilionId === step.id)]) {
    portal.update(camera,seat); assert.equal(root.visible,false);
  }
  portal.update(new THREE.Vector3(0,2,3)); assert.equal(root.visible,false);
  portal.update(new THREE.Vector3(14,2,10),trail.STARLIGHT_BEND); assert.equal(root.visible,true);
  for (const depth of [5.8,8,10]) {
    portal.update(frame.position.clone().addScaledVector(forward,depth));
    assert.ok(root.visible && frame.visible);
  }
  portal.update(frame.position.clone().addScaledVector(forward,-.1)); assert.equal(frame.visible,false);
  portal.update(frame.position.clone().addScaledVector(forward,1)); assert.equal(frame.visible,true);
  let releases = 0;
  for (const mesh of meshes) {
    assert.equal(mesh.material.uniforms.uTime,time);
    for (const value of [mesh.geometry,mesh.material]) value.addEventListener("dispose", () => releases++);
  }
  portal.dispose(); portal.dispose();
  assert.equal(detaches,1); assert.equal(releases,6); assert.equal(parent.children.length,0);
});
