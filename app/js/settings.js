/* settings.js: the keyboard's own settings page (settings.html). Opened with
 * hold * in a text field, then Keyboard settings.
 *
 * Same origin as the keyboard, so both use the same localStorage. Keys: Up/Down
 * move, Left/Right on the title change the tab, left soft key saves the tab,
 * right soft key is the next tab, Back leaves.
 */
(function () {
  "use strict";
  var Cfg = window.KbConfig, VT = window.VoiceTyping, Short = window.EmojiCore.Shortcuts;
  var RULES_URL = "https://raw.githubusercontent.com/elliscode/kaios3-enhancements/main/profiles/predict.json";
  var URL_KEY = "keyboard.predict.url.v1", PHONE_KEY = "keyboard.voice.phone.v1";
  function $(id) { return document.getElementById(id); }
  function say(text, bad) { $("status").textContent = text || ""; $("status").className = bad ? "error" : ""; }
  function remember(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  // ------------------------------------------------------------ typing
  var FIELDS = Object.keys(Cfg.DEBOUNCE_DEFAULTS).filter(function (f) { return $(f); });
  function showTyping(v) {
    FIELDS.forEach(function (f) { if ($(f).type === "checkbox") $(f).checked = v[f]; else $(f).value = v[f]; });
  }
  function cooldowns(ms) {
    var v = JSON.parse(JSON.stringify(Cfg.DEBOUNCE_DEFAULTS));
    Object.keys(v).forEach(function (f) { if (ms && /^COOLDOWN/.test(f)) v[f] = ms; });
    showTyping(v);
    changed();
    say("Press Save to use these.");
  }
  function saveTyping() {
    var v = JSON.parse(JSON.stringify(Cfg.debounce)), bad = null;
    FIELDS.forEach(function (f) {
      var el = $(f), t = el.value.trim();
      if (el.type === "checkbox") v[f] = el.checked;
      else if (/^\d+$/.test(t)) v[f] = parseInt(t, 10);
      else bad = bad || el.parentNode.textContent.trim() + ": enter a whole number";
    });
    bad = bad || Cfg.saveDebounce(v);
    if (!bad) syncDialer();
    return bad;
  }
  // The dialer (our home screen build, launcher/dial_debounce.js) can't read our
  // localStorage, so it gets the 123 cooldown as a system setting.
  function syncDialer() {
    try {
      navigator.mozSettings.createLock().set({
        "dialer.debounce.cooldown": Cfg.debounce.enabled ? Cfg.debounce.COOLDOWN_123 : 0 });
    } catch (e) { console.warn("[settings] dialer cooldown not written: " + e); }
  }

  // ------------------------------------------------------------ rules
  var rules = Cfg.predict.rules;
  function showRules() {
    $("pr-count").textContent = Object.keys(rules).length + " rules.";
    if (!$("pr-json").hidden) $("pr-json").value = JSON.stringify(rules, null, 1);
  }
  // A plain rules object, or { enabled, rules }.
  function readRules(text) {
    var o;
    try { o = JSON.parse(text); } catch (e) { return "Not valid JSON: " + e.message; }
    if (!o || typeof o !== "object" || !o.rules) o = { rules: o };
    var err = PredictCore.validate(o);
    if (err) return err;
    rules = o.rules;
    if (typeof o.enabled === "boolean") $("pr-enabled").checked = o.enabled;
    return null;
  }
  function saveRules() {
    var err = $("pr-json").hidden ? null : readRules($("pr-json").value);
    if (err) return err;
    err = Cfg.savePredict({ enabled: $("pr-enabled").checked, rules: rules });
    if (!err) showRules();
    return err;
  }
  function loadRules(tries) {
    var url = $("pr-url").value.trim(), x = new XMLHttpRequest();
    if (!/^https?:\/\//.test(url)) { say("Enter a full address.", true); return; }
    remember(URL_KEY, url);
    say("Loading…");
    x.open("GET", url + (url.indexOf("?") < 0 ? "?" : "&") + "_=" + Date.now());
    x.timeout = 20000;
    x.onload = function () {
      var err = x.status === 200 ? readRules(x.responseText) : "HTTP " + x.status;
      if (err) { say("Not loaded: " + err, true); return; }
      showRules();
      changed();
      say("Loaded " + Object.keys(rules).length + " rules. Press Save to use them.");
    };
    x.onerror = x.ontimeout = function () {
      if (tries > 1) setTimeout(function () { loadRules(tries - 1); }, 1500);
      else say("Couldn't load it: no connection, or the server doesn't allow it (CORS).", true);
    };
    x.send();
  }

  // ------------------------------------------------------------ shortcuts
  function showShortcuts() {
    var list = Short.load(localStorage);
    for (var i = 0; i < Short.MAX; i++) {
      var label = document.createElement("label"), input = document.createElement("input");
      label.className = "stack";
      label.textContent = "Key " + "123456789*0#"[i];
      input.id = "sc-" + i;
      input.value = list[i] || "";
      label.appendChild(input);
      $("sc-list").appendChild(label);
    }
  }
  function saveShortcuts() {
    var list = [], i;
    for (i = 0; i < Short.MAX; i++) list.push($("sc-" + i).value);
    while (list.length && !list[list.length - 1].trim()) list.pop(); // gaps stay: the key is the place
    try { Short.save(localStorage, list); } catch (e) { return String(e.message || e); }
    return null;
  }

  // ------------------------------------------------------------ voice
  function day(secs) {
    var d = new Date(secs * 1000), two = function (n) { return ("0" + n).slice(-2); };
    return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate());
  }
  function showVoice() {
    var s = VT.readSession(), server = VT.configuredServer();
    $("vt-state").textContent = !s ? "Not logged in." :
      (s.expiresAt * 1000 > Date.now() ? "Logged in until " : "Login expired on ") + day(s.expiresAt) + ".";
    $("vt-server").value = server === VT.API_BASE ? "" : server;
  }
  function saveVoice() {
    var now = VT.setServer($("vt-server").value), s = VT.readSession();
    if (!now) return "Enter a full address, like https://voice.example.com";
    if (s && (s.apiBase || VT.API_BASE) !== now) VT.writeSession(null);
    showVoice();
    return null;
  }
  function ask(path, body, ok) {
    say("Asking the server…");
    VT.postRetry(path, body, { timeoutMs: 20000 }).then(function (r) {
      if (r.status === 200) { ok(r.json); return; }
      if (r.status === 401 && path === "/voice/check") { VT.writeSession(null); showVoice(); }
      say((r.json.message || "The server refused") + " (HTTP " + r.status + ")", true);
    }).catch(function () {
      say("Couldn't reach " + VT.apiBase() + ", or it doesn't allow this phone (" + location.origin + ").", true);
    });
  }
  function phone() {
    var p = $("vt-phone").value.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
    if (!/^\d{10}$/.test(p)) { say("Enter a 10 digit phone number.", true); return null; }
    remember(PHONE_KEY, p);
    return p;
  }
  function sendCode() {
    var p = phone();
    if (p) ask("/voice/otp", { phone: p }, function () { say("Code sent. Enter it below."); focus($("vt-code")); });
  }
  function login() {
    var p = phone(), code = $("vt-code").value.replace(/\D/g, "");
    if (!p) return;
    if (!/^\d{6}$/.test(code)) { say("Enter the 6 digit code.", true); return; }
    ask("/voice/login", { phone: p, otp: code }, function (j) {
      VT.writeSession({ token: j.token, expiresAt: j.expiresAt, apiBase: VT.configuredServer() });
      $("vt-code").value = "";
      showVoice();
      say("Logged in. Press Call in a text field to try it.");
    });
  }
  function check() {
    var s = VT.readSession();
    if (!s) { say("Not logged in.", true); return; }
    ask("/voice/check", { token: s.token }, function (j) {
      VT.writeSession({ token: s.token, expiresAt: j.expiresAt || s.expiresAt, apiBase: s.apiBase });
      showVoice();
      say("The server accepts this login.");
    });
  }
  function logout() {
    var s = VT.readSession();
    if (s) VT.post("/voice/logout", { token: s.token }).catch(function () {}); // it expires by itself anyway
    VT.writeSession(null);
    showVoice();
    say("Logged out.");
  }

  // ------------------------------------------------------------ home screen
  // Read by launcher/home_keys.js, which also publishes homekey.apps.
  var HKEYS = ["up", "down", "left", "right", "softright"], KEY = "homekey.action.", SLOTS = 5;
  var STOCK = { up: "Quick settings", down: "Camera", left: "Side menu", right: "Messages", softright: "Contacts" };
  var HNAMES = { up: "Up", down: "Down", left: "Left", right: "Right", softright: "Right soft key" };
  var home = { apps: [], side: [] }, arrow = {}, slots = [];
  function appName(uid) {
    var a = home.apps.filter(function (x) { return x.uid === uid; })[0];
    return a ? a.name : "Not installed";
  }
  function arrowChoices(n) {
    // No Notices on the soft key: there it means Clear all, so a bounce would clear them.
    return [["default", "Stock: " + STOCK[n]], ["none", "Nothing"], ["sidemenu", "Side menu"], ["quicksettings", "Quick settings"]]
      .concat(n === "softright" ? [] : [["notices", "Notices"]], [["url:", "Web page…"]])
      .concat(home.apps.map(function (a) { return ["app:" + a.uid, a.name]; }));
  }
  function choice(label, value, open) {
    var b = document.createElement("button"), s = document.createElement("span"), v = document.createElement("b");
    b.className = "choice";
    s.textContent = label;
    v.textContent = value;
    b.appendChild(s);
    b.appendChild(v);
    b.addEventListener("click", open);
    return b;
  }
  // Redraws the rows; the row with the focus keeps it.
  function showHome() {
    var rows = [].slice.call(document.querySelectorAll("#hk-all .choice")), at = rows.indexOf(document.activeElement);
    $("hk-keys").textContent = $("hk-side").textContent = "";
    HKEYS.forEach(function (n) {
      var v = arrow[n], url = v.slice(0, 4) === "url:", list = arrowChoices(n);
      var hit = list.filter(function (c) { return c[0] === (url ? "url:" : v); })[0];
      $("hk-keys").appendChild(choice(HNAMES[n], hit ? hit[1] : "Not installed", function () {
        pick(list, url ? "url:" : v, function (got) { arrow[n] = got === "url:" && url ? v : got; });
      }));
      if (!url) return;
      var label = document.createElement("label"), input = document.createElement("input");
      label.className = "stack";
      label.textContent = "Address";
      input.type = "url";
      input.id = "hk-url-" + n;
      input.value = v.slice(4) || "https://";
      input.addEventListener("input", function () { arrow[n] = "url:" + input.value.trim(); });
      label.appendChild(input);
      $("hk-keys").appendChild(label);
    });
    slots.forEach(function (uid, i) {
      var list = [["", "Empty"]].concat(home.apps.map(function (a) { return [a.uid, a.name]; }));
      $("hk-side").appendChild(choice("App " + (i + 1), uid ? appName(uid) : "Empty", function () {
        pick(list, uid, function (got) { slots[i] = got; });
      }));
    });
    rows = document.querySelectorAll("#hk-all .choice");
    if (at >= 0 && rows[at]) focus(rows[at]);
  }
  function setSlots(list) { slots = []; for (var i = 0; i < SLOTS; i++) slots.push(list[i] || ""); }
  function loadHome() {
    if (!navigator.mozSettings) return;
    var names = ["homekey.apps", "homekey.sidemenu"].concat(HKEYS.map(function (n) { return KEY + n; })), v = {}, left = names.length;
    var lock = navigator.mozSettings.createLock();
    names.forEach(function (n) {
      var r = lock.get(n);
      r.onsuccess = r.onerror = function (e) {
        v[n] = e.target.result && e.target.result[n];
        if (--left) return;
        var side = null;
        try { home = JSON.parse(v["homekey.apps"]); } catch (x) {}
        try { side = JSON.parse(v["homekey.sidemenu"]); } catch (x) {}
        if (!home || !home.apps || !home.apps.length) return;
        HKEYS.forEach(function (a) { arrow[a] = typeof v[KEY + a] === "string" ? v[KEY + a] : "default"; });
        setSlots(Array.isArray(side) ? side : home.side);
        $("hk-missing").hidden = true;
        $("hk-all").hidden = false;
        showHome();
      };
    });
  }
  function saveHome() {
    if ($("hk-all").hidden) return "no patched home screen";
    var set = {}, side = slots.filter(Boolean), bad = null;
    HKEYS.forEach(function (n) {
      if (/^url:/.test(arrow[n]) && !/^url:https?:\/\/[^\s\/]\S*$/.test(arrow[n])) bad = bad || HNAMES[n] + ": enter a full address, like https://example.com";
      set[KEY + n] = arrow[n];
    });
    if (bad) return bad;
    if (!side.length) return "pick at least one app for the side menu";
    if (side.some(function (u, i) { return side.indexOf(u) !== i; })) return "the same app is in the side menu twice";
    set["homekey.sidemenu"] = JSON.stringify(side) === JSON.stringify(home.side) ? "default" : JSON.stringify(side);
    try {
      navigator.mozSettings.createLock().set(set).onerror = function () { dirty.Home = true; say("Not saved: the phone refused it.", true); };
    } catch (e) { return String(e && e.message || e); }
    setSlots(side);
    showHome();
    return null;
  }

  // A full-page list to choose from. Back or the left soft key cancels.
  var picking = null;
  function pick(list, now, done) {
    picking = { back: [].indexOf.call(document.querySelectorAll("#hk-all .choice"), document.activeElement) };
    $("picker").textContent = "";
    var first = null;
    list.forEach(function (c) {
      var b = document.createElement("button");
      b.textContent = c[1];
      b.addEventListener("click", function () { done(c[0]); changed(); closePicker(); });
      $("picker").appendChild(b);
      if (c[0] === now) first = b;
    });
    say("");
    $("page").hidden = true;
    $("picker").hidden = false;
    $("key-left").textContent = "Cancel";
    $("key-right").textContent = "";
    focus(first || $("picker").firstChild);
  }
  function closePicker() {
    var row = picking.back;
    picking = null;
    $("picker").hidden = true;
    $("page").hidden = false;
    $("key-left").textContent = "Save";
    $("key-right").textContent = "Next tab";
    showHome();
    focus(document.querySelectorAll("#hk-all .choice")[Math.max(row, 0)]);
  }

  // ------------------------------------------------------------ page
  var sections = [].slice.call(document.querySelectorAll("section")), tab = 0, dirty = {}, leaving = false;
  var SAVE = { Typing: saveTyping, Rules: saveRules, Home: saveHome, Shortcuts: saveShortcuts, Voice: saveVoice };
  function name() { return sections[tab].dataset.tab; }
  function changed() { dirty[name()] = true; leaving = false; }
  function stops() {
    if (picking) return [].slice.call($("picker").children);
    return [$("tabs")].concat([].filter.call(sections[tab].querySelectorAll("input,button,textarea"),
      function (e) { return !e.hidden && e.offsetParent; }));
  }
  function focus(el) {
    var old = document.querySelector("label.focus");
    if (old) old.classList.remove("focus");
    el.focus();
    if (el.tagName === "INPUT" && isText(el) && el.value) { // cursor to the end, so Backspace has something to delete
      var v = el.value;
      el.value = ""; // number fields have no setSelectionRange
      el.value = v;
    }
    var row = el.parentNode.tagName === "LABEL" ? el.parentNode : el;
    if (row !== el) row.classList.add("focus");
    var page = $(picking ? "picker" : "page"), p = page.getBoundingClientRect(), r = row.getBoundingClientRect();
    if (el === $("tabs")) page.scrollTop = 0;
    else if (r.bottom > p.bottom - 10) page.scrollTop += r.bottom - p.bottom + 10;
    else if (r.top < p.top + 40) page.scrollTop -= p.top + 40 - r.top; // and the hint above it
    $("key-ok").textContent = el.type === "checkbox" ? (el.checked ? "Off" : "On") : el.tagName === "BUTTON" ? "Select" : "";
  }
  function showTab(i) {
    tab = (i + sections.length) % sections.length;
    sections.forEach(function (s, n) { s.classList.toggle("current", n === tab); });
    $("tab-name").textContent = name();
    say("");
    focus($("tabs"));
  }
  function save() {
    var err = SAVE[name()]();
    if (!err) dirty[name()] = false;
    say(err ? "Not saved: " + err : "Saved.", !!err);
  }
  function isText(el) { return el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && el.type !== "checkbox"); }

  window.addEventListener("keydown", function (e) {
    var el = document.activeElement, all = stops(), i = all.indexOf(el), key = e.key;
    var inArea = el.tagName === "TEXTAREA";
    if (picking && /^(Backspace|SoftLeft|SoftRight)$/.test(key)) {
      if (key !== "SoftRight" && !e.repeat) closePicker();
      e.preventDefault();
      return;
    }
    if (key === "ArrowDown" || key === "ArrowUp") {
      var d = key === "ArrowDown" ? 1 : -1;
      if (inArea && (d > 0 ? el.selectionEnd < el.value.length : el.selectionStart > 0)) return;
      focus(all[i < 0 ? 0 : (i + d + all.length) % all.length]);
    } else if (key === "ArrowLeft" || key === "ArrowRight") {
      if (isText(el)) return;
      if (el === $("tabs")) showTab(tab + (key === "ArrowRight" ? 1 : -1));
    } else if (key === "Enter") {
      if (isText(el)) return;
      if (!e.repeat && el !== $("tabs")) { el.click(); if (el.type === "checkbox") { changed(); focus(el); } }
    } else if (key === "SoftLeft") save();
    else if (key === "SoftRight") showTab(tab + 1);
    else if (key === "Backspace") {
      // With text in the field the keyboard deletes and this never comes.
      if (isText(el)) { if (el.value) return; focus($("tabs")); }
      else if (!e.repeat) {
        var unsaved = Object.keys(dirty).filter(function (k) { return dirty[k]; });
        if (unsaved.length && !leaving) { leaving = true; say("Not saved: " + unsaved.join(", ") + ". Back again to leave anyway.", true); }
        else window.close();
      }
    } else return;
    e.preventDefault();
  });
  document.addEventListener("input", changed);

  var CLICK = { "ty-defaults": function () { cooldowns(0); }, "ty-100": function () { cooldowns(100); },
    "ty-1000": function () { cooldowns(1000); }, "hk-stock": function () {
      HKEYS.forEach(function (n) { arrow[n] = "default"; });
      setSlots(home.side);
      showHome();
      changed();
      say("Press Save to use the stock actions.");
    }, "pr-load": function () { loadRules(3); },
    "pr-defaults": function () { rules = PredictCore.DEFAULTS.rules; showRules(); changed(); say("Press Save to use the built-in rules."); },
    "pr-edit": function () { $("pr-json").hidden = false; showRules(); focus($("pr-json")); },
    "vt-send": sendCode, "vt-login": login, "vt-check": check, "vt-logout": logout };
  Object.keys(CLICK).forEach(function (id) { $(id).addEventListener("click", CLICK[id]); });

  showTyping(Cfg.debounce);
  syncDialer();
  $("pr-enabled").checked = Cfg.predict.enabled;
  $("pr-url").value = localStorage.getItem(URL_KEY) || RULES_URL;
  $("vt-phone").value = localStorage.getItem(PHONE_KEY) || "";
  showRules();
  showShortcuts();
  showVoice();
  loadHome();
  showTab(0);
})();
