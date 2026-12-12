import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { assets } from "./assets-fixture.mjs";

async function load(file, bindings, names) {
  const source = stripTypeScriptTypes(await readFile(new URL(file, import.meta.url), "utf8"), { mode: "transform" })
    .replace(/^import .*?;\r?$/gm, "").replace(/^export /gm, "");
  return vm.runInNewContext(`${source}\n({${names.join(",")}})`, bindings);
}
const layout = await load("../lib/beach/sea-hideout-layout.ts", {}, ["resolveHideoutWalk", "HIDEOUT_SEATS", "HIDEOUT_LEAN_BACK", "hideoutCameraFree", "hideoutCeiling", "hideoutOrbit", "HIDEOUT_FIRE", "HIDEOUT_SEAT_REACH", "HEARTH_CUSHIONS", "claimedHideoutSeat", "hideoutSeats", "isHideoutSpot"]);
const { HideoutWater } = await load("../lib/beach/sea-hideout-water.ts", { THREE }, ["HideoutWater"]);
const { hideoutFabrics } = await load("../lib/beach/sea-hideout-fabrics.ts", { THREE }, ["hideoutFabrics"]);
const { buildPillowFort } = await load("../lib/beach/sea-hideout-fort.ts", { THREE, ...layout, mergeGeometries, hideoutFabrics }, ["buildPillowFort"]);
const { HideoutBlankets } = await load("../lib/beach/sea-hideout-blankets.ts", { THREE, ...layout }, ["HideoutBlankets"]);
const { HideoutCampfire } = await load("../lib/beach/sea-hideout-fire.ts", { THREE, mergeGeometries }, ["HideoutCampfire"]);
const { SeaHideoutWorld } = await load("../lib/beach/sea-hideout.ts", { THREE, ...layout, RoundedBoxGeometry, mergeGeometries, HideoutWater, buildPillowFort, HideoutCampfire, HideoutBlankets }, ["SeaHideoutWorld"]);

// Decode the actual packed geometry and materials, replacing only WebP image decoding.
const requests = new Map();
class LocalLoader extends GLTFLoader {
  constructor() {
    super();
    this.register(parser => ({
      name: "EXT_texture_webp",
      async loadTexture(index) {
        const { textures, images } = parser.json;
        const image = images[textures[index].extensions.EXT_texture_webp.source];
        const bytes = await parser.getDependency("bufferView", image.bufferView);
        assert.equal(Buffer.from(bytes).toString("ascii", 8, 12), "WEBP");
        return new THREE.Texture();
      },
    }));
  }
  loadAsync(path) {
    const request = this.readModel(path);
    requests.set(path, request);
    return request;
  }
  async readModel(path) {
    assert.match(path, /^\/seahideout\/models\/[\w-]+-mobile-v\d+\.glb$/);
    const bytes = await readFile(new URL(`../public${path}`, import.meta.url));
    assert.equal(bytes.toString("ascii", 0, 4), "glTF");
    assert.equal(bytes.readUInt32LE(4), 2);
    assert.equal(bytes.readUInt32LE(8), bytes.length);
    assert.ok(bytes.length < 1_000_000, path);
    return this.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), "");
  }
}
const { loadHideoutProps } = await load("../lib/beach/sea-hideout-props.ts", { THREE, ...assets, GLTFLoader: LocalLoader, MeshoptDecoder }, ["loadHideoutProps"]);
const scene = new THREE.Scene();
const world = new SeaHideoutWorld(scene);
await loadHideoutProps(scene, () => false);
scene.updateMatrixWorld(true);

test("all bundled hideout props decode locally, fit the mobile budget and appear in the room", async () => {
  const files = await readdir(new URL("../public/seahideout/models/", import.meta.url));
  const bundled = files.filter(file => file.endsWith(".glb")).map(file => `/seahideout/models/${file}`);
  assert.deepEqual([...requests.keys()].sort(), bundled.sort());
  assert.ok(scene.getObjectByName("pillow-nest") && scene.getObjectByName("quilt"));
  for (const [path, request] of requests) {
    // Production tolerates missing props, but CI should flag a broken or missing model.
    const { scene: model } = await request;
    assert.equal(model.children.length, 1, path);
    const [mesh] = model.children;
    assert.ok(mesh.material.map && mesh.material.normalMap && mesh.material.roughnessMap, path);
    const triangles = mesh.geometry.index.count / 3;
    assert.ok(triangles > 0 && triangles <= 16_000, path);
    assert.ok(scene.children.some(child => child.geometry === mesh.geometry), path);
  }
});

