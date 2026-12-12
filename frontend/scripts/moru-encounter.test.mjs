import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

function compileLibrary(file) {
  const source = readFileSync(new URL(`../lib/${file}.ts`, import.meta.url), "utf8");
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
}

const petExports = {};
vm.runInNewContext(compileLibrary("pet"), { exports: petExports });
const encounterJs = compileLibrary("moru-encounter");
const currentUser = () => true;

function storage() {
  const items = new Map();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
    removeItem: (key) => items.delete(key),
  };
}

function setup(onStep = async () => {}) {
  const writes = [];
  const api = {};
  async function petRequest(path, { stage }, method) {
    assert.equal(path, "/encounter");
    assert.equal(method, "POST");
    writes.push(stage);
    await onStep(stage);
    return { encounterStage: stage };
  }
  vm.runInNewContext(encounterJs, {
    exports: api,
    window: { localStorage: storage(), sessionStorage: storage() },
    require(name) {
      assert.equal(name, "./pet");
      return { ENCOUNTER_STAGES: petExports.ENCOUNTER_STAGES, petRequest };
    },
  });
  return { api, writes };
}

test("a remembered guest page does not by itself change a signed-in account", async () => {
  const { api, writes } = setup();
  assert.equal(api.guestStoryPage(), "window");
  api.saveGuestStoryPage("egg");
  assert.equal(api.guestStoryPage(), "egg");
  const pet = { encounterStage: "path" };
  assert.equal(await api.finishGuestStory(pet, "first", currentUser), pet);
  assert.equal(api.guestStoryPage(), "egg");
  assert.deepEqual(writes, []);
});

test("sign-in from hatching advances only the remaining stages and consumes the handoff", async () => {
  const { api, writes } = setup();
  api.saveGuestStoryPage("hatch");
  api.requestStoryHandoff();
  const result = await api.finishGuestStory({ encounterStage: "egg" }, "first", currentUser);
  assert.equal(result.encounterStage, "complete");
  assert.deepEqual(writes, ["home", "incubator", "hatch", "complete"]);
  assert.equal(api.guestStoryPage(), "window");
  const anotherPet = { encounterStage: "window" };
  assert.equal(await api.finishGuestStory(anotherPet, "second", currentUser), anotherPet);
  assert.equal(writes.length, 4);
});

test("a failed write can be retried from the account's saved stage without handing the story to someone else", async () => {
  let saved = "path";
  let offline = true;
  const { api, writes } = setup(async (stage) => {
    if (offline && stage === "home") throw new Error("offline");
    saved = stage;
  });
  api.saveGuestStoryPage("hatch");
  api.requestStoryHandoff();
  await assert.rejects(api.finishGuestStory({ encounterStage: saved }, "first", currentUser), /offline/);
  assert.equal(saved, "egg");
  assert.equal(api.guestStoryPage(), "hatch");
  const otherPet = { encounterStage: "window" };
  assert.equal(await api.finishGuestStory(otherPet, "second", currentUser), otherPet);
  assert.deepEqual(writes, ["egg", "home"]);
  offline = false;
  const completed = await api.finishGuestStory({ encounterStage: saved }, "first", currentUser);
  assert.equal(completed.encounterStage, "complete");
  assert.deepEqual(writes, ["egg", "home", "home", "incubator", "hatch", "complete"]);
  assert.equal(api.guestStoryPage(), "window");
});

test("a sign-out during handoff stops further writes and preserves guest progress", async () => {
  let signedIn = true;
  const { api, writes } = setup(async () => { signedIn = false; });
  api.saveGuestStoryPage("hatch");
  api.requestStoryHandoff();
  const partial = await api.finishGuestStory({ encounterStage: "window" }, "first", () => signedIn);
  assert.equal(partial.encounterStage, "path");
  assert.deepEqual(writes, ["path"]);
  assert.equal(api.guestStoryPage(), "hatch");
});

test("older servers and players who already met Moru require no stage writes", async () => {
  const { api, writes } = setup();
  api.saveGuestStoryPage("hatch");
  api.requestStoryHandoff();
  const legacyPet = { name: "모루" };
  assert.equal(await api.finishGuestStory(legacyPet, "first", currentUser), legacyPet);
  const existingPet = { encounterStage: "complete" };
  assert.equal(await api.finishGuestStory(existingPet, "first", currentUser), existingPet);
  assert.deepEqual(writes, []);
  assert.equal(api.guestStoryPage(), "window");
});
