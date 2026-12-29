// Runs the built package's own scripts (stock + ours) with a fake phone.
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";

const ZIP = new URL("../build/keyboard/application.zip", import.meta.url).pathname;
const read = (n) => execFileSync("unzip", ["-p", ZIP, n], { encoding: "utf8", maxBuffer: 1e8 });
const scripts = [...read("index.html").matchAll(/<script defer=""[^>]*src="([^"]+)"/g)].map((m) => m[1])
  .filter((s) => /^js\/(keypad|imeconnect|predict|kb_|key_layers|debounce)/.test(s));
const SRC = scripts.map((s) => [s, read(s)]);

class El {
  constructor() { this.children = []; this.dataset = {}; this.style = {}; this.offsetWidth = 10; this.clientWidth = 30; this._t = "";
    const c = this.c = new Set();
    this.classList = { add: (x) => c.add(x), remove: (x) => c.delete(x), toggle: (x, v) => (v ? c.add(x) : c.delete(x)) }; }
  set innerHTML(h) { this.children = [...h.matchAll(/<span class="([^"]*)">([^<]*)<\/span>/g)].map((m) => { const e = new El(); e.c.add(m[1]); e._t = m[2]; return e; }); }
  set textContent(t) { this._t = t; this.children = []; }
  get textContent() { return this._t; }
  set className(n) { this.c.add(n); }
  setAttribute() {} removeAttribute() {}
  querySelector(q) { const n = /"(.+)"/.exec(q)[1]; return phoneEls["symbols-container"].children.find((c) => c.dataset.number === n); }
  appendChild(e) { this.children.push(e); }
  getElementsByClassName(n) { return this.children.flatMap((k) => [...(k.c.has(n) ? [k] : []), ...k.getElementsByClassName(n)]); }
}

let phoneEls;
function phone({ words = {}, store = {}, mode = "T9" } = {}) {
  const els = phoneEls = {}, el = (id) => els[id] || (els[id] = new El());
  for (let i = 0; i < 3; i++) el("soft-keys").appendChild(new El());
  const ctx = new EventTarget();
  Object.assign(ctx, { inputType: "text", inputMode: "", isFromApp: true, text: "", comp: "",
    setComposition(t) { this.comp = t; }, endComposition(t) { this.text += t; this.comp = ""; },
    deleteBackward() { this.text = this.text.slice(0, -1); }, sendKey(a, b) { this.text += String.fromCharCode(b || a); } });
  Object.defineProperty(ctx, "textBeforeCursor", { get() { return this.text + this.comp; } });
  ctx.textAfterCursor = "";
  let digits = "";
  const g = { console: { log() {}, warn() {}, error(e) { throw new Error(e); } }, setTimeout: () => 1, clearTimeout() {}, Blob, screen: { orientation: { type: "portrait-primary" } },
    KeyboardEvent: { DOM_VK_RETURN: 13, DOM_VK_BACK_SPACE: 8, ...Object.fromEntries([..."0123456789"].map((d) => ["DOM_VK_" + d, 48 + +d])) },
    document: { documentElement: new El(), getElementById: el, createElement: () => new El(), getElementsByClassName: () => el("symbols-container").children, body: new El(), dir: "ltr" },
    localStorage: { getItem: (k) => store[k] ?? null, setItem() {} }, addEventListener() {},
    navigator: { mozInputMethod: { inputcontext: ctx, addEventListener() {}, clearAll() {} }, mozL10n: { get: () => "spell" }, getDeviceStorage: () => ({ get: () => ({}) }) },
    IMEConnect: function () { return { name: "Kika", setLanguage: () => 0, importDictionary() {},
      setLetter(p, c) { if (c === 13) digits = ""; else if (c === 8) digits = digits.slice(0, -1); else if (p === 0) digits += String.fromCharCode(c); },
      get candidateWord() { const w = words[digits] || []; return w.length ? ">" + w.join("|") + "|" : ""; } }; } };
  g.window = g;
  vm.createContext(g);
  for (const [n, s] of SRC) vm.runInContext(s, g, { filename: n });
  const kp = new g.Keypad();
  kp.layout = "9key"; kp.maps = new g.Keymaps(); kp.t9 = new g.T9Mode("9key", kp.maps); kp.t9.start();
  kp.symbols = new g.Symbols(kp); kp.symbols.start(); kp.keypadHelper = { LANGUAGES_ICON_TEXT: {}, setActiveMode() {} };
  kp.softKeys = el("soft-keys"); kp.panel = el("candidates"); kp.container = el("candidates-container"); kp.scrollable = el("candidates-scrollable");
  kp.inputMethod = g.navigator.mozInputMethod; kp.inputLanguage = "english_us"; kp.t9.inputLanguage = "english_us"; kp.isT9Enabled = true;
  kp._monitorAll(); kp.inputMode = mode; kp.t9.setActive(mode === "T9");
  let now = 1000;
  const send = (type, key) => { const e = new Event(type, { cancelable: true });
    Object.defineProperty(e, "detail", { value: { key, timeStamp: now } }); ctx.dispatchEvent(e); return e.defaultPrevented; };
  const p = { ctx, kp, g, send, wait: (ms) => { now += ms; }, down: (k) => send("keydown", k), up: (k) => send("keyup", k),
    tap(k, hold = 40) { const d = p.down(k); send("keypress", k); now += hold; p.up(k); return d; },
    type(s, gap = 200) { for (const k of s) { p.tap(k); now += gap; } },
    strip: () => el("candidates-scrollable").children.map((c) => c.textContent) };
  return p;
}
const W = { 4: ["g", "h", "i"], 46: ["in", "go"], 4663: ["good", "home", "gone"], 86: ["to", "un"], 843: ["the"], 466: ["goo", "inn"], 8: ["t", "u"] };

test("scripts load in order, ours before keyboard_app.js", () => {
  const all = [...read("index.html").matchAll(/src="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(all.indexOf("js/keypad.js") < all.indexOf("js/debounce.js"));
  assert.ok(all.indexOf("js/predict_rules.js") < all.indexOf("js/keyboard/keyboard_app.js"));
});
test("123: a bounce types once, a slower repeat types twice", () => {
  const p = phone({ mode: "123" });
  p.tap("4"); p.wait(20); assert.equal(p.tap("4"), true); p.wait(200); p.tap("4");
  assert.equal(p.ctx.text, "44");
});
test("different keys in quick succession are never dropped", () => {
  const p = phone({ mode: "123" });
  for (const k of "456123") p.tap(k, 5);
  assert.equal(p.ctx.text, "456123");
});
test("T9: a bounced digit is not added, including on keyup", () => {
  const p = phone({ words: W });
  p.tap("8"); p.wait(20); p.tap("8"); p.wait(200); p.tap("6");
  assert.equal(p.kp.t9.__prDigits, "86"); assert.equal(p.ctx.comp, "To");
});
test("multi-tap 2-2-2 still gives c", () => {
  const p = phone({ mode: "abc" });
  p.kp.t9.getCandidatesByAPI = function (c, n) { this.n = n; return ["a", "b", "c", "2"]; };
  p.kp.t9.getCandidateIndexByAPI = function () { return this.n - 1; };
  p.tap("2"); p.wait(100); p.tap("2"); p.wait(100); p.tap("2");
  assert.equal(p.ctx.comp, "c");
});
test("Select: the bounce after picking a word does not reach the app", () => {
  const p = phone({ words: W });
  p.type("86"); p.tap("Enter"); assert.equal(p.ctx.text, "To");
  p.wait(60); assert.equal(p.tap("Enter"), true);
  p.wait(600); assert.equal(p.down("Enter"), false); // deliberate: goes to the app
});
test("a held key's repeats and release are kept", () => {
  const p = phone({ mode: "123" });
  assert.equal(p.down("ArrowDown"), false);
  for (let i = 0; i < 5; i++) { p.wait(30); assert.equal(p.down("ArrowDown"), false); }
  assert.equal(p.up("ArrowDown"), false);
});
test("Backspace bounce on a field it just emptied doesn't act as Back", () => {
  const p = phone({ mode: "123" });
  p.ctx.text = "4"; p.tap("Backspace"); assert.equal(p.ctx.text, "");
  p.wait(20); assert.equal(p.tap("Backspace"), true);
  p.wait(300); assert.equal(p.tap("Backspace"), false);
});
test("rules: 'first' and context reorder the list, spell entry stays", () => {
  const rules = { 4: { first: "I" }, 4663: { home: ["going"], good: ["very"] } };
  const store = { "keyboard.predict.v1": JSON.stringify({ enabled: true, rules }) };
  let p = phone({ words: W, store });
  p.ctx.text = "x "; p.type("4"); assert.equal(p.ctx.comp, "I");
  p = phone({ words: W, store });
  p.ctx.text = "I'm going "; p.type("4663"); assert.equal(p.ctx.comp, "home");
  assert.deepEqual(p.strip(), ["home", "good", "gone", "(spell)"]);
  p.tap("ArrowRight"); assert.equal(p.ctx.comp, "good");
  p = phone({ words: W, store });
  p.ctx.text = "very "; p.type("4663"); p.tap("Enter"); assert.equal(p.ctx.text, "very good");
});
test("rules: the word just committed counts before the text catches up", () => {
  const store = { "keyboard.predict.v1": JSON.stringify({ rules: { 46: { go: ["to"] } } }) };
  const p = phone({ words: W, store });
  p.ctx.text = "x "; p.type("860");
  p.ctx.text = "x "; p.type("46"); assert.equal(p.ctx.comp, "go");
});
test("no rule: the engine's list is untouched", () => {
  const p = phone({ words: W, store: { "keyboard.predict.v1": '{"rules":{}}' } });
  p.ctx.text = "x "; p.type("4663"); assert.deepEqual(p.strip(), ["good", "home", "gone", "(spell)"]);
});
test("symbols page is debounced and still inserts", () => {
  const p = phone({ mode: "123" });
  p.tap("*"); p.wait(300); assert.ok(p.kp.symbols.isActive());
  p.tap("SoftRight"); p.wait(20); p.tap("SoftRight"); assert.equal(p.kp.symbols.pageIndex, 1);
  p.wait(300); p.tap("1"); assert.equal(p.ctx.text, "+");
});
test("built-in defaults are packaged; bad saved settings fall back", () => {
  const p = phone({ store: { "keyboard.debounce.v1": "{oops", "keyboard.predict.v1": '{"rules":[]}' } });
  assert.equal(p.g.KbConfig.debounce.COOLDOWN_T9, 125);
  assert.ok(Object.keys(p.g.KbConfig.predict.rules).length > 10);
});