function assertOpenPath(stops) {
  for (let i = 1; i < stops.length; i++) {
    const [ax,az] = stops[i-1], [bx,bz] = stops[i], distance = Math.hypot(bx-ax,bz-az);
    const dir = new THREE.Vector3(bx-ax,0,bz-az).normalize();
    for (const y of [.35,1.65]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(ax,y,az), dir, .01, distance);
      assert.equal(ray.intersectObjects(scene.children.filter(child => child.visible)).length,0,`obstruction before ${bx},${bz} at height ${y}`);
    }
    for (let step = 0; step <= 40; step++) {
      const t = step / 40, x = ax + (bx-ax)*t, z = az + (bz-az)*t;
      assert.deepEqual(Array.from(layout.resolveHideoutWalk(x,z)),[x,z]);
      assert.ok(layout.hideoutCameraFree(x,1.65,z));
    }
  }
}

test("the approach around the blind corner reaches the window and the indoor orb", () => {
  assertOpenPath([[14,-6],[14,7.25],[7.65,7.25],[7.65,4.9],[2,4.9],[-2.7,.25]]);
  assertOpenPath([[2,4.9],[2,2.7]]);
  assert.deepEqual(Array.from(layout.resolveHideoutWalk(20,-4)),[15.4,-4]);
});

const atlas = await load("../lib/beach/atlas.ts", {}, ["CHAR_ANIM", "CHAR_VIEW", "CHAR_ATLAS"]);
const none = () => null;
const { BeachEngine } = await load("../lib/beach/engine.ts", {
  THREE, ...atlas, ...layout, HORIZON_MELT: "", CAMPFIRE: { x: 0, z: 12 }, PAVILION_SEAT_CAPACITY: 2,
  bunkerForSpot: none, uyuniHotelForSpot: none, claimedStargazingSlot: none, claimedBedSlot: none, claimedUyuniHotelBed: none,
  claimedOnsenFloat: none, claimedFireBenchSlot: none, claimedOnsenSeat: none,
}, ["BeachEngine"]);
function visitor(x, z) {
  const camera = new THREE.PerspectiveCamera(68, 390 / 844, .1, 520);
  return Object.assign(Object.create(BeachEngine.prototype), {
    mapId: "seahideout", seaHideout: world, self: { x, z, yaw: 0, pitch: -.03 }, view: "third", handlers: {},
    camera, followCam: new THREE.Vector3(), players: new Map(), keys: new Set(), sharedSeats: [], time: 3,
    skyMat: { uniforms: { uTime: { value: 0 } } }, sky: new THREE.Group(), updateSelfAvatar() {},
    updateStargazingState() {}, updateRestState() {},
  });
}
const rest = ({spotId,slot,x,z,yaw}) => ({ pose: "sitting", spotId, slot, x, z, yaw });

test("the seated camera stays below the canopy even when a wall shortens the orbit", () => {
  for (const seat of layout.HIDEOUT_SEATS) {
    const engine = visitor(seat.x,seat.z), camera = engine.camera;
    engine.pavilionSeat = seat;
    for (let degrees = 345; degrees >= 0; degrees -= 15) {
      engine.orbitYaw = THREE.MathUtils.degToRad(degrees);
      engine.followSnap = true;
      engine.placeBenchCamera(.016);
      assert.ok(engine.canShowSelf(), `${seat.id} avatar at ${degrees}°`);
      assert.ok(engine.cameraFree(camera.position), `${seat.id} at ${degrees}°`);
    }
    const ray = new THREE.Raycaster(camera.position, new THREE.Vector3(0, 1, 0));
    const roof = ray.intersectObjects(scene.children.filter(child => child.visible)).find(hit => hit.object.name === "pillow-fort");
    assert.ok(roof && roof.point.y > 2.1, seat.id);
    assert.ok(!engine.cameraFree(roof.point));
  }
});

test("both seats see the moon and its reflection past the pillows and curtains", () => {
  const windowSeats = layout.HIDEOUT_SEATS.filter(s => s.spotId === "seahideout-window-bench");
  assert.equal(windowSeats.length, 2);
  for (const seat of windowSeats) {
    const eye = new THREE.Vector3(seat.x, seat.avatarY + .78, seat.z + layout.HIDEOUT_LEAN_BACK);
    const sight = (x, y) => new THREE.Raycaster(eye, new THREE.Vector3(x, y, -1).normalize()).intersectObjects(scene.children.filter(child => child.visible))[0];
    assert.ok(layout.hideoutCameraFree(eye.x, eye.y, eye.z));
    // Cover the moon's travel across the north window and the water below it.
    for (const dx of [.035, .06, .085]) assert.ok(!sight(dx, .16), `${seat.id} moon at ${dx}`);
    for (const [dx, dy] of [[-.09, -.1], [0, -.13], [.06, -.20], [.12, -.11]]) {
      const hit = sight(dx, dy);
      assert.ok(hit && hit.distance > 20 && hit.object.material === world.water.material, `${seat.id} sea at ${dx}, ${dy}`);
    }
  }
});

