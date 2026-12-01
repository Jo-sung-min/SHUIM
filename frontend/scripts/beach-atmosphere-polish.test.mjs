import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";

async function load(file, dependencies, names) {
  const source = stripTypeScriptTypes(await readFile(new URL(file, import.meta.url), "utf8"), { mode: "transform" })
    .replace(/^import\s+[\s\S]*?from\s+["'][^"']+["'];?\r?$/gm, "")
    .replace(/\bexport\s+(?=function\b|const\b|class\b)/g, "");
  const context = { THREE, ...dependencies };
  vm.runInNewContext(`${source}\nglobalThis.api = { ${names.join(",")} };`, context);
  return context.api;
}
const cloud = await load("../lib/beach/cloud-spa-materials.ts", {}, ["createCloudSpaCottonUniforms", "createCloudSpaCottonMaterial"]);
const layout = await load("../lib/beach/baikal-layout.ts", {}, ["BAIKAL_CABIN", "BAIKAL_CABINS", "BAIKAL_COZY_PER_ROOM", "BAIKAL_COZY_ROOMS", "BAIKAL_ROOM_AMBIENT", "BAIKAL_SNOW_DRIFT_BOX", "baikalRoofHeight"]);
const baikal = await load("../lib/beach/baikal-materials.ts", { ...layout, BAIKAL_SKY_UNIFORMS: "", BAIKAL_SKY_FUNCTIONS: "" }, ["createBaikalUniforms", "createBaikalIceMaterial", "createBaikalHummockMaterial", "createBaikalGlassMaterial"]);
const smoothstep = (low, high, value) => { const t = Math.min(1, Math.max(0, (value - low) / (high - low))); return t * t * (3 - 2 * t); };

test("cloud and ice refinements retain borrowed photographs and shared animation without adding render targets", () => {
  const photo = new THREE.Texture(), cloudShared = cloud.createCloudSpaCottonUniforms();
  const skyTime = { value: 17 }, shared = baikal.createBaikalUniforms({ uTime: skyTime });
  shared.uIcePhoto.value = photo; shared.uHasIcePhoto.value = 1; shared.uSnowPhoto.value = photo;
  const materials = [
    ...["floor", "cloud", "storm"].map(kind => cloud.createCloudSpaCottonMaterial(kind, photo, cloudShared)),
    baikal.createBaikalIceMaterial(shared), baikal.createBaikalHummockMaterial(shared), baikal.createBaikalGlassMaterial(shared),
  ];
  for (const material of materials) {
    if (material.name.startsWith("cloud")) {
      assert.equal(material.uniforms.uCloudSurface.value, photo);
      assert.equal(material.uniforms.uTime, cloudShared.uTime);
    } else {
      assert.equal(material.uniforms.uIcePhoto.value, photo);
      assert.equal(material.uniforms.uTime, skyTime);
      assert.equal(material.toneMapped, false, "the existing sky/ice colour-space contract is unchanged");
    }
    assert.equal(material.fog, false);
    assert.ok(!Object.values(material.uniforms).some(uniform => uniform.value?.isRenderTarget));
  }
  assert.equal(materials[0].transparent, false, "the walkable cotton remains opaque");
  assert.equal(materials[1].transparent, true);
  assert.equal(materials[5].depthWrite, false, "the cabin window remains clear");
  let photoDisposals = 0; photo.addEventListener("dispose", () => photoDisposals++);
  materials.forEach(material => material.dispose()); assert.equal(photoDisposals, 0);
  photo.dispose();
});

