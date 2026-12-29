/* debounce.js: drops ghost repeats of the same key.
 *
 * Per key, compared only with the last kept press of the same key:
 *   down-to-down < COOLDOWN_<mode>          -> drop (Enter: SELECT_COOLDOWN)
 *   up-to-down   < GAP_HARD                 -> drop
 *   up-to-down   < GAP_SOFT                 -> wait HOLD_SHORT: released by then
 *                                              is a bounce, still held is real
 * Enter gets only its cooldown. The soft wait is only for keys that type:
 * arrows, soft keys and Backspace on an empty field also act in the app, which
 * can't be given a key late. A second keydown with no keyup in between is a held
 * key repeating, not a bounce, and follows the first one.
 *
 * Times are the platform's own (event.detail.timeStamp), so a busy keyboard
 * doesn't make real presses look closer together.
 */
(function (root) {
  "use strict";
  var Cfg = root.KbConfig, Layers = root.KbLayers;
  if (!Cfg || !Layers) return;

  var KEYS = {};
  ("0 1 2 3 4 5 6 7 8 9 * # Backspace Enter ArrowUp ArrowDown ArrowLeft ArrowRight " +
   "SoftLeft SoftRight").split(" ").forEach(function (k) { KEYS[k] = true; });
  var keys = Object.create(null); // key -> {down, up, held, drop, timer}
  var keypad = null;

  function log(s) { if (Cfg.debounce.debug) console.log("[debounce] " + s); }

  function mode() {
    if (!keypad) return "";
    return keypad.symbols && keypad.symbols.emojiSearching ? "abc" : keypad.inputMode;
  }
  function cooldown(key) {
    var o = Cfg.debounce;
    if (key === "Enter") return o.SELECT_COOLDOWN;
    var v = o["COOLDOWN_" + mode()];
    return typeof v === "number" ? v : o.COOLDOWN;
  }
  function canWait(key) {
    return /^[0-9*#]$/.test(key) || (key === "Backspace" && keypad && !keypad.isInputContextEmpty());
  }

  function onKey(type, key, info) {
    if (!KEYS[key]) return false;
    var o = Cfg.debounce, t = info.time, s = keys[key];
    if (type === "keydown") {
      if (!s) s = keys[key] = { down: -Infinity, up: -Infinity, held: false, drop: false, timer: 0 };
      if (s.held) return s.drop;
      paint();
      s.held = true;
      s.drop = false;
      if (o.enabled) {
        // A negative time means the clock restarted: keep the press.
        var dt = t - s.down, gap = key === "Enter" ? Infinity : t - s.up;
        s.drop = (dt >= 0 && dt < cooldown(key)) || (gap >= 0 && gap < o.GAP_HARD);
        if (s.drop) log("drop " + key + " dt=" + Math.round(dt));
        else if (gap >= 0 && gap < o.GAP_SOFT && o.HOLD_SHORT > 0 && canWait(key)) {
          s.drop = true;
          s.timer = root.setTimeout(function () {
            s.timer = 0;
            s.drop = false;
            s.down = t;
            Layers.replay(key, t);
          }, o.HOLD_SHORT);
        }
      }
      if (!s.drop) s.down = t;
      return s.drop;
    }
    if (!s || !s.held) return false;
    var drop = s.drop;
    if (type === "keyup") {
      if (s.timer) { root.clearTimeout(s.timer); s.timer = 0; log("drop short " + key); }
      s.held = s.drop = false;
      if (!drop) s.up = t;
    }
    return drop;
  }

  // Optional marker left of the suggestions: green = cooldown on in this mode.
  function paint() {
    var o = Cfg.debounce, el = document.documentElement;
    if (o.showMarker) el.setAttribute("data-kb-marker", o.enabled && cooldown("1") > 0 ? "on" : "off");
    else el.removeAttribute("data-kb-marker");
  }

  Layers.add({
    key: onKey,
    context: function (kp) {
      keypad = kp;
      Cfg.reload();
      // A keyup that went to another field must not leave a key "held".
      Object.keys(keys).forEach(function (k) {
        root.clearTimeout(keys[k].timer);
        keys[k].timer = 0;
        keys[k].held = keys[k].drop = false;
      });
      paint();
    },
  });
  console.log("[debounce] ready");
})(window);
