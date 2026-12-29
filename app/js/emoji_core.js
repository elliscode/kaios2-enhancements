/* emoji_core.js: pure helpers for the emoji panel (from kaios3-enhancements
 * keypad_emoji.js): multi-tap text, emoji search, saved shortcuts.
 */
(function (w) {
  "use strict";
  var MULTITAP_MS = 1000;
  var KEY_LETTERS = {
    "1": "1", "2": "abc2", "3": "def3", "4": "ghi4", "5": "jkl5",
    "6": "mno6", "7": "pqrs7", "8": "tuv8", "9": "wxyz9", "0": " 0",
  };

  // ---- pure helpers -------------------------------------------------------

  function Multitap(now) {
    this.now = now || Date.now;
    this.clear();
  }
  Multitap.prototype.clear = function () {
    this.text = ""; this.lastKey = null; this.lastTime = 0; this.idx = 0;
  };
  // Returns true if the key was a typing key.
  Multitap.prototype.press = function (key) {
    var letters = KEY_LETTERS[key];
    if (!letters) return false;
    var t = this.now();
    if (key === this.lastKey && t - this.lastTime < MULTITAP_MS && this.text.length) {
      this.idx = (this.idx + 1) % letters.length;
      this.text = this.text.slice(0, -1) + letters[this.idx];
    } else {
      this.idx = 0;
      this.text += letters[0];
    }
    this.lastKey = key;
    this.lastTime = t;
    return true;
  };
  // Is the last letter still cycling (same key again changes it)?
  Multitap.prototype.pending = function () {
    return this.lastKey !== null && this.now() - this.lastTime < MULTITAP_MS;
  };
  Multitap.prototype.backspace = function () {
    if (!this.text) return false;
    this.text = this.text.slice(0, -1);
    this.lastKey = null;
    return true;
  };

  function words(s) { return s ? s.split(/[^a-z0-9']+/).filter(Boolean) : []; }

  // data: [[emoji, name, keywords], ...] -> index with word lists, built once.
  function buildIndex(data) {
    return data.map(function (d) {
      return { e: d[0], name: d[1], nameWords: words(d[1]), kwWords: words(d[2]) };
    });
  }
  function anyPrefix(list, term) {
    for (var i = 0; i < list.length; i++) if (list[i].lastIndexOf(term, 0) === 0) return true;
    return false;
  }
  // Every term must be the start of a word in the name or keywords. Order:
  // name starts with the query, then all terms in the name, then the rest;
  // Unicode order within each group. Empty query: everything.
  function search(index, query) {
    var q = String(query || "").toLowerCase().trim();
    var terms = words(q);
    if (!terms.length) return index.map(function (x) { return x.e; });
    var t0 = [], t1 = [], t2 = [];
    for (var i = 0; i < index.length; i++) {
      var x = index[i], inName = 0, ok = true;
      for (var j = 0; j < terms.length; j++) {
        if (anyPrefix(x.nameWords, terms[j])) inName++;
        else if (!anyPrefix(x.kwWords, terms[j])) { ok = false; break; }
      }
      if (!ok) continue;
      if (x.name.lastIndexOf(q, 0) === 0) t0.push(x.e);
      else if (inName === terms.length) t1.push(x.e);
      else t2.push(x.e);
    }
    return t0.concat(t1, t2);
  }

  function pad(list, n) {
    var out = list.slice(0, n);
    while (out.length < n) out.push("");
    return out;
  }

  // Shortcuts: a JSON array of strings in localStorage. Missing or invalid =
  // none (the KaiOS 3 defaults are loader lines for that system).
  var Shortcuts = {
    KEY: "keyboard.shortcuts.v1",
    MAX: 12,
    DEFAULTS: [],
    // One shortcut per line; blank lines are dropped, text is kept as typed.
    parse: function (text) {
      return String(text || "").split(/\r?\n/).filter(function (l) { return l.trim().length > 0; });
    },
    format: function (list) { return list.join("\n"); },
    load: function (storage) {
      var raw = null;
      try { raw = storage.getItem(Shortcuts.KEY); } catch (e) {}
      if (raw !== null) {
        try {
          var v = JSON.parse(raw);
          if (Array.isArray(v) && v.every(function (x) { return typeof x === "string"; })) {
            return v.slice(0, Shortcuts.MAX);
          }
        } catch (e) {}
      }
      return Shortcuts.DEFAULTS.slice();
    },
    save: function (storage, list) {
      if (list.length > Shortcuts.MAX) throw new Error("At most " + Shortcuts.MAX + " shortcuts (one per line)");
      storage.setItem(Shortcuts.KEY, JSON.stringify(list));
    },
    // Short text for the grid cell.
    label: function (s) { return s.replace(/^javascript:/i, "").replace(/^https?:\/\//i, ""); },
  };

  // The first two pages, in order, as on KaiOS 3.
  var COMMON = ["😃", "😄", "😆", "😅", "😂", "😉", "😇", "😍", "😷", "🤮", "😎", "🙁", "😨", "😰", "😭", "😱", "😡", "💋", "👋", "👌", "🤘", "👍", "🙏", "🤷"];

  w.EmojiCore = { Multitap: Multitap, MULTITAP_MS: MULTITAP_MS, buildIndex: buildIndex, search: search,
    pad: pad, Shortcuts: Shortcuts, COMMON: COMMON };
})(window);