// Evaluate the actual short GLSL normal function with vector operations supplied
// by Three.js, then compare against its independent inverse-transpose reference.
function normalFromShader(shader) {
  const match = shader.match(/vec3 (?:cotton|baikal)WorldNormal\(mat4 transform,\s*vec3 localNormal\)\s*\{([^}]+)\}/);
  assert.ok(match);
  const body = match[1].replace(/vec3\s+/g, "let ")
    .replace(/transform\[(\d)\]\.xyz/g, "column(transform,$1)")
    .replace(/mat3\((cross\(b,\s*c\),\s*cross\(c,\s*a\),\s*cross\(a,\s*b\))\)\s*\*\s*localNormal/g, "mulColumns($1,localNormal)")
    .replace(/cofactor\s*\*=\s*([^;]+);/g, "cofactor=scale(cofactor,$1);")
    .replace(/return\s+cofactor\s*\*\s*([^;]+);/g, "return scale(cofactor,$1);");
  return new Function("column", "cross", "dot", "mulColumns", "scale", "inversesqrt", "max", `return (transform,localNormal)=>{${body}};`)(
    (matrix, index) => new THREE.Vector3().setFromMatrixColumn(matrix, index),
    (a, b) => a.clone().cross(b), (a, b) => a.dot(b),
    (a, b, c, n) => a.multiplyScalar(n.x).addScaledVector(b, n.y).addScaledVector(c, n.z),
    (v, scalar) => v.multiplyScalar(scalar), value => 1 / Math.sqrt(value), Math.max,
  );
}

test("scaled cloud shells and ice instances keep the correct surface normal, including parent shear and mirroring", () => {
  const cloudMaterial = cloud.createCloudSpaCottonMaterial("cloud", new THREE.Texture(), cloud.createCloudSpaCottonUniforms());
  const shared = baikal.createBaikalUniforms({});
  const materials = [cloudMaterial, baikal.createBaikalIceMaterial(shared), baikal.createBaikalHummockMaterial(shared), baikal.createBaikalGlassMaterial(shared)];
  const rotation = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(.33, .71, -.26));
  const transforms = [new THREE.Matrix4(), rotation.clone().scale(new THREE.Vector3(6, .2, 3)), rotation.clone().scale(new THREE.Vector3(-6, .2, 3))];
  transforms.push(transforms[1].clone().multiply(new THREE.Matrix4().makeRotationY(.8)).scale(new THREE.Vector3(.6, 2.2, 1.3)));
  const normals = [new THREE.Vector3(1, 1, 1).normalize(), new THREE.Vector3(.3, .9, -.2).normalize(), new THREE.Vector3(0, 1, 0)];
  for (const material of materials) {
    const transformNormal = normalFromShader(material.vertexShader);
    for (const matrix of transforms) for (const normal of normals) {
      const actual = transformNormal(matrix, normal), expected = normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(matrix)).normalize();
      assert.ok(actual.distanceTo(expected) < 1e-10, `${material.name} must follow the transformed surface`);
      assert.ok(Math.abs(actual.length() - 1) < 1e-10);
    }
    material.dispose();
  }
  cloudMaterial.uniforms.uCloudSurface.value.dispose();
});

test("unresolved ice highlights broaden without adding sparkle energy or exceeding the near-view peak", () => {
  const material = baikal.createBaikalIceMaterial(baikal.createBaikalUniforms({}));
  const body = material.fragmentShader.match(/float filteredIceSpecular\(float alignment, float sharpness, float variance\)\s*\{([^}]+)\}/)[1].replace(/float\s+/g, "let ");
  const filtered = new Function("pow", "max", "clamp", `return (alignment,sharpness,variance)=>{${body}};`)(Math.pow, Math.max, (v, low, high) => Math.min(high, Math.max(low, v)));
  for (const sharpness of [120, 260, 1500]) {
    let previousPeak = Infinity;
    const integrate = variance => { let total = 0; const samples = 20_000; for (let i = 0; i < samples; i++) total += filtered((i + .5) / samples, sharpness, variance); return total / samples; };
    const baseline = integrate(0);
    for (const variance of [0, 1e-5, .001, .01, .1]) {
      const peak = filtered(1, sharpness, variance);
      assert.ok(peak <= previousPeak && peak >= 0); previousPeak = peak;
      assert.ok(integrate(variance) <= baseline * 1.001, "pixel filtering must not introduce a glowing halo");
      for (const angle of [-1, 0, .6, .99, 1, 1.00001]) assert.ok(filtered(angle, sharpness, variance) <= 1);
    }
  }
  material.dispose();
});

