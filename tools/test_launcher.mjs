// The dialer's debounce, in the built home screen: our script, and the stock
// DialerInput.onKeyDown with our edit, cut out of the package.
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";

const ZIP = new URL("../build/launcher/application.zip", import.meta.url).pathname;
const STOCK = new URL("../vendor/stock/launcher.gaiamobile.org/application.zip", import.meta.url).pathname;
const read = (zip, n) => execFileSync("unzip", ["-p", zip, n], { encoding: "utf8", maxBuffer: 1e8 });
const names = (zip) => execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).split("\n").filter((n) => n && !n.endsWith("/")).sort();
const BUNDLE = read(ZIP, "dist/app.bundle.js");
const OURS = BUNDLE.slice(0, BUNDLE.indexOf("webpackJsonp("));

// The method that has our edit, from its name to the next method's.
const at = BUNDLE.lastIndexOf('{key:"onKeyDown",value:', BUNDLE.indexOf("__dialBounce&&"));
const METHOD = BUNDLE.slice(at + '{key:"onKeyDown",value:'.length, BUNDLE.indexOf('}},{key:"_observe_phone.ring.keypad"', at) + 1);

function dialer({ stored, broken } = {}) {
  const listeners = [], observers = [];
  const log = [], g = { dump: (s) => log.push(s), setTimeout: () => 1, clearTimeout() {},
    addEventListener: (type, f, capture) => { assert.equal(type, "keydown"); assert.equal(capture, true); listeners.push(f); } };
  g.window = g;
  if (!broken) g.SettingsListener = { observe(name, def, f) { if (name !== "dialer.debounce.cooldown") return; observers.push(f); f(stored === undefined ? def : stored); } };
  vm.createContext(g);
  vm.runInContext(OURS, g);
  vm.runInContext("var E={default:{translate:function(k){return k}}},h={default:{query:function(){return false}}},_={isLandscape:false};var onKeyDown=" + METHOD, g);
  let clock = 0;
  const field = { value: "", SPECIAL_CHARS: ["*", "+", ","], specialCharsCount: 3, playDialTone() {}, onInput() {}, getNowTime: () => clock,
    element: { setSelectionRange() {}, get value() { return field.value; }, set value(v) { field.value = v; }, get selectionStart() { return field.value.length; } },
    insertKeyAtCaret(k) { field.value += k; } };
  const event = (key, timeStamp) => ({ key, timeStamp, target: {}, prevented: false, stopPropagation() {}, preventDefault() { this.prevented = true; } });
  return { field, log, set: (v) => observers.forEach((f) => f(v)),
    // On the home screen: only the listener sees the event; the dialer gets the key.
    first(key, t) { listeners.forEach((f) => f(event(key, t))); field.value = ""; g.onKeyDown.call(field, { key, nonTranslated: true }); },
    press(key, t) { clock = t; const e = event(key, t); listeners.forEach((f) => f(e)); g.onKeyDown.call(field, e); return e; } };
}

test("a bounce is dropped, a real double and other keys are not", () => {
  const d = dialer();
  for (const [k, t] of [["6", 1000], ["6", 1040], ["6", 1124], ["5", 1130], ["6", 1300], ["6", 1425]]) d.press(k, t);
  assert.equal(d.field.value, "6566");
});
test("a dropped press doesn't get typed by the field itself", () => {
  const d = dialer();
  d.press("6", 1000);
  assert.equal(d.press("6", 1030).prevented, true);
  assert.deepEqual(d.log, ["[ldebounce] drop 6 30ms\n"]);
});
test("first digit from the home screen: always kept, its bounces dropped", () => {
  const d = dialer();
  d.first("6", 5000);
  d.press("6", 5040); d.press("6", 5090);
  assert.equal(d.field.value, "6");
  d.press("6", 5200);
  assert.equal(d.field.value, "66");
  d.first("6", 5250); // dialer closed and opened again
  assert.equal(d.field.value, "6");
});
test("a bounce of * doesn't turn it into +", () => {
  const d = dialer();
  d.press("*", 1000); d.press("*", 1050);
  assert.equal(d.field.value, "*");
});
test("the setting: other values, off, junk, live changes", () => {
  let d = dialer({ stored: 300 });
  d.press("1", 1000); d.press("1", 1250); assert.equal(d.field.value, "1");
  d.set(0); d.press("1", 1251); assert.equal(d.field.value, "11");
  for (const junk of ["abc", -5, 5000, null, NaN]) {
    d = dialer({ stored: junk });
    d.press("1", 1000); d.press("1", 1124); d.press("1", 1125);
    assert.equal(d.field.value, "11", String(junk));
  }
});
test("events without a usable time, or a clock that restarted, are kept", () => {
  const d = dialer();
  d.press("1", 0); d.press("1", 0); assert.equal(d.field.value, "11");
  d.press("2", 90000); d.press("2", 10); assert.equal(d.field.value, "1122");
});

