/* key_layers.js: sees every key before the stock keyboard does.
 *
 * On KaiOS 2, Symbols, T9Mode and Keypad each listen on the input context
 * themselves, in that order (Keypad._monitorAll). So there is no single handler
 * to wrap as on KaiOS 3: this adds one more listener, ahead of all three, and
 * offers each key to our own features ("layers") in the order they were added:
 * debounce, voice typing, copy/paste.
 *
 *   KbLayers.add({
 *     key: function (type, key, {repeat, time}) -> true to take the key,
 *     context: function (keypad, inputContext or null)   // field changed
 *   });
 * Taking a keydown takes the whole press: stock code and the app get neither its
 * keypress nor its keyup (T9 types on keyup, so a stray one would still type).
 *
 * KbText: finishing the word being typed, and inserting text.
 */
(function (root) {
  "use strict";
  var P = root.Keypad && root.Keypad.prototype;
  if (!P || typeof P._monitorAll !== "function") return;

  var layers = [], held = {}, eaten = {}, current = null, replaying = false;

  function offer(type, key, info) {
    for (var i = 0; i < layers.length; i++) {
      try { if (layers[i].key(type, key, info)) return true; }
      catch (e) { console.error("[layers] " + e); }
    }
    return false;
  }
  var listener = {
    handleEvent: function (event) {
      var d = event.detail;
      if (replaying || !d || !d.key) return;
      var key = d.key, type = event.type;
      var info = { repeat: type === "keydown" && !!held[key], time: d.timeStamp > 0 ? d.timeStamp : Date.now() };
      if (type === "keydown") {
        if (!held[key]) delete eaten[key];
        held[key] = true;
      }
      var take = offer(type, key, info);
      if (type === "keydown" && take) eaten[key] = true;
      if (take || eaten[key]) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      if (type === "keyup") { delete held[key]; delete eaten[key]; }
    },
  };

  var orig = P._monitorAll;
  P._monitorAll = function () {
    try {
      var ctx = navigator.mozInputMethod.inputcontext;
      if (!ctx || this.isInputContextNative()) ctx = null;
      if (ctx !== current) held = {}; // keep "eaten": a late keyup is still ours
      current = ctx;
      if (ctx) {
        ["keydown", "keypress", "keyup"].forEach(function (t) { ctx.addEventListener(t, listener); });
      }
    } catch (e) { console.error("[layers] not attached: " + e); }
    var result = orig.apply(this, arguments);
    for (var i = 0; i < layers.length; i++) {
      try { if (layers[i].context) layers[i].context(this, current); } catch (e) { console.error("[layers] " + e); }
    }
    return result;
  };

  root.KbLayers = {
    add: function (layer) { layers.push(layer); },
    // The rest of this press is ours, though its keydown went to the stock code.
    take: function (key) { eaten[key] = true; },
    // Give the stock code a keydown that was taken earlier; its keyup follows.
    replay: function (key, time) {
      if (!current || !held[key]) return;
      delete eaten[key];
      replaying = true;
      try {
        current.dispatchEvent(new root.CustomEvent("keydown", { cancelable: true, detail: { key: key, timeStamp: time } }));
      } finally { replaying = false; }
    },
  };

  root.KbText = {
    commit: function (kp) {
      if (kp.t9 && kp.t9.isComposing) kp.t9._endComposing();
      else if (kp.isComposing) {
        root.clearTimeout(kp.idleTimer);
        kp._finish(kp.lastKey);
      }
    },
    // Straight into the field; as a composition where that isn't possible
    // (number fields have no text editor).
    insert: function (kp, text) {
      var ctx = kp.inputContext;
      return ctx.replaceSurroundingText(text, 0, 0).catch(function () {
        return ctx.setComposition(text).then(function () { return ctx.endComposition(text); });
      });
    },
  };
})(window);
