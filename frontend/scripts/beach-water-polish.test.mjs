import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
import * as THREE from "three";

async function load(file, dependencies, names) {
  const source = stripTypeScriptTypes(await readFile(new URL(file, import.meta.url), "utf8"), { mode: "transform" })
    .replace(/^import\s+[^\n]+\n/gm, "").replace(/\bexport\s+(?=function\b|const\b|class\b)/g, "");
  return vm.runInNewContext(`${source}\n({ ${names.join(",")} })`, dependencies);
}
const uyuni = await load("../lib/beach/uyuni-shader.ts", { SKY_FUNCTIONS: "", SKY_UNIFORMS: "", UYUNI_COAST_FUNCTIONS: "" }, ["UYUNI_WATER_FRAGMENT"]);
const garden = await load("../lib/beach/garden-shader.ts", { UYUNI_SKY_FUNCTIONS: "", UYUNI_SKY_UNIFORMS: "" }, ["GARDEN_WATER_FRAG"]);
const { HideoutWater } = await load("../lib/beach/sea-hideout-water.ts", { THREE }, ["HideoutWater"]);
const { daylightAt } = await load("../lib/beach/daylight.ts", {}, ["daylightAt"]);
const scene = new THREE.Scene(), hideout = new HideoutWater(scene);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function glintFromShader(source, name) {
  const body = source.match(new RegExp(`float ${name}\\(float alignment, float sharpness\\) \\{([\\s\\S]*?)\\n\\s*\\}`))[1]
    .replace(/\bfloat\s+/g, "let ");
  const evaluate = new Function("alignment", "sharpness", "fwidth", "pow", "clamp", body);
  return (alignment, sharpness, footprint) => evaluate(alignment, sharpness, () => footprint, Math.pow, clamp);
}

test("subpixel water highlights widen without gaining energy or emitting invalid colors", () => {
  const cases = [
    [uyuni.UYUNI_WATER_FRAGMENT, "uyuniWaterGlint", 680],
    [garden.GARDEN_WATER_FRAG, "gardenWaterGlint", 520],
    [hideout.material.fragmentShader, "hideoutWaterGlint", 210],
  ];
  for (const [source, name, sharpness] of cases) {
    const glint = glintFromShader(source, name);
    let previousPeak = 1;
    for (const footprint of [0, 0.0002, 0.002, 0.01, 0.1, 1]) {
      const peak = glint(1, sharpness, footprint);
      assert.ok(peak <= previousPeak + 1e-12, `${name}: filtering does not brighten the peak`);
      previousPeak = peak;
      for (const alignment of [-1, 0, 0.5, 0.98, 0.999, 1, 1.01]) {
        const value = glint(alignment, sharpness, footprint);
        assert.ok(Number.isFinite(value) && value >= 0 && value <= 1, `${name}: finite bounded highlight`);
      }
    }
    const integrate = footprint => {
      let sum = 0;
      for (let i = 0; i < 10000; i++) sum += glint((i + 0.5) / 10000, sharpness, footprint) / 10000;
      return sum;
    };
    const unfiltered = integrate(0), filtered = integrate(0.002);
    assert.ok(filtered <= unfiltered * 1.01 && filtered >= unfiltered * 0.98, `${name}: broadening preserves integrated energy`);
  }
});

test("hideout reflection normals follow the original displaced water geometry", () => {
  const vertex = hideout.material.vertexShader, fragment = hideout.material.fragmentShader;
  const displacement = vertex.match(/p\.y\+=([^;]+);/)[1].replace(/p\.x/g, "x").replace(/p\.z/g, "z");
  const height = new Function("x", "z", "time", "sin", `return ${displacement}`);
  const swell = new Function("p", "time", "sin", `return ${fragment.match(/float swell=([^;]+);/)[1]}`);
  const second = new Function("p", "time", `return ${fragment.match(/float second=([^;]+);/)[1]}`);
  const components = fragment.match(/vec2 slope=vec2\(([\s\S]*?)\);/)[1].split(",");
  const slopes = components.map(expression => new Function("p", "swell", "second", "cos", `return ${expression.trim()}`));
  const h = (x, z, t) => height(x, z, t, Math.sin), epsilon = 0.0001;
  for (const t of [0, 5.5, 60]) for (const x of [-70, -5, 0, 33]) for (const z of [-90, -20, 10]) {
    const p = { x, y: z }, a = swell(p, t, Math.sin), b = second(p, t);
    const dx = (h(x + epsilon, z, t) - h(x - epsilon, z, t)) / (epsilon * 2);
    const dz = (h(x, z + epsilon, t) - h(x, z - epsilon, t)) / (epsilon * 2);
    assert.ok(Math.abs(slopes[0](p, a, b, Math.cos) - dx) < 1e-7, `x slope at ${x},${z},${t}`);
    assert.ok(Math.abs(slopes[1](p, a, b, Math.cos) - dz) < 1e-7, `z slope at ${x},${z},${t}: ${slopes[1](p, a, b, Math.cos)} vs ${dz}`);
  }
});