// The arrow keys and the side menu: our script, plus the stock handlers with our edits.
const cut = (from, to) => { const a = BUNDLE.indexOf(from); assert.ok(a > 0, from); return BUNDLE.slice(a + from.length, BUNDLE.indexOf(to, a)); };
const MAIN = "n.onKeyDown=" + cut('n.name="MainView",n.onKeyDown=', ",n.isValidKeyUp=");
const SIDE = cut('n.sidemenuItems=[],n.generateItems=', ",n.onKeyDown=");
function home(settings = {}, store = {}, slow = false) {
  const did = [], obs = {}, timers = [], intervals = [], app = (id, name, more) => ({ uid: `app://${id}/m`, manifestURL: `app://${id}/m`, origin: `app://${id}`,
    displayName: name, enabled: true, type: "mozapp", manifest: { name }, mozApp: { launch: (e) => did.push("launch " + id + (e ? "+" + e : "")) }, ...more });
  const apps = [app("sms", "Messages"), app("store", "Store"), app("maps", "Maps"), app("kb", "Keyboard", { manifest: { role: "input" } }),
    app("com", "Phone", { uid: "app://com/m+dialer", entry: "dialer" }), app("com", "Call Log", { uid: "app://com/m+calllog", entry: "calllog" }),
    { uid: "https://x.com/", url: "https://x.com/", manifestURL: "https://x.com/", type: "bookmark", displayName: "Pinned", enabled: true, manifest: {} }];
  const g = { dump() {}, console, addEventListener() {}, setTimeout: (f) => timers.push(f), clearTimeout() {}, clearInterval() {}, setInterval: (f) => intervals.push(f),
    MozActivity: function (a) { did.push(a.name + " " + (a.data.url || "")); }, AppStore: { apps, on() {}, notifyChange: () => did.push("redraw") },
    SettingsListener: { observe(n, def, f) { obs[n] = f; if (!slow) f(n in settings ? settings[n] : def); } }, now: 1000,
    navigator: { engmodeExtension: { getPropertyValue: () => "ATT", readRoValue: () => "" }, mozSettings: { createLock: () => ({ set: (o) => did.push(o) }) } }, document: { readyState: "complete" },
      localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem(k, v) { store[k] = v; } } };
  g.window = g;
  vm.createContext(g);
  vm.runInContext("Date.now=function(){return now};" + OURS, g);
  g.did = did;
  vm.runInContext(`var m={default:{query:function(k){return k==="Sidemenu.itemCount"?5:false},request:function(a,b){did.push(a+" "+b)}}},
    S={default:{launch:function(a,b,c){did.push(b+(c?" "+c.target:""))}}},k={default:{toggle:function(){did.push("hold light")}}},
    n={keydownRecords:new Map,clearShortLongPressTimer:function(){this._shortLongPressTimer=null},clearLongPressTimer:function(){this._longPressTimer=null},isValidKeyUp:function(){return true}};${MAIN};`, g);
  const side = vm.runInContext(`(function(){var A={default:[{origin:"app://store"},{manifestURL:"app://gone/m"},{manifestURL:"app://maps/m"}]},
    E={findItemByProps:function(l,p){return l.filter(function(a){return p.manifestURL?a.manifestURL===p.manifestURL:a.origin===p.origin})[0]}},
    n={defaultEntryIndex:2,state:{},setState:function(s){this.state=s}};var gen=${SIDE};return function(){gen();return n.state.items.map(function(i){return i.displayName}).join()}})()`, g);
  return { did, side, set: (n, v) => obs[n](v), hidden: () => apps.filter((a) => a.isInSidemenu).map((a) => a.displayName).join(),
    press(key) { did.length = 0; g.now += 1000; g.n.onKeyDown({ key }); g.n.onKeyUp({ key }); return did.join(); },
    again(key) { did.length = 0; g.now += 100; g.n.onKeyDown({ key }); g.n.onKeyUp({ key }); return did.join(); },
    empty() { apps.length = 0; },
    label() { g.labels = []; vm.runInContext(`(function(p){${LABEL[0]}}).call({element:{}},{default:{register:function(k){labels.push(k.right)}}})`, g); return g.labels; },
    published(read = true) { did.length = 0; intervals.forEach((f) => f()); timers.splice(0).forEach((f) => f()); return read && JSON.parse(did.find((d) => d["homekey.apps"])["homekey.apps"]); } };
}
const A = "homekey.action.";
test("arrows: stock until set", () => {
  const h = home();
  assert.deepEqual(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].map((k) => h.press(k)),
    ["launcher-panel instant-settings", "app://camera.gaiamobile.org/manifest.webapp", "openSheet sidemenu", "app://sms.gaiamobile.org/manifest.webapp"]);
  h.set(A + "right", "flashlight"); // there is none on this phone
  assert.match(h.press("ArrowRight"), /sms/);
});
test("arrows: every action, and only that one", () => {
  const h = home({ [A + "left"]: "none", [A + "down"]: "app:app://com/m+calllog" });
  assert.equal(h.press("ArrowLeft"), "");
  assert.equal(h.press("ArrowDown"), "launch com+calllog");
  for (const [a, want] of [["sidemenu", "openSheet sidemenu"], ["quicksettings", "launcher-panel instant-settings"], ["notices", "launcher-panel notice"],
    ["url:https://a.b/c", "view https://a.b/c"], ["app:https://x.com/", "view https://x.com/"], ["app:app://sms/m", "launch sms"]])
    for (const key of ["Left", "Up", "Right"]) { h.set(A + key.toLowerCase(), a); assert.equal(h.press("Arrow" + key), want, key + " " + a); }
});
test("arrows: a bounce runs once, an uninstalled app falls back to stock", () => {
  const h = home({ [A + "up"]: "notices", [A + "left"]: "app:app://gone/m", [A + "right"]: "app:app://gone/m" });
  assert.equal(h.press("ArrowUp"), "launcher-panel notice"); assert.equal(h.again("ArrowUp"), "");
  assert.equal(h.press("ArrowLeft"), "openSheet sidemenu"); assert.match(h.press("ArrowRight"), /manifestURL|sms/);
  assert.equal(h.press("SoftLeft"), "launcher-panel notice");
});
test("side menu: stock, your own, back to stock; own apps stay in All apps", () => {
  const h = home();
  assert.equal(h.side(), "Store,Maps"); assert.equal(h.hidden(), "Maps");
  h.did.length = 0; h.set("homekey.sidemenu", '["app://sms/m","app://com/m+calllog","app://gone/m","https://x.com/","app://sms/m"]');
  assert.deepEqual(h.did, ["redraw"]);
  assert.equal(h.side(), "Messages,Call Log,Pinned"); assert.equal(h.hidden(), "");
  for (const v of ["default", "[]", "{oops", null]) { h.set("homekey.sidemenu", '["app://sms/m"]'); h.set("homekey.sidemenu", v); assert.equal(h.side(), "Store,Maps"); }
});
test("after a start, the last known choices work before the settings arrive", () => {
  const store = {};
  home({ [A + "up"]: "notices", "homekey.sidemenu": '["app://sms/m"]' }, store);
  const h = home({}, store, true);
  assert.equal(h.press("ArrowUp"), "launcher-panel notice"); assert.equal(h.side(), "Messages");
  h.set(A + "up", "default"); h.set("homekey.sidemenu", "default"); // then the real ones win
  assert.equal(h.press("ArrowUp"), "launcher-panel instant-settings"); assert.equal(h.side(), "Store,Maps");
});
// The label calls, as the home screen makes them.
const LABEL = BUNDLE.match(/\(function\(e\)\{var t=function\(t\)\{p\.default\.register.*?\}\)\(this\.element\)/g);
test("right soft key: stock, your own, uninstalled", () => {
  const h = home(); const C = "app://contact.gaiamobile.org/manifest.webapp";
  assert.equal(h.press("SoftRight"), C);
  h.set(A + "softright", "app:app://sms/m"); assert.equal(h.press("SoftRight"), "launch sms"); assert.equal(h.again("SoftRight"), "");
  h.set(A + "softright", "none"); assert.equal(h.press("SoftRight"), "");
  h.set(A + "softright", "app:app://gone/m"); assert.equal(h.press("SoftRight"), C);
});
test("right soft key: the label follows the action, also right after a start", () => {
  assert.equal(LABEL.length, 2);
  const store = {}, h = home({}, store), labels = h.label();
  for (const [a, want] of [["app:app://sms/m", "Messages"], ["url:https://a.b", "Web"], ["sidemenu", "Side menu"], ["none", ""], ["default", "contacts"], ["app:app://com/m+calllog", "Call Log"]]) {
    h.set(A + "softright", a); assert.equal(labels.at(-1), want, a);
  }
  const n = labels.length; h.set(A + "softright", "app:app://com/m+calllog"); assert.equal(labels.length, n); // no needless redraw
  const early = home({}, store, true); early.empty(); const l = early.label(); assert.equal(l.join(), "Call Log");
  early.published(false); assert.equal(l.at(-1), "contacts"); // the app is gone
});
test("the list for the settings page: no hidden apps, stock menu named", () => {
  const h = home(); h.side();
  assert.deepEqual(h.published(), { apps: ["Call Log", "Maps", "Messages", "Pinned", "Store"].map((n) => ({ name: n, uid: { "Call Log": "app://com/m+calllog", Maps: "app://maps/m", Messages: "app://sms/m", Pinned: "https://x.com/", Store: "app://store/m" }[n] })), side: ["app://store/m", "app://maps/m"] });
});
test("no settings API: still loads, with the default", () => {
  const d = dialer({ broken: true });
  d.press("1", 1000); d.press("1", 1050); d.press("1", 1200);
  assert.equal(d.field.value, "11");
});
test("only the bundle differs from stock, it parses, and settings_listener.js loads first", () => {
  assert.deepEqual(names(ZIP), names(STOCK));
  const changed = names(ZIP).filter((n) => /\.(js|html|webapp|css)$/.test(n) && read(ZIP, n) !== read(STOCK, n));
  assert.deepEqual(changed, ["dist/app.bundle.js"]);
  new vm.Script(BUNDLE);
  const html = read(ZIP, "index.html");
  assert.ok(html.indexOf("shared/js/settings_listener.js") < html.indexOf("dist/app.bundle.js"));
});
