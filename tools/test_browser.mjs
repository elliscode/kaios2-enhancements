// The built package in headless Chrome, in 240x320 frames, with a fake phone:
// emoji panel, shortcuts, copy/paste, voice typing, soft gap, settings page.
//   node tools/test_browser.mjs [picture.png]     (CHROME=path to use another one)
// Chrome is newer than the phone's Gecko 48, so this proves logic and layout, not
// that every API exists on the phone.
import { execFile, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";

const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ZIP = new URL("../build/keyboard/application.zip", import.meta.url).pathname;
const files = {};
const get = (n) => files[n] || (files[n] = execFileSync("unzip", ["-p", ZIP, n], { maxBuffer: 1e8 })); // unzipping per request made it slow and flaky

// Runs in the frame before the keyboard's own scripts.
function shim() {
  const ctx = new EventTarget();
  Object.assign(ctx, { inputType: "text", inputMode: "", isFromApp: true, value: "", comp: "", selectionStart: 0, log: [] });
  Object.defineProperties(ctx, {
    text: { get() { return this.value.slice(0, this.selectionStart) + this.comp + this.value.slice(this.selectionStart); } },
    textBeforeCursor: { get() { return (this.value.slice(0, this.selectionStart) + this.comp).slice(-100); } },
    textAfterCursor: { get() { return this.value.slice(this.selectionStart); } },
  });
  const put = (t, from, len) => { ctx.value = ctx.value.slice(0, from) + t + ctx.value.slice(from + len); ctx.selectionStart = from + t.length; };
  ctx.setComposition = async (t) => { ctx.comp = t; };
  ctx.endComposition = async (t) => { ctx.comp = ""; put(t || "", ctx.selectionStart, 0); };
  ctx.replaceSurroundingText = async (t, o, l) => { if (ctx.noEditor) throw new Error("failed"); put(t || "", ctx.selectionStart + o, l); };
  ctx.deleteBackward = async () => { if (ctx.selectionStart) put("", ctx.selectionStart - 1, 1); };
  ctx.sendKey = async (a, b) => { put(String.fromCharCode(b || a), ctx.selectionStart, 0); };
  const im = Object.assign(new EventTarget(), { inputcontext: ctx, clearAll: () => { ctx.value = ""; ctx.selectionStart = 0; },
    mgmt: { supportsSwitching: () => false, hide() {} }, setActive() {} });
  const app = { launch() { window.launched = true; }, connect: () => Promise.reject() };
  const def = (k, v) => Object.defineProperty(navigator, k, { value: v, configurable: true, writable: true });
  def("mozInputMethod", im);
  def("mozL10n", { get: (k) => k, ready() {}, once() {}, setAttributes() {} });
  def("hasFeature", () => Promise.resolve(false));
  def("getDeviceStorage", () => ({ get: () => ({}) }));
  def("mozApps", { getSelf: () => ({ set onsuccess(f) { setTimeout(() => f({ target: { result: app } })); } }) });
  const settings = { "keypad.t9-enabled": true, "keypad.wordsuggestion": false, "keypad.active-layout": "english_us", "keypad.active-mode": {} };
  window.mozSet = {};
  def("mozSettings", { addObserver() {}, removeObserver() {}, createLock: () => ({ set(o) { Object.assign(window.mozSet, o); return {}; }, get: (k) => ({ set onsuccess(f) {
    setTimeout(() => f({ target: { result: { [k]: k in (JSON.parse(localStorage["test.settings"] || "{}")) ? JSON.parse(localStorage["test.settings"])[k] : k in settings ? settings[k] : k === "keypad.layouts.english_us" } } })); } }) }) });
  Object.assign(KeyboardEvent, { DOM_VK_RETURN: 13, DOM_VK_BACK_SPACE: 8, DOM_VK_LEFT: 37, DOM_VK_RIGHT: 39 });
  for (let i = 0; i < 10; i++) KeyboardEvent["DOM_VK_" + i] = 48 + i;
  Object.defineProperty(screen, "orientation", { value: { type: "portrait-primary" } });
  window.KeyEvent = KeyboardEvent; // Gecko only
  let digits = "";
  const words = { 4: ["i", "g"], 43: ["he"], 435: ["hel"], 4355: ["hell"], 43556: ["hello"] };
  window.IMEConnect = function () { return { name: "Kika", setLanguage: () => 0, importDictionary() {}, setLetterMultiTap() {},
    setLetter(p, c) { if (c === 13) digits = ""; else if (c === 8) digits = digits.slice(0, -1); else if (!p) digits += String.fromCharCode(c); },
    get candidateWord() { const w = words[digits] || []; return w.length ? ">" + w.join("|") + "|" : ""; } }; };
  // Phone colours come from the theme app.
  const st = document.createElement("style");
  st.textContent = ":root{--statusbar-height:2.6rem;--softkeybar-height:3rem;--color-gs00:#fff;--color-gs10:#e6e6e6;--color-gs20:#cbcbcb;--color-gs45:#808080;--color-gs70:#4c4c4c;--color-gs90:#323232;--color-gs100:#000;--color-purple:#873eff}body{height:100vh;background:#fff;font-family:Open Sans,sans-serif}";
  document.documentElement.appendChild(st);
  let clock = 1e6;
  window.T = { ctx, im, sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    send(type, key, at) { const e = new CustomEvent(type, { cancelable: true, detail: { key, timeStamp: at || (clock += 200) } }); ctx.dispatchEvent(e); return e.defaultPrevented; },
    tap(...ks) { let r; for (const k of ks) { r = T.send("keydown", k); T.send("keypress", k); T.send("keyup", k); } return r; },
    focus(o) { Object.assign(ctx, { inputType: "text", inputMode: "", value: "", comp: "", noEditor: false }, o); ctx.selectionStart = ctx.value.length;
      im.inputcontext = null; im.dispatchEvent(new Event("inputcontextchange")); im.inputcontext = ctx; im.dispatchEvent(new Event("inputcontextchange")); },
    async hold(k) { T.send("keydown", k); T.send("keypress", k); await T.sleep(1250); T.send("keyup", k); },
    $: (s) => document.querySelector(s), all: (s) => [...document.querySelectorAll(s)],
    shown: (s) => { const e = T.$(s); return !!e && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().height > 0; },
    fits() { return T.all((window.app.keypad.symbols.isActive() ? "#symbols-content,.symbol-frame," : "") + "#kb-bar,#kb-recent,#copy-paste").every((e) => { const r = e.getBoundingClientRect(); return !r.height || (r.left >= -1 && r.right <= 241 && r.top >= 25 && r.bottom <= 321); }); } };
}

const emoji = "T.tap('*'); T.tap('SoftLeft');";
// name: [page, storage, script, keep a picture]. A script throws or returns.
const TESTS = {
  "symbols still work": ["", {}, `T.tap('*'); eq(T.$('.symbol-area').dataset.symbol,'.'); eq(T.shown('#symbols-header'),true); T.tap('SoftRight','1'); eq(T.ctx.value,'+'); eq(app.keypad.symbols.isActive(),false)`],
  "emoji page": ["", {}, `${emoji} ok(T.shown('#kb-recent')); ok(!T.shown('#symbols-header')); T.tap('2'); eq(T.ctx.value,'😄'); ${emoji} eq(T.$('.kb-recent-item').textContent,'😄'); T.tap('ArrowUp'); ok(T.$('.kb-recent-item.current')); T.tap('Enter'); eq(T.ctx.value,'😄😄'); ${emoji} await until(()=>T.fits())`, 1],
  "emoji search": ["", {}, `${emoji} T.tap('SoftRight','SoftRight'); await until(()=>/\\//.test(T.$('#kb-bar').textContent)); T.tap('7','#','3'); await T.sleep(1100); T.tap('6','6','6'); await T.sleep(1100); T.tap('4'); await T.sleep(1100); eq(T.$('#kb-bar .q').textContent,'dog'); T.tap('Enter'); eq(T.ctx.value,'🐶'); eq(app.keypad.symbols.isActive(),false); ${emoji} T.tap('SoftRight','SoftRight'); T.tap('ArrowDown','ArrowDown','ArrowDown','ArrowDown'); ok(/2\\//.test(T.$('#kb-bar').textContent)); T.tap('ArrowUp'); ok(/1\\//.test(T.$('#kb-bar').textContent)); await until(()=>T.fits())`, 1],
  "shortcuts": ["", { "keyboard.shortcuts.v1": ["On my way", "", "https://example.com/a/long/address?with=a&query=string"] }, `${emoji} T.tap('SoftRight','SoftRight','SoftRight'); eq(T.$('#kb-bar').textContent,'On my way'); T.tap('2'); ok(app.keypad.symbols.isActive()); T.tap('3'); await T.sleep(20); eq(T.ctx.value,'https://example.com/a/long/address?with=a&query=string'); ${emoji} T.tap('SoftRight','SoftRight','SoftRight','ArrowRight','ArrowRight'); await until(()=>T.fits())`, 1],
  "no emoji in a phone field": ["", {}, `T.focus({inputType:'tel'}); ${emoji} ok(!T.shown('#kb-recent')); ok(T.shown('#symbols-header')); eq(T.$('.soft-key').textContent,'')`],
  "copy all, paste elsewhere": ["", {}, `T.focus({value:'Hello there'}); await T.hold('*'); ok(T.shown('#copy-paste')); ok(!app.keypad.symbols.isActive()); eq(T.$('.cp-item.current').textContent,'Copy all'); T.tap('Enter'); eq(T.$('#kb-toast').textContent,'Copied'); T.focus({value:'A: '}); await T.hold('*'); T.tap('ArrowDown','ArrowDown','ArrowDown','Enter'); await T.sleep(20); eq(T.ctx.value,'A: Hello there'); T.focus({inputType:'tel'}); await T.hold('*'); T.tap('Enter'); eq(T.$('#kb-toast').textContent,"Can't paste that here"); T.focus({value:'Hi'}); await T.hold('*'); await T.sleep(1600); ok(T.fits())`, 1],
  "select and cut": ["", {}, `T.focus({value:'one two three'}); await T.hold('*'); T.tap('ArrowDown','Enter'); T.tap('ArrowRight','ArrowRight','ArrowRight','ArrowRight','Enter','ArrowRight','ArrowRight','ArrowRight','ArrowRight'); await T.sleep(50); shot(); T.tap('SoftLeft'); await T.sleep(400); eq(T.ctx.value,'one three'); T.focus({value:'x'}); await T.hold('*'); T.tap('ArrowDown','ArrowDown','ArrowDown','Enter'); await T.sleep(20); eq(T.ctx.value,'xtwo ');T.focus({value:'all of it'}); await T.hold('*'); T.tap('ArrowDown','ArrowDown','Enter'); await T.sleep(700); eq(T.ctx.value,'')`],
  "select text picture": ["", {}, `T.focus({value:'Meet me at the corner of 5th and Main at noon'}); await T.hold('*'); T.tap('ArrowDown','Enter','ArrowDown','Enter','ArrowRight','ArrowRight','ArrowRight','ArrowRight','ArrowRight'); ok(T.all('.cp-mark').length>0); eq(T.$('.cp-keys').lastChild.textContent,'Copy')`, 1],
  "a word being typed is finished before copying": ["", {}, `T.tap('4','3','5','5','6'); eq(T.ctx.comp,'Hello'); await T.hold('*'); eq(T.ctx.value,'Hello'); T.tap('Enter'); T.focus({noEditor:true}); await T.hold('*'); T.tap('Enter'); await T.sleep(20); eq(T.ctx.value,'Hello')`],
  "copy menu: password field, short press, blur": ["", {}, `T.focus({inputType:'password',value:'secret'}); await T.hold('*'); ok(!T.shown('#copy-paste')); T.focus({value:'a'}); T.tap('*'); ok(app.keypad.symbols.isActive()); T.tap('Backspace'); eq(T.ctx.value,'a'); await T.hold('*'); ok(T.shown('#copy-paste')); T.focus({value:'b'}); ok(!T.shown('#copy-paste')); T.tap('4'); eq(T.ctx.comp,'i')`],
  "menu opens the settings": ["", {}, `await T.hold('*'); eq(T.$('.cp-item.current').textContent,'Keyboard settings'); T.tap('Enter'); await T.sleep(20); ok(window.launched)`],
  "soft gap: short contact dropped, long one typed late": ["", { "keyboard.debounce.v1": { GAP_SOFT: 60, HOLD_SHORT: 30, COOLDOWN_123: 0 } }, `T.focus({inputType:'number'}); T.send('keydown','5',1000); T.send('keyup','5',1050); T.send('keydown','5',1100); T.send('keyup','5',1110); eq(T.ctx.value,'5'); T.send('keydown','5',1100); await T.sleep(60); eq(T.ctx.value,'55'); T.send('keyup','5',1200); eq(T.ctx.value,'55')`],
  "voice: not logged in": ["", {}, `eq(T.tap('Call'),true); ok(/log in first/.test(T.$('#voice-text').textContent)); shot(); T.tap('Enter'); ok(!T.shown('#voice-overlay')); T.focus({inputMode:'no-voice'}); eq(T.tap('Call'),false)`],
  "voice: record, send, type": ["", { "keyboard.voice.v1": { token: "tok", expiresAt: 4e9, apiBase: "@origin" } }, `
    let proc; const track={stop(){track.stopped=true}}; Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>({getTracks:()=>[track]})}});
    window.AudioContext=function(){return {sampleRate:48000,state:'running',destination:{},createMediaStreamSource:()=>({connect(){},disconnect(){}}),createScriptProcessor:()=>proc={connect(){},disconnect(){}},close(){}}};
    T.focus({value:'Hi'}); T.tap('Call'); await until(()=>proc&&proc.onaudioprocess); const b=new Float32Array(4096).fill(.3); for(let i=0;i<20;i++) proc.onaudioprocess({inputBuffer:{getChannelData:()=>b}});
    ok(T.shown('#voice-mic')); T.tap('Call'); ok(track.stopped); await until(()=>T.ctx.value!=='Hi'); eq(T.ctx.value,'Hi audio/wav RIFF ok'); ok(!T.shown('#voice-overlay'))`],
  "voice: listening picture": ["", { "keyboard.voice.v1": { token: "tok", expiresAt: 4e9 } }, `
    Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>({getTracks:()=>[]})}}); window.AudioContext=function(){return {sampleRate:48000,state:'running',destination:{},createMediaStreamSource:()=>({connect(){},disconnect(){}}),createScriptProcessor:()=>({connect(){},disconnect(){}}),close(){}}};
    T.tap('Call'); await until(()=>/Speak now/.test(T.$('#voice-text').textContent))`, 1],
  "settings: typing": ["settings", {}, `eq(q('#tab-name'),'Typing'); K('ArrowDown','Enter'); ok(!T.$('#enabled').checked); K('ArrowDown'); eq(document.activeElement.id,'COOLDOWN_T9'); document.activeElement.value='90'; K('SoftLeft'); eq(q('#status'),'Saved.'); let v=JSON.parse(localStorage['keyboard.debounce.v1']); eq(v.enabled,false); eq(v.COOLDOWN_T9,90); eq(v.SELECT_COOLDOWN,500); T.$('#COOLDOWN_T9').value='5000'; K('SoftLeft'); ok(/^Not saved/.test(q('#status'))); T.$('#COOLDOWN_T9').value='125'; K('SoftLeft'); eq(q('#status'),'Saved.'); ok(T.$('#page').scrollWidth<=240)`, 1],
  "settings: the dialer gets the 123 cooldown": ["settings", { "keyboard.debounce.v1": { COOLDOWN_123: 90 } }, `const d=()=>mozSet['dialer.debounce.cooldown']; eq(d(),90); T.$('#COOLDOWN_123').value='200'; K('SoftLeft'); eq(d(),200); T.$('#COOLDOWN_123').value='5000'; K('SoftLeft'); eq(d(),200); T.$('#COOLDOWN_123').value='200'; T.$('#enabled').checked=false; K('SoftLeft'); eq(d(),0)`],
  "settings: home keys": ["settings", { "test.settings": { "homekey.apps": '{"apps":[{"name":"Calculator","uid":"app://calc/m"},{"name":"Maps","uid":"https://maps/m"},{"name":"Messages","uid":"app://sms/m"},{"name":"Store","uid":"app://store/m"}],"side":["app://store/m","https://maps/m"]}', "homekey.action.right": "app:app://calc/m", "homekey.action.up": "app:app://gone/m" } }, `
    K('ArrowLeft'); eq(q('#tab-name'),'Home'); await until(()=>T.shown('#hk-all')); T.$('#tabs').focus(); const row=(i)=>T.all('#hk-all .choice')[i].lastChild.textContent, press=(t)=>{ const b=T.all('#picker button'), n=b.findIndex((x)=>x.textContent===t), at=b.indexOf(document.activeElement); for(let i=0;i<Math.abs(n-at);i++) K(n>at?'ArrowDown':'ArrowUp'); eq(document.activeElement.textContent,t); K('Enter'); };
    eq([0,1,2,3,4,5,6,7].map(row).join(),'Not installed,Stock: Camera,Stock: Side menu,Calculator,Stock: Contacts,Store,Maps,Empty');
    K('ArrowDown','ArrowDown','Enter'); ok(T.shown('#picker')&&!T.shown('#page')); eq(document.activeElement.textContent,'Stock: Camera'); K('Backspace'); eq(row(1),'Stock: Camera'); K('Enter'); press('Messages'); eq(row(1),'Messages'); eq(document.activeElement,T.all('#hk-all .choice')[1]);
    K('ArrowUp','Enter'); press('Web page…'); K('SoftLeft'); ok(/^Not saved: Up: enter/.test(q('#status'))); const u=T.$('#hk-url-up'); u.value='https://example.com/a'; u.dispatchEvent(new Event('input',{bubbles:true}));
    K('SoftLeft'); eq(q('#status'),'Saved.'); eq(mozSet['homekey.action.up'],'url:https://example.com/a'); eq(mozSet['homekey.action.down'],'app:app://sms/m'); eq(mozSet['homekey.action.left'],'default'); eq(mozSet['homekey.sidemenu'],'default');
    const side=(i,t)=>{ T.all('#hk-side .choice')[i].focus(); K('Enter'); press(t); }; side(2,'Maps'); K('SoftLeft'); ok(/twice/.test(q('#status'))); side(2,'Messages'); side(0,'Empty'); K('SoftLeft'); eq(mozSet['homekey.sidemenu'],'["https://maps/m","app://sms/m"]'); eq(row(5),'Maps'); T.all('#hk-keys .choice')[4].focus(); K('Enter'); ok(!T.all('#picker button').some((b)=>b.textContent==='Notices')); press('Messages'); K('SoftLeft'); eq(mozSet['homekey.action.softright'],'app:app://sms/m');
    side(0,'Empty'); side(1,'Empty'); K('SoftLeft'); ok(/at least one/.test(q('#status'))); T.$('#hk-stock').click(); K('SoftLeft'); eq(mozSet['homekey.sidemenu'],'default'); eq(mozSet['homekey.action.up'],'default'); T.$('#hk-keys .choice').focus(); K('Enter'); ok(T.$('#picker').scrollWidth<=240); K('SoftLeft')`, 1],
  "settings: home, stock home screen": ["settings", {}, `K('ArrowLeft'); eq(q('#tab-name'),'Home'); await T.sleep(50); ok(T.shown('#hk-missing')); ok(!T.shown('#hk-all')); K('SoftLeft'); ok(/^Not saved/.test(q('#status')))`],
  "settings: rules": ["settings", {}, `K('SoftRight'); eq(q('#tab-name'),'Rules'); ok(/^90 rules/.test(q('#pr-count'))); T.$('#pr-edit').click(); T.$('#pr-json').value='{"46":{"first":"go"}}'; K('SoftLeft'); eq(q('#status'),'Saved.'); eq(localStorage['keyboard.predict.v1'],'{"enabled":true,"rules":{"46":{"first":"go"}}}'); T.$('#pr-json').value='{'; K('SoftLeft'); ok(/^Not saved: Not valid/.test(q('#status'))); T.$('#pr-json').value='{}'; T.$('#pr-url').value=location.origin+'/rules.json'; T.$('#pr-load').click(); await until(()=>/^Loaded 1 rules/.test(q('#status'))); K('SoftLeft'); ok(/"43"/.test(localStorage['keyboard.predict.v1']))`, 1],
  "settings: shortcuts, leaving": ["settings", {}, `K('SoftRight','SoftRight'); eq(q('#tab-name'),'Shortcuts'); let closed=0; window.close=()=>closed++; T.$('#sc-0').value='One'; T.$('#sc-2').value='Three'; T.$('#sc-0').dispatchEvent(new Event('input',{bubbles:true})); T.$('#tabs').focus(); K('Backspace'); eq(closed,0); ok(/Not saved: Shortcuts/.test(q('#status'))); K('SoftLeft'); eq(localStorage['keyboard.shortcuts.v1'],'["One","","Three"]'); K('Backspace'); eq(closed,1); T.$('#sc-0').setSelectionRange(0,0); K('ArrowDown'); eq(document.activeElement.id,'sc-0'); eq(T.$('#sc-0').selectionStart,3); eq(T.$('#sc-0').value,'One')`, 1],
  "settings: voice": ["settings", {}, `localStorage['keyboard.voice.server.v1']=location.origin; K('SoftRight','SoftRight','SoftRight'); eq(q('#vt-state'),'Not logged in.'); T.$('#vt-phone').value='15551234567'; T.$('#vt-send').click(); await until(()=>/^Code sent/.test(q('#status'))); ok(T.$('label.focus #vt-code')); T.$('#vt-code').value='123456'; T.$('#vt-login').click(); await until(()=>/^Logged in/.test(q('#status'))); ok(/^Logged in until 2096/.test(q('#vt-state'))); eq(JSON.parse(localStorage['keyboard.voice.v1']).apiBase,location.origin)`, 1],
};
const names = Object.keys(TESTS);

const runner = (i, origin) => {
  const [page, store, script] = TESTS[names[i]];
  const s = JSON.stringify(store).replace("@origin", origin);
  return `<script>(${shim})();
  localStorage.clear(); for (const [k,v] of Object.entries(${s})) localStorage.setItem(k, JSON.stringify(v));
  addEventListener('error',(e)=>parent.done(${i},'page error: '+e.message));
  addEventListener('load', async()=>{ try {
    const eq=(a,b)=>{ if(a!==b) throw new Error('got '+JSON.stringify(a)+', want '+JSON.stringify(b)); }, ok=(a)=>{ if(!a) throw new Error('not true'); }, shot=()=>{};
    const until=async(f)=>{ for(let n=0;n<400;n++){ if(f()) return; await T.sleep(10);} throw new Error('timeout: '+f); };
    const q=(s)=>T.$(s).textContent, K=(...ks)=>ks.forEach((key)=>(document.activeElement||document.body).dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true})));
    ${page ? "" : "await until(()=>window.app&&app.keypad&&app.keypad.inputMode==='T9'); await until(()=>{ try { return navigator.mozL10n.get('spell'); } catch(e) {} }); T.focus({});"}
    ${script};
    parent.done(${i},'ok');
  } catch(e){ parent.done(${i}, String(e&&e.message||e)+' '+String(e&&e.stack).split('\\n')[1]); } });
  </script>`;
};

const out = {};
let finished;
const all = new Promise((r) => { finished = r; setTimeout(r, 25000).unref(); });

// One origin per test, so their storage and clocks don't mix.
const server = createServer((req, res) => {
  const u = new URL(req.url, "http://x"), i = parseInt(req.headers.host, 10);
  const send = (type, body) => { res.writeHead(200, { "content-type": type }); res.end(body); };
  if (req.method === "POST") {
    let b = "";
    req.on("data", (c) => (b += c)).on("end", () => {
      const m = JSON.parse(b);
      if (u.pathname === "/done") {
        if (!(m.i in out) || out[m.i] === "ok") out[m.i] = m.r;
        if (Object.keys(out).length === names.length) finished();
        send("text/plain", "");
        return;
      }
      const text = m.audio && `${m.mimeType} ${Buffer.from(m.audio, "base64").toString("latin1", 0, 4)} ok`;
      send("application/json", JSON.stringify(m.audio ? { text } : m.otp ? { token: "t", expiresAt: 4e9 } : {}));
    });
    return;
  }
  if (u.pathname === "/all") {
    const shown = names.map((n, k) => k).sort((a, b) => (TESTS[names[b]][3] || 0) - (TESTS[names[a]][3] || 0));
    send("text/html;charset=utf-8", `<body style="margin:0;font:10px sans-serif;width:1230px"><img src="/wait" width=1 height=1 style="position:absolute">` +
      shown.map((k) => `<div style="float:left;margin:2px;width:240px">${names[k]}<iframe src="http://${k}.localhost:${server.address().port}/${TESTS[names[k]][0] || "index"}.html#en" width=240 height=320 style="border:0;outline:1px solid #888;display:block"></iframe></div>`).join(""));
    return;
  }
  if (u.pathname === "/wait") { all.then(() => setTimeout(() => send("image/gif", ""), 300)); return; } // holds the page open
  if (u.pathname === "/favicon.ico") { send("image/gif", ""); return; }
  const name = u.pathname.slice(1);
  if (name === "rules.json") { send("application/json", '{"rules":{"43":{"first":"he"}}}'); return; }
  try {
    let body = get(name);
    if (/^(index|settings)\.html$/.test(name)) {
      const sh = runner(i, `http://${req.headers.host}`).replace(/parent\.done\(/g, "((i,r)=>fetch('/done',{method:'POST',body:JSON.stringify({i,r})}))(");
      body = body.toString().replace("<head>", () => "<head><meta charset=utf-8>" + sh);
      send("text/html;charset=utf-8", body);
    } else send({ js: "text/javascript", css: "text/css" }[name.split(".").pop()] || "application/octet-stream", body);
  } catch { res.writeHead(404); res.end(); }
});

server.listen(0, "127.0.0.1", () => {
  const dir = mkdtempSync(join(tmpdir(), "kbtest-")), pic = process.argv[2];
  const url = `http://127.0.0.1:${server.address().port}/all`;
  execFile(CHROME, ["--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${dir}`, "--window-size=1240,1700",
    "--hide-scrollbars", `--screenshot=${pic || join(dir, "x.png")}`, url], { timeout: 40000 }, () => {
    let bad = 0;
    names.forEach((n, i) => { const r = out[i] || "no result"; if (r !== "ok") bad++; console.log((r === "ok" ? "ok   " : "FAIL ") + n + (r === "ok" ? "" : ": " + r)); });
    server.close(); server.closeAllConnections();
    rmSync(dir, { recursive: true, force: true });
    process.exitCode = bad ? 1 : 0;
  });
});