test("snow grain fades before its world grid becomes subpixel and mobile keeps its bounded ice-depth budget", () => {
  const material = baikal.createBaikalIceMaterial(baikal.createBaikalUniforms({}));
  const shader = material.fragmentShader;
  const expression = shader.match(/float grainFade = ([^;]+);/)[1];
  const fade = new Function("smoothstep", `return (grainFootprint,dist)=>${expression};`)(smoothstep);
  assert.equal(fade(.1, 2), 1);
  assert.equal(fade(.85, 2), 0);
  assert.equal(fade(.1, 24), 0);
  let previous = 1;
  for (let footprint = 0; footprint < 2; footprint += .01) { const current = fade(footprint, 12); assert.ok(current <= previous && current >= 0); previous = current; }
  assert.doesNotMatch(shader, /gl_FragCoord/, "ice depth and grain patterns must stay attached to the world");
  assert.match(shader, /int steps = uLayers > 2\.5 \? int\(mix\(3\.0, 17\.0, near\)\) : int\(mix\(2\.0, 6\.0, near\)\)/);
  assert.match(shader, /int planes = uLayers > 2\.5 \? 8 : 4/);
  material.dispose();
});

test("bamboo sway normals remain perpendicular to the actual deformed stalk in both tangent directions", async () => {
  const { BAMBOO_STALK_VERT: shader } = await load("../lib/beach/bamboo-shader.ts", { UYUNI_SKY_FUNCTIONS: "", UYUNI_SKY_UNIFORMS: "" }, ["BAMBOO_STALK_VERT"]);
  const scalarLine = name => shader.match(new RegExp(`float ${name} = ([^;]+);`))[0].replace(/^float /, "let ");
  const worldExpression = shader.match(/vec3 world = (vec3\([\s\S]+?\));/)[1];
  const normalExpression = shader.match(/vNormal = (normalize\(vec3\([\s\S]+?\)\));/)[1];
  const make = body => new Function("sin", "max", "vec3", "normalize", `return (position,normal,aStalk,aSeed,uTime,uSway,aGround)=>{${body}};`)(Math.sin, Math.max, (x, y, z) => new THREE.Vector3(x, y, z), v => v.normalize());
  const positionAt = make(`${scalarLine("h")}${scalarLine("bend")}${scalarLine("sway")}return ${worldExpression};`);
  const normalAt = make(`${scalarLine("h")}${scalarLine("bendSlope")}${scalarLine("radius")}let radialNormal={x:normal.x/radius,y:normal.z/radius};return ${normalExpression};`);
  const epsilon = 1e-5;
  for (const height of [4, 15]) for (const radius of [.06, .18]) for (const time of [0, 2.3, 8.1]) for (const sway of [0, 1.1]) for (const h of [.1, .5, .95]) {
    const angle = .73, seed = { x: 1.4, w: .12 }, stalk = { x: 4, y: -3, z: height, w: radius };
    const point = new THREE.Vector3(Math.cos(angle), h, Math.sin(angle)), normal = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
    const at = p => positionAt(p, normal, stalk, seed, time, sway, 2);
    const vertical = at(point.clone().add(new THREE.Vector3(0, epsilon, 0))).sub(at(point.clone().add(new THREE.Vector3(0, -epsilon, 0)))).normalize();
    const around = at(new THREE.Vector3(Math.cos(angle + epsilon), h, Math.sin(angle + epsilon))).sub(at(new THREE.Vector3(Math.cos(angle - epsilon), h, Math.sin(angle - epsilon)))).normalize();
    const transformed = normalAt(point, normal, stalk, seed, time, sway, 2);
    assert.ok(Math.abs(transformed.dot(vertical)) < 1e-8, "the highlight must lean with the swaying stalk");
    assert.ok(Math.abs(transformed.dot(around)) < 1e-8, "the normal remains radial around the bent stalk");
    assert.ok(Math.abs(transformed.length() - 1) < 1e-10);
  }
});
