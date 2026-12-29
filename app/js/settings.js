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
    return bad || Cfg.saveDebounce(v);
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

  // ------------------------------------------------------------ page
  var sections = [].slice.call(document.querySelectorAll("section")), tab = 0, dirty = {}, leaving = false;
  var SAVE = { Typing: saveTyping, Rules: saveRules, Shortcuts: saveShortcuts, Voice: saveVoice };
  function name() { return sections[tab].dataset.tab; }
  function changed() { dirty[name()] = true; leaving = false; }
  function stops() {
    return [$("tabs")].concat([].filter.call(sections[tab].querySelectorAll("input,button,textarea"),
      function (e) { return !e.hidden; }));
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
    var page = $("page"), p = page.getBoundingClientRect(), r = row.getBoundingClientRect();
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
    "ty-1000": function () { cooldowns(1000); }, "pr-load": function () { loadRules(3); },
    "pr-defaults": function () { rules = PredictCore.DEFAULTS.rules; showRules(); changed(); say("Press Save to use the built-in rules."); },
    "pr-edit": function () { $("pr-json").hidden = false; showRules(); focus($("pr-json")); },
    "vt-send": sendCode, "vt-login": login, "vt-check": check, "vt-logout": logout };
  Object.keys(CLICK).forEach(function (id) { $(id).addEventListener("click", CLICK[id]); });

  showTyping(Cfg.debounce);
  $("pr-enabled").checked = Cfg.predict.enabled;
  $("pr-url").value = localStorage.getItem(URL_KEY) || RULES_URL;
  $("vt-phone").value = localStorage.getItem(PHONE_KEY) || "";
  showRules();
  showShortcuts();
  showVoice();
  showTab(0);
})();
