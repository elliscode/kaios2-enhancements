/* kb_config.js: settings shared by the keyboard and settings.html.
 *
 * Defaults come from profiles/*.json (tools/build.py fills in the null below).
 * localStorage overrides them, with the same keys and fields as
 * kaios3-enhancements: keyboard.debounce.v1, keyboard.predict.v1. It is read at
 * load, on a storage event, and when a text field gets the focus; no polling.
 * Bad JSON falls back to the defaults.
 */
(function (root) {
  "use strict";
  var DEBOUNCE = /*@debounce-defaults@*/ null || { enabled: false };
  var DKEY = "keyboard.debounce.v1", PKEY = "keyboard.predict.v1";
  var Core = root.PredictCore;
  var debounce = {}, predict = { enabled: false, rules: {} };
  var seen = {}, listeners = [];

  function max(f) { return /^COOLDOWN/.test(f) ? 1000 : f === "SELECT_COOLDOWN" ? 2000 : 500; }
  function validField(f, v) {
    if (typeof v !== typeof DEBOUNCE[f]) return false;
    return typeof v !== "number" || (v >= 0 && v <= max(f) && v === Math.floor(v));
  }
  function parse(raw, key) {
    if (raw === null) return null;
    try { return JSON.parse(raw); }
    catch (e) { console.warn("[kbconfig] ignoring bad " + key); return null; }
  }
  function changed(key) {
    var raw = null;
    try { raw = root.localStorage.getItem(key); } catch (e) {}
    if (seen[key] && seen[key].raw === raw) return false;
    seen[key] = { raw: raw };
    return true;
  }
  function load() {
    var any = false;
    if (changed(DKEY)) {
      any = true;
      var d = parse(seen[DKEY].raw, DKEY) || {};
      Object.keys(DEBOUNCE).forEach(function (f) { debounce[f] = validField(f, d[f]) ? d[f] : DEBOUNCE[f]; });
    }
    if (Core && changed(PKEY)) {
      any = true;
      var p = parse(seen[PKEY].raw, PKEY);
      if (!p || Core.validate(p)) p = Core.DEFAULTS;
      predict.enabled = p.enabled !== false;
      predict.rules = p.rules;
    }
    if (any) listeners.forEach(function (f) { f(); });
  }
  // Both return an error text, or null when saved.
  function saveDebounce(v) {
    var bad = Object.keys(DEBOUNCE).filter(function (f) { return f in v && !validField(f, v[f]); })[0];
    if (bad) return bad + " must be a whole number, 0 to " + max(bad);
    if (v.GAP_SOFT < v.GAP_HARD) return "Soft gap must be at least the hard gap";
    return store(DKEY, v);
  }
  function savePredict(v) { return Core.validate(v) || store(PKEY, { enabled: v.enabled !== false, rules: v.rules }); }
  function store(key, v) {
    try { root.localStorage.setItem(key, JSON.stringify(v)); } catch (e) { return String(e && e.message || e); }
    load();
    return null;
  }

  root.addEventListener("storage", load);
  load();
  root.KbConfig = { debounce: debounce, predict: predict, DEBOUNCE_DEFAULTS: DEBOUNCE, reload: load,
    saveDebounce: saveDebounce, savePredict: savePredict, onChange: function (f) { listeners.push(f); } };
})(window);
