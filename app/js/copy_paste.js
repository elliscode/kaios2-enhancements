/* copy_paste.js: hold * (1 s) in a text field: copy, cut, paste, and the way into
 * the keyboard settings.
 *
 * Unlike KaiOS 3 this needs no System app: the KaiOS 2 input context has the
 * field's whole text and can edit it. The clipboard is the keyboard's own, in
 * memory: it works in every text field, and is forgotten when the phone restarts.
 * It is never written to storage or the log.
 */
(function (root) {
  "use strict";
  var TextPicker = root.TextPicker, Layers = root.KbLayers;
  if (!TextPicker || !Layers) return;
  var HOLD_MS = 1000;
  var keypad = null, ctx = null, clip = "", timer = 0, picker = null, open = false, toastTimer = 0;
  var SAY = {
    en: { copy: "Copied", cut: "Cut", bad: "Can't paste that here", fail: "That didn't work" },
    es: { copy: "Copiado", cut: "Cortado", bad: "No se puede pegar aquí", fail: "No funcionó" },
  };

  function wait(ms) { return new Promise(function (r) { root.setTimeout(r, ms); }); }
  function log(s) { console.log("[copypaste] " + s); } // lengths only, never text
  function toast(k) {
    var el = document.getElementById("kb-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "kb-toast";
      document.body.appendChild(el);
    }
    el.textContent = SAY[TextPicker.lang()][k];
    el.className = "show";
    root.clearTimeout(toastTimer);
    toastTimer = root.setTimeout(function () { el.className = ""; }, 1500);
  }

  function allowed() {
    return !!ctx && !open && ctx.inputType !== "password" && ctx.inputMode !== "digit" &&
      !keypad.isInSpellMode() && !keypad.symbols.isActive() && keypad.inputLanguage !== "thai";
  }
  function close() {
    open = false;
    if (picker) picker.hide();
  }
  function show() {
    timer = 0;
    if (!allowed()) return;
    Layers.take("*"); // or letting go of it would open the symbols
    keypad._clearAllTimers();
    root.clearTimeout(keypad.t9.longpressTimer);
    try { root.KbText.commit(keypad); } catch (e) { log("commit failed: " + e); }
    open = true;
    var mine = ctx;
    wait(150).then(function () { // for the word just finished to arrive
      if (!open || ctx !== mine) return;
      if (!picker) {
        var host = document.createElement("div");
        document.body.appendChild(host);
        picker = TextPicker.create(host);
      }
      var text = TextPicker.trimEnd(ctx.text || ""), has = text.length > 0;
      picker.menu(text, [["copyAll", has], ["pick", has], ["cutAll", has], ["paste", !!clip], ["settings", true]],
        function (action, a, b) { chosen(action, text, a, b); }, true);
    });
  }

  function chosen(action, text, a, b) {
    open = false;
    if (action === "copyAll") { clip = text; toast("copy"); }
    else if (action === "copy") { clip = text.slice(a, b); toast("copy"); }
    else if (action === "cutAll") cut(text, 0, text.length);
    else if (action === "cut") cut(text, a, b);
    else if (action === "paste") paste();
    else if (action === "settings") openSettings();
  }

  // What a number or phone field can take, as on KaiOS 3.
  function fit(t) {
    if (ctx.inputType === "number" || ctx.inputMode === "number") return t.replace(/[^\d.,\-]/g, "");
    if (ctx.inputType === "tel") return t.replace(/[^\d#*+,;]/g, "");
    return t;
  }
  function paste() {
    var t = fit(clip);
    log("paste " + t.length);
    if (!t) { toast("bad"); return; }
    root.KbText.insert(keypad, t).catch(function (e) { log("paste failed: " + e); toast("fail"); });
  }
  // Copies first, then deletes [a, b) and checks what's left. If the field doesn't
  // hold what it should, it is emptied and the rest is put back.
  function cut(text, a, b) {
    var mine = ctx, rest = text.slice(0, a) + text.slice(b);
    var clear = function () { return Promise.resolve(keypad.inputMethod.clearAll()).then(function () { return wait(200); }); };
    var left = function () { return TextPicker.trimEnd(mine.text || ""); };
    var gone = function () { if (ctx !== mine) throw new Error("field changed"); };
    clip = text.slice(a, b);
    log("cut " + (b - a) + " of " + text.length);
    var done = rest ? mine.replaceSurroundingText("", a - mine.selectionStart, b - a) : clear();
    Promise.resolve(done).catch(function (e) { log("delete failed: " + e); })
      .then(function () { return wait(250); })
      .then(function () {
        gone();
        if (left() === TextPicker.trimEnd(rest)) return null;
        log("cut left " + left().length + " instead of " + rest.length + ": putting the rest back");
        return clear().then(function () { gone(); return rest ? root.KbText.insert(keypad, rest) : null; });
      })
      .then(function () { toast("cut"); })
      .catch(function (e) { log("cut failed: " + e); toast("fail"); });
  }
  // The manifest's launch_path is settings.html; the keyboard itself is loaded
  // from the manifest's "inputs".
  function openSettings() {
    navigator.mozApps.getSelf().onsuccess = function (e) { e.target.result.launch(); };
  }

  Layers.add({
    key: function (type, key, info) {
      if (open) {
        if (type !== "keydown") return false;
        if (key === "EndCall") close();
        if (!TextPicker.isOurs(key)) return false;
        if (picker && (!info.repeat || /^Arrow/.test(key))) picker.key(key);
        return true;
      }
      if (info.repeat || type === "keypress") return false; // a keypress follows every keydown
      root.clearTimeout(timer);
      timer = 0;
      if (type === "keydown" && key === "*" && allowed()) timer = root.setTimeout(show, HOLD_MS);
      return false;
    },
    context: function (kp, c) {
      if (c !== ctx) { root.clearTimeout(timer); timer = 0; if (open) close(); }
      keypad = kp;
      ctx = c;
    },
  });
  root.CopyPaste = { isActive: function () { return open; } };
  log("ready");
})(window);