test("each of the eight seats is approachable and rests on its own soft surface", () => {
  assert.equal(layout.HIDEOUT_SEATS.length,8);
  for (const seat of layout.HIDEOUT_SEATS) {
    const [x,z] = layout.resolveHideoutWalk(seat.x,seat.z);
    const state = visitor(x,z).getPavilionState();
    assert.ok(state.near && state.available && !state.seated,seat.id);
    assert.equal(state.spotId,seat.spotId);
    assert.equal(state.capacity,2);
    const ray = new THREE.Raycaster(new THREE.Vector3(seat.x,1.48,seat.z),new THREE.Vector3(0,-1,0));
    const base = ray.intersectObjects(scene.children.filter(child => child.visible))[0];
    assert.ok(base && Math.abs(base.point.y - seat.avatarY)<.055,seat.id);
  }
});

test("overlapping ranges offer the nearest unoccupied seat and respect the current claim", () => {
  const engine=visitor(-1.3,.68);
  const original=engine.getPavilionState().spotId;
  const taken=layout.HIDEOUT_SEATS.filter(s=>s.spotId===original);
  assert.equal(taken.length,2);
  for (const seat of taken) engine.players.set(seat.id,{data:rest(seat)});
  const next=engine.getPavilionState();
  assert.ok(next.available && next.spotId!==original);
  for (const seat of layout.HIDEOUT_SEATS) engine.players.set(seat.id,{data:rest(seat)});
  const full=engine.getPavilionState();
  assert.equal(full.available,false);
  assert.equal(full.occupied,2);
  assert.equal(full.spotId,original);
});

test("a confirmed seat shows a first-person lap, a full wrap on camera change and no leftover blanket on stand", () => {
  const [a,b] = layout.HEARTH_CUSHIONS;
  const engine=visitor(-.52,2.57);
  engine.players.set("friend",{ data: rest(b) });
  engine.applyRest({ ...rest(a), slot: 2 });
  assert.ok(!engine.isPavilionSeated);
  engine.applyRest(rest(a));
  const draw=()=>{ engine.updateSelf(.016); engine.updateWorld(.016); };
  const wrap=seat=>scene.getObjectByName("wrap-"+seat.id);
  const lap=seat=>scene.getObjectByName("lap-"+seat.id);
  try {
    draw();
    assert.equal(engine.view,"first");
    assert.equal(engine.getPavilionState().occupied,2);
    assert.ok(lap(a).visible && !wrap(a).visible && wrap(b).visible && !lap(b).visible);
    const eye=engine.camera.position, fire=layout.HIDEOUT_FIRE;
    const facing=engine.camera.getWorldDirection(new THREE.Vector3());
    assert.ok(Math.abs((fire.x-eye.x)*facing.z-(fire.z-eye.z)*facing.x)<1e-6);
    engine.toggleView();
    engine.applyRest(rest(a));
    draw();
    assert.ok(engine.canShowSelf() && wrap(a).visible && !lap(a).visible && wrap(b).visible);
    engine.toggleView();
    draw();
    assert.equal(engine.self.yaw,a.yaw);
    engine.applyRest({pose:"standing",spotId:null,slot:null,x:-.52,z:2.57,yaw:0});
    engine.updateWorld(.016);
    assert.ok(!wrap(a).visible && !lap(a).visible && wrap(b).visible);
    engine.players.clear();
    engine.updateWorld(.016);
    assert.ok(!wrap(b).visible);
  } finally { world.update(0); }
});

test("the fire animates light, logs, flames and sparks together and stays off the walking path", () => {
  const fire=scene.getObjectByName("hideout-campfire");
  const { x, z }=layout.HIDEOUT_FIRE;
  assert.deepEqual(fire.position.toArray(),[x,0,z]);
  const light=fire.getObjectByName("hideout-firelight");
  world.update(0);
  const before=light.intensity;
  world.update(.14);
  assert.ok(light.intensity>0 && light.intensity!==before);
  for (const name of ["hearth","flames","sparks"]) {
    const uniforms=fire.getObjectByName("hideout-"+name).material.uniforms;
    assert.equal(uniforms.time.value,.14);
    assert.ok(uniforms.heat.value>0);
  }
  for (let i=0; i<72; i++) {
    const [px,pz]=layout.resolveHideoutWalk(x+.33*Math.sin(i),z+.33*Math.cos(i));
    assert.ok(Math.hypot(px-x,pz-z)>=1.01);
    assert.ok(layout.hideoutCameraFree(px,1.65,pz));
  }
  assert.ok(!layout.hideoutCameraFree(x,.84,z));
});