test("subpixel ripple weights fall smoothly while the nearby mirror and night balance stay intact", () => {
  for (const source of [uyuni.UYUNI_WATER_FRAGMENT, garden.GARDEN_WATER_FRAG]) {
    const bands = [...source.matchAll(/float (?:waterDetail|fineWater|rainDetail|wakeDetail) = 1\.0 - smoothstep\(([\d.]+), ([\d.]+), pixelWorld\)/g)];
    assert.ok(bands.length >= 2);
    for (const [, lo, hi] of bands) {
      const a = Number(lo), b = Number(hi);
      assert.ok(b > a && a > 0);
      let last = 1;
      for (let i = 0; i <= 100; i++) {
        const weight = 1 - smoothstep(a, b, i * b / 100);
        assert.ok(weight >= 0 && weight <= last + 1e-12);
        last = weight;
      }
      assert.equal(1 - smoothstep(a, b, a / 2), 1, "resolved nearby waves retain their shape");
      assert.equal(1 - smoothstep(a, b, b * 2), 0, "distant subpixel waves become calm");
    }
  }
  assert.match(uyuni.UYUNI_WATER_FRAGMENT, /mix\(0\.58 \+ fresnel \* 0\.4, 0\.91 \+ fresnel \* 0\.08, mirrorNight\)/);
  assert.match(uyuni.UYUNI_WATER_FRAGMENT, /sunGlint \* 0\.045 \* \(1\.0 - mirrorNight\)/);
  assert.match(uyuni.UYUNI_WATER_FRAGMENT, /color = uyuniWaterHorizon\(color, incoming, night\)/);
});

test("garden out-of-frame reflection rays fade to sky instead of stretching capture edges", () => {
  const source = garden.GARDEN_WATER_FRAG;
  assert.match(source, /coverage = smoothstep\(0\.0, 0\.02, edge\) \* step\(0\.0001, proj\.w\)/);
  const coverage = (u, v, w) => smoothstep(0, 0.02, Math.min(u, 1 - u, v, 1 - v)) * Number(w >= 0.0001);
  for (const [u, v] of [[-0.01, 0.5], [1.01, 0.5], [0.5, -0.01], [0.5, 1.01]]) assert.equal(coverage(u, v, 1), 0);
  assert.equal(coverage(0.5, 0.5, -1), 0);
  assert.equal(coverage(0.03, 0.5, 1), 1);
  assert.ok(coverage(0.01, 0.5, 1) > 0 && coverage(0.01, 0.5, 1) < 1);
  assert.equal((source.match(/texture2D\(uReflection,/g) ?? []).length, 1, "reflection still costs one texture lookup");
});

test("hideout day and night use the sky's light directions without adding meshes or passes", () => {
  const object = scene.children[0], geometry = object.geometry;
  for (const hour of [5, 12, 18.5, 22]) {
    const d = daylightAt(hour); hideout.applyDaylight(d);
    assert.deepEqual(hideout.material.uniforms.sun.value.toArray(), Array.from(d.sun));
    assert.deepEqual(hideout.material.uniforms.moon.value.toArray(), Array.from(d.moon));
    assert.equal(hideout.material.uniforms.night.value, d.stars);
  }
  assert.equal(scene.children.length, 1);
  assert.equal(geometry.parameters.widthSegments, 175);
  assert.equal(geometry.parameters.width, 620);
  assert.equal(hideout.material.toneMapped, false, "matches the existing display-referred hideout sky");
  assert.equal(hideout.material.transparent, false);
  assert.ok(!/sampler2D/.test(hideout.material.fragmentShader));
  geometry.dispose(); hideout.material.dispose();
});
