import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const ts = require("typescript");
const source = readFileSync(new URL("../components/MoruRefuge.tsx", import.meta.url), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
const module = { exports: {} };
vm.runInNewContext(js, { module, exports: module.exports, require: name => {
  if (name === "./ui") return { Sheet: ({ children }) => children };
  if (name === "next/link") return ({ children, href }) => React.createElement("a", { href }, children);
  if (name.endsWith(".module.css")) return {};
  return require(name);
}});
const { RefugeSheet } = module.exports;
const show = (tab, pet) => renderToStaticMarkup(React.createElement(RefugeSheet, { tab, pet, name: "모루" }));
const pet = {
  points: 2, ownedHomes: [0], homeId: 0,
  homes: [{ id: 9, cost: 0 }, { id: 10, cost: 0 }],
  menu: [{ id: "riceball", name: "김 주먹밥", price: 3, xp: 2 }], pantry: { riceball: 2 },
};

test("the guest can see both landscapes and the pantry without a private balance or a purchase action", () => {
  const home = show("hideaway", null), shop = show("market", null);
  assert.match(home, /바닷가 절벽/);
  assert.match(home, /산꼭대기 바위틈/);
  assert.match(home, /로그인하고 아지트 짓기/);
  assert.match(shop, /별 버터쿠키/);
  assert.doesNotMatch(shop, /방문포인트|내 가방|aria-label="김 주먹밥 사기"/);
});
test("the market uses server prices, balance and bag quantity", () => {
  const html = show("market", pet);
  assert.match(html, /내 가방 · 2/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>포인트 부족/);
  assert.match(show("market", { ...pet, points: 3 }), /aria-label="김 주먹밥 사기">사기/);
});
test("a new owner can build the first cliff and a returning owner decorates the active home", () => {
  assert.match(show("hideaway", pet), /여기에 짓기 · 무료/);
  const html = show("hideaway", { ...pet, homeId: 10, ownedHomes: [0, 10] });
  assert.match(html, /summit.webp/);
  assert.match(html, /이 아지트 꾸미기/);
});
