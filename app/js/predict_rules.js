/* predict_rules.js: applies the prediction rules in T9 mode (KaiOS 2 keyboard).
 *
 * Same behaviour as kaios3-enhancements, for the KaiOS 2 T9Mode. Wraps:
 *   process(prefix, char): tracks the digits typed and the words before them;
 *   _render():             reorders candidates.data first (predict_core.js);
 *   _endComposing(postfix): remembers the committed word, because the text
 *                          before the cursor is updated a little later.
 */
(function (root) {
  "use strict";
  var T9 = root.T9Mode, Core = root.PredictCore, Cfg = root.KbConfig;
  if (!T9 || !Core || !Cfg) return;
  var P = T9.prototype;
  var process = P.process, render = P._render, end = P._endComposing;
  if (!process || !render || !end) return;
  var LAST_COMMIT_MS = 1500, BACKSPACE = 8;
  var has = Object.prototype.hasOwnProperty;

  function log(s) { if (Cfg.debounce.debug) console.log("[predict] " + s); }

  function previousWords(t9) {
    var text = (t9.inputContext && t9.inputContext.textBeforeCursor) || "";
    var tail = Core.committedTextBefore(text, t9.isComposing);
    var words = Core.prevWordsFromText(tail, 3), last = t9.__prLast;
    if (last && Date.now() - last.at <= LAST_COMMIT_MS) words = Core.mergeLastCommit(words, last.word, tail);
    return words;
  }

  P._endComposing = function (postfix) {
    var text = null;
    try {
      if (this.isComposing && this.candidates.current !== this.spellCandidate()) {
        text = (this.candidates.current || "") + (postfix || "");
      }
    } catch (e) {}
    var result = end.apply(this, arguments);
    // Only a space or punctuation (0 and 1 keys) keeps the word before it.
    if (text !== null && /[^\s]/.test(text)) {
      var w = Core.prevWordsFromText(text, 1)[0];
      this.__prLast = w ? { word: w.toLowerCase(), at: Date.now() } : null;
    }
    return result;
  };

  P.process = function (prefix, chr) {
    try {
      if (!this.isComposing || typeof this.__prDigits !== "string") this.__prDigits = "";
      this.__prTyped = false;
      if (prefix === 0 && chr >= 48 && chr <= 57) {
        this.__prDigits += String.fromCharCode(chr);
        this.__prTyped = true;
      } else if (prefix === 0 && chr === BACKSPACE) {
        if (!this.isComposing) this.__prLast = null;
        this.__prDigits = this.__prDigits.slice(0, -1);
        this.__prTyped = true;
      }
      if (this.__prTyped) this.__prWords = previousWords(this);
    } catch (e) { this.__prTyped = false; }
    try { return process.apply(this, arguments); }
    finally { this.__prTyped = false; }
  };

  // The stock strip is built with innerHTML, so "D&D" or "<3" needs its text reset.
  function fixStrip(t9) {
    var data = t9.candidates.data;
    if (!data.some(function (w) { return /[&<>]/.test(w); })) return;
    t9.scrollable.textContent = "";
    data.forEach(function (w) {
      var span = document.createElement("span");
      span.className = "candidates-item";
      span.textContent = t9._capitalizeIfNeeded(w);
      t9.scrollable.appendChild(span);
    });
    t9._focus();
  }

  P._render = function () {
    var applied = false;
    try {
      var v = Cfg.predict, d = this.__prDigits, data = this.candidates.data;
      if (this.__prTyped && v.enabled && d && has.call(v.rules, d) && data.length &&
          !this.isTwoLevel && !this.needsCombination && !this.isSuggesting) {
        var out = Core.reorder(data, d, this.__prWords, v.rules);
        log(d + " after " + JSON.stringify(this.__prWords) + ": " + JSON.stringify(data) + " -> " + JSON.stringify(out));
        if (out !== data) { this.candidates.data = out; applied = true; }
      }
    } catch (e) { console.error("[predict] " + e); }
    var result = render.apply(this, arguments);
    if (applied && result) { try { fixStrip(this); } catch (e) {} }
    return result;
  };
  console.log("[predict] ready");
})(window);
