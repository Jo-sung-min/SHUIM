import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const ts = require("typescript");

function loadSource(file, loadDependency, globals = {}) {
  const source = readFileSync(new URL(file, import.meta.url), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(js, { require: loadDependency, module, exports: module.exports, ...globals });
  return module.exports;
}

const loadComponent = (name, deps, globals) => loadSource(`../components/${name}.tsx`, deps, globals);
const scriptModule = loadSource("../lib/moru-encounter-script.ts", require);
const petModule = loadSource("../lib/pet.ts", require);
const pages = Array.from(petModule.ENCOUNTER_STAGES).slice(0, -1);
const script = scriptModule.ENCOUNTER_SCRIPT;

function storyComponents({ jsxRuntime = require("react/jsx-runtime"), petReact = React, globals } = {}) {
  const empty = () => null;
  const stub = new Proxy({ __esModule: true, default: empty }, { get: (target, key) => target[key] ?? empty });
  const mockRequire = (name) => {
    if (name === "react") return React;
    if (name === "react/jsx-runtime") return jsxRuntime;
    if (name === "@/lib/moru-encounter-script") return scriptModule;
    if (name === "@/lib/pet") return petModule;
    if (name === "next/link") return ({ children, ...props }) => React.createElement("a", props, children);
    if (name.endsWith(".module.css")) return new Proxy({}, { get: (_, key) => key === "__esModule" ? false : String(key) });
    if (name === "./MoruEncounterScene") return scene;
    if (name === "./MoruEncounter") return encounter;
    return stub;
  };
  const scene = loadComponent("MoruEncounterScene", mockRequire);
  const encounter = loadComponent("MoruEncounter", mockRequire, globals);
  const petRoom = loadComponent("MoruPet", name => name === "react" ? petReact : mockRequire(name));
  return { PetRoom: petRoom.default, Encounter: encounter.default };
}

test("opening the guest's window enters the player, and leaving keeps a way back to the story", () => {
  const reader = bookmarkedPlayer();
  const html = reader.renderHome();
  assert.match(html, /data-stage="window"/);
  assert.match(html, /…톡\./);
  assert.match(html, /data-mode="cover"/);
  assert.match(html, /<button[^>]+aria-label="창문을 연다"/);
  assert.match(html, /aria-label="메뉴"/);
  assert.doesNotMatch(html, /<dialog|href="\/auth"|role="progressbar"|이사하기|textarea/);
  reader.click("창문을 연다");
  const playing = reader.renderHome();
  assert.match(playing, /<dialog[^>]+aria-label="모루와의 첫 만남"[\s\S]+data-mode="playing" data-stage="path"/);
  assert.match(playing, /뚜벅, 뚜벅\./);
  reader.click("잠시 나가기");
  const cover = reader.renderHome();
  assert.doesNotMatch(cover, /<dialog/);
  assert.match(cover, /이어서 읽기/);
  reader.click("이어서 읽기");
  assert.match(reader.renderHome(), /<dialog[\s\S]+data-mode="playing" data-stage="path"/);
});

// Remount after each click to exercise the real buttons and their saved bookmarks.
function bookmarkedPlayer() {
  const runtime = require("react/jsx-runtime");
  const buttons = new Map();
  const intercept = (create) => (type, props, key) => {
    if (type === "button") buttons.set(props["aria-label"] ?? props.children, props);
    return create(type, props, key);
  };
  const items = new Map();
  const localStorage = { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
  // Preserve the parent screen's state between server renders. The reader remounts from its bookmark.
  const slots = [];
  let cursor = 0;
  const petReact = { ...React, useState(initial) {
    const slot = cursor++;
    if (!(slot in slots)) slots[slot] = typeof initial === "function" ? initial() : initial;
    return [slots[slot], value => { slots[slot] = typeof value === "function" ? value(slots[slot]) : value; }];
  } };
  const { Encounter, PetRoom } = storyComponents({
    petReact,
    jsxRuntime: { ...runtime, jsx: intercept(runtime.jsx), jsxs: intercept(runtime.jsxs) },
    globals: { window: { localStorage } },
  });
  const checkpoints = [];
  let stage = "window";
  let playing = false;
  return {
    checkpoints,
    renderHome() {
      cursor = 0;
      buttons.clear();
      return renderToStaticMarkup(React.createElement(PetRoom, { userId: null }));
    },
    render(overrides = {}) {
      buttons.clear();
      return renderToStaticMarkup(React.createElement(Encounter, {
        stage, playing, reader: "guest", busy: false, error: "", finishLabel: "로그인하고 함께 살기",
        onOpen() { playing = true; },
        onAdvance(next) { checkpoints.push(next); stage = next; },
        ...overrides,
      }));
    },
    click(label, detail = 1) {
      const button = buttons.get(label);
      assert.ok(button, `Missing button: ${label}`);
      button.onClick({ detail });
    },
  };
}

test("reading resumes at each line; hesitating revisits the egg question before any checkpoint is saved", () => {
  const reader = bookmarkedPlayer();
  const step = (label = "다음 대사") => { reader.click(label); return reader.render(); };

  assert.match(reader.render(), /…톡\./);
  assert.match(step("창문을 연다"), /뚜벅, 뚜벅\./);
  assert.match(step(), /바스락/);
  assert.match(step(), /…어\? 뭐지\?/);
  assert.match(step("잠시 귀를 기울인다"), /발치/);
  assert.deepEqual(reader.checkpoints, ["path"]);
  assert.match(step(), /작은 알/);
  assert.match(step(), /아까부터 여기 있었니\?/);
  assert.match(step("곁에 조금 더 머문다"), /풀숲/);
  assert.match(step(), /손끝 바로 밑에서 톡/);
  assert.match(step(), /이 알을 주워 가겠습니까\?/);
  assert.ok(step("그대로 둘까 망설인다").includes(script.egg.hesitate.text));
  assert.match(step(), /이 알을 주워 가겠습니까\?/);
  assert.deepEqual(reader.checkpoints, ["path", "egg"]);

  assert.doesNotMatch(reader.render({ reader: "someone-else" }), /이 알을 주워 가겠습니까\?/);
  assert.match(reader.render({ playing: false }), /이어서 읽기/);
  reader.click("이어서 읽기");
  assert.match(reader.render(), /이 알을 주워 가겠습니까\?/);
  assert.match(step("품에 안고 집으로 간다"), /작은 상자/);
  step();
  assert.match(step("알을 두 손으로 감싼다"), /두 손/);
  step();
  assert.match(step(), /작은 아이/);
  step();
  step();
  assert.match(step(), /안녕, 모루\./);
  assert.match(reader.render({ finishLabel: undefined }), /모루와 살아간다/);
  assert.match(reader.render({ busy: true }), /disabled=""/);
  reader.click("로그인하고 함께 살기");
  assert.deepEqual(reader.checkpoints, pages.slice(1));
  reader.render();
  reader.click("로그인하고 함께 살기", 2);
  reader.click("로그인하고 함께 살기");
  assert.deepEqual(reader.checkpoints, ["path", "egg", "home", "incubator", "hatch", "complete"]);
});

test("every checkpoint renders its first line in the player and keeps the sign-in choice for the ending", () => {
  const { Encounter } = storyComponents();
  for (const stage of pages) {
    const html = renderToStaticMarkup(React.createElement(Encounter, {
      stage, playing: true, busy: false, error: "", onAdvance() {}, finishLabel: "로그인하고 함께 살기",
    }));
    assert.ok(html.includes(`data-stage="${stage}"`), stage);
    assert.ok(html.includes(script[stage].start.text), stage);
    assert.match(html, /aria-label="다음 대사"/);
    assert.doesNotMatch(html, /로그인하고 함께 살기/);
  }
});

function reachable(start, links) {
  const visited = new Set();
  const pending = [start];
  while (pending.length) {
    const node = pending.pop();
    if (visited.has(node)) continue;
    visited.add(node);
    pending.push(...(links.get(node) ?? []));
  }
  return visited;
}

test("all dialogue and choices can be reached and lead to the next saved checkpoint", () => {
  assert.deepEqual(Object.keys(script).sort(), [...pages].sort());
  for (const [index, page] of pages.entries()) {
    const nodes = script[page];
    const checkpoint = petModule.ENCOUNTER_STAGES[index + 1];
    const links = new Map();
    const incoming = new Map();
    for (const [key, beat] of Object.entries(nodes)) {
      const id = `${page}.${key}`;
      assert.ok(beat.text.trim(), id);
      assert.notEqual(Boolean(beat.next), Boolean(beat.choices?.length), id);
      const targets = beat.next ? [beat.next] : beat.choices.map(({ label, to }) => {
        assert.ok(label.trim(), id);
        return to;
      });
      if (beat.choices) assert.equal(new Set(beat.choices.map(choice => choice.label)).size, beat.choices.length, id);
      links.set(key, targets);
      for (const target of targets) {
        assert.ok(target === checkpoint || Object.hasOwn(nodes, target), `${id} → ${target}`);
        if (!incoming.has(target)) incoming.set(target, []);
        incoming.get(target).push(key);
      }
    }
    const expected = new Set([...Object.keys(nodes), checkpoint]);
    assert.deepEqual(reachable("start", links), expected, `${page}: unreachable dialogue`);
    assert.deepEqual(reachable(checkpoint, incoming), expected, `${page}: branch with no way forward`);
  }
});

test("a companion the server does not list yet (Moring on an older backend) is not offered", () => {
  const empty = () => null;
  const { companionChoices } = loadComponent("MoruCompanion", (name) =>
    name === "react/jsx-runtime" ? require(name) : name.endsWith(".module.css") ? {} : empty);
  const ids = (allowed) => companionChoices(allowed).map((c) => c.id).join(" ");
  assert.equal(ids(undefined), "moru noa leo lumi"); // 옛 서버: 응답에 appearances 가 없다
  assert.equal(ids(["moru", "noa", "leo", "lumi", "moring"]), "moru noa leo lumi moring");
  assert.equal(ids(["bamu", "mongul"]), "bamu mongul");
  assert.equal(ids(["kkomi"]), "kkomi");
  assert.equal(ids(["moru"]), "moru"); // 서버가 받아 주는 것만
});

test("both dark companions render their own complete atlas across moods, care and talk", () => {
  const source = readFileSync(new URL("../components/CompanionSheetSprite.tsx", import.meta.url), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(js, { require: (name) => name.endsWith(".module.css") ? {} : require(name), module, exports: module.exports });
  const poses = [
    ...[1, 2, 3, 4, 5].map((stage) => ({ mood: "idle", stage })),
    ...["happy", "pet", "eat", "sleep"].map((mood) => ({ mood })),
    ...["tired", "happy", "sad", "anxious", "bored", "just"].map((talk) => ({ mood: "pet", talk })),
  ];
  for (const appearance of ["bamu", "mongul"]) {
    const atlas = readFileSync(new URL(`../public/companions/${appearance}.png`, import.meta.url));
    assert.equal(atlas.readUInt32BE(16), 576);
    assert.equal(atlas.readUInt32BE(20), 1440);
    for (const [row, pose] of poses.entries()) {
      const html = renderToStaticMarkup(React.createElement(module.exports.default, { appearance, ...pose }));
      assert.ok(html.includes(`href="/companions/${appearance}.png"`));
      assert.ok(html.includes(`y="${-96 * row}" width="576" height="1440"`), JSON.stringify(pose));
    }
  }
});
