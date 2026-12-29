/* emoji_panel.js: emoji, emoji search and shortcuts on the star-key panel.
 *
 * As on KaiOS 3: the left soft key switches between symbols and emoji (stock:
 * "Previous"), the right one goes to the next page. Emoji pages:
 *   0, 1  24 common emoji, with the 6 most recent in a row above (Up)
 *   2     search: 2-9 letters, 0 space, # clear, Backspace delete, arrows + OK.
 *         Down/Up past the edge pages through the results
 *   3     shortcuts: up to 12 saved texts, inserted whole by 1-9 * 0 # or OK
 * Fields that take no emoji (phone, number, password, email) only get symbols.
 *
 * The KaiOS 2 Symbols class has no emoji at all, so this replaces its drawing and
 * keys, and keeps its state (_isActive, pageIndex, pendingDeactivating), opening
 * and closing. It types on keydown and closes on keyup, like the stock one.
 */
(function (root) {
  "use strict";
  var Core = root.EmojiCore, Symbols = root.Symbols;
  if (!Core || !Symbols) return;
  var P = Symbols.prototype;
  var RECENT_KEY = "emojiRecentUsedKeys", RECENT_MAX = 12, RECENT_ROW = 6;
  var SEARCH = 2, SHORTCUTS = 3;

  // ------------------------------------------------------------ emoji data
  var index = null, loading = false, failed = false;
  function loadData(done) {
    if (index) { done(); return; }
    if (loading) return;
    loading = true;
    failed = false;
    var s = document.createElement("script");
    var end = function () {
      loading = false;
      if (Array.isArray(root.EMOJI_DATA)) { index = Core.buildIndex(root.EMOJI_DATA); root.EMOJI_DATA = null; }
      else failed = true;
      s.parentNode.removeChild(s);
      done();
    };
    s.onload = s.onerror = end;
    s.src = "js/emoji_data.js";
    document.head.appendChild(s);
  }

  // ------------------------------------------------------------ recent emoji
  function loadRecent() {
    var list = null;
    try { list = JSON.parse(root.localStorage.getItem(RECENT_KEY)); } catch (e) {}
    list = Array.isArray(list) ? list.filter(function (x) { return typeof x === "string" && x; }) : [];
    Core.COMMON.forEach(function (e) { if (list.length < RECENT_MAX && list.indexOf(e) < 0) list.push(e); });
    return list.slice(0, RECENT_MAX);
  }

  // ------------------------------------------------------------ state
  P._kbState = function () {
    if (!this._kb) {
      this._kb = { emoji: false, inRecent: false, recent: loadRecent(), shortcuts: [],
        typed: new Core.Multitap(), results: [], offset: 0, timer: 0 };
    }
    return this._kb;
  };
  P._kbOn = function (page) { return this._kbState().emoji && this.pageIndex === page; };
  Object.defineProperty(P, "emojiSearching", { // debounce.js: typing here is multi-tap
    get: function () { return !!this._isActive && this._kbOn(SEARCH); },
  });
  P._kbPerPage = function () { return this.isPortrait ? 12 : 10; };
  P._kbPageCount = function () { return this._kbState().emoji ? 4 : this.PAGES.length; };
  P._kbPage = function () {
    var kb = this._kbState(), n = this._kbPerPage();
    if (!kb.emoji) return this.PAGES[this.pageIndex];
    if (this.pageIndex === SEARCH) return Core.pad(kb.results.slice(kb.offset, kb.offset + n), n);
    if (this.pageIndex === SHORTCUTS) return Core.pad(kb.shortcuts.map(Core.Shortcuts.label), n);
    return Core.pad(Core.COMMON.slice(this.pageIndex * n, (this.pageIndex + 1) * n), n);
  };
  P._kbNoEmoji = function () {
    var c = this.inputContext;
    return !c || ["tel", "number", "password", "email"].indexOf(c.inputType) >= 0 ||
      ["digit", "number"].indexOf(c.inputMode) >= 0;
  };

  // ------------------------------------------------------------ drawing
  function make(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  var stockStart = P._startComponents;
  P._startComponents = function () {
    var box = document.getElementById("symbols-container"), content = box.parentNode;
    this._kbContent = content;
    this._kbRecent = make("div");
    this._kbRecent.id = "kb-recent";
    for (var i = 0; i < RECENT_ROW; i++) this._kbRecent.appendChild(make("span", "kb-recent-item"));
    this._kbBar = make("div");
    this._kbBar.id = "kb-bar";
    content.insertBefore(this._kbRecent, box);
    content.insertBefore(this._kbBar, box);
    return stockStart.apply(this, arguments);
  };

  P._render = function () {
    var kb = this._kbState(), search = this._kbOn(SEARCH), sc = this._kbOn(SHORTCUTS), i;
    this._kbPage().forEach(function (symbol, n) {
      var item = this.items[n];
      if (!item) return;
      item.dataset.symbol = symbol;
      if (this.isPortrait) item.dataset.number = symbol && !search ? this.NUMBER_KEYS[n] : "";
      item.getElementsByClassName("symbol")[0].textContent = symbol;
    }, this);
    for (i = 0; i < RECENT_ROW; i++) this._kbRecent.children[i].textContent = kb.recent[i];
    var cl = this._kbContent.classList;
    cl.toggle("emoji", kb.emoji && !sc);
    cl.toggle("search", search);
    cl.toggle("shortcuts", sc);
    cl.toggle("bar", search || sc);
    cl.toggle("recent", kb.emoji && !search && !sc);
    if (!kb.emoji) this.header.dataset.l10nArgs = JSON.stringify({ n: this.pageIndex });
    this._kbDrawBar();
  };

  P._kbDrawBar = function () {
    var kb = this._kbState(), bar = this._kbBar, n = this._kbPerPage();
    bar.textContent = "";
    if (this._kbOn(SHORTCUTS)) {
      if (kb.shortcuts.length) bar.appendChild(make("span", "full", kb.shortcuts[this.focusIndex] || kb.shortcuts[0]));
      else bar.appendChild(make("span", "full hint", "No shortcuts yet. Hold * in a text field, then Keyboard settings."));
    } else if (this._kbOn(SEARCH)) {
      var t = kb.typed.text.replace(/ /g, "\u00a0");
      if (!t) bar.appendChild(make("span", "q hint", "Type with 2–9, 0 space"));
      else {
        var q = make("span", "q", kb.typed.pending() ? t.slice(0, -1) : t);
        if (kb.typed.pending()) q.appendChild(make("u", "", t.slice(-1)));
        bar.appendChild(q);
      }
      bar.appendChild(make("span", "n", failed ? "no data" : !index ? "loading…" : !kb.results.length ? "no match" :
        (Math.floor(kb.offset / n) + 1) + "/" + Math.ceil(kb.results.length / n)));
    }
  };

  var stockSoftKeys = P._updateSoftKeys;
  P._updateSoftKeys = function () {
    stockSoftKeys.apply(this, arguments);
    if (!this._isActive) return;
    var left = this.softKeys.children[0];
    left.dataset.l10nId = "";
    left.textContent = this._kbNoEmoji() ? "" : this._kbState().emoji ? ".,?!" : "😃❤️👍";
  };

  // ------------------------------------------------------------ focus
  P._focus = function (key) {
    var kb = this._kbState(), i = this.focusIndex, k;
    var cols = Math.max(1, Math.round(this.container.clientWidth / this.items[0].clientWidth)) || 3;
    var page = this._kbPage(), count = page.length;
    while (count > 0 && page[count - 1] === "") count--;
    if (!key) {
      kb.inRecent = false;
      i = document.dir === "rtl" && !kb.emoji ? cols - 1 : 0;
    } else if (kb.inRecent) {
      if (key === "ArrowDown") { kb.inRecent = false; i = 0; }
      else if (key === "ArrowRight") i = (i + 1) % RECENT_ROW;
      else if (key === "ArrowLeft") i = (i + RECENT_ROW - 1) % RECENT_ROW;
    } else if (this._kbOn(SEARCH)) {
      var n = this._kbPerPage(), results = kb.results.length, at = kb.offset;
      var step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[key];
      if (i + step >= 0 && i + step < count) i += step;
      else if (step > 0 && at + n < results) { kb.offset += n; i = step === 1 ? 0 : i % cols; }
      else if (step < 0 && at > 0) { kb.offset -= n; i = step === -1 ? n - 1 : n - cols + i % cols; }
      if (kb.offset !== at) {
        this._render();
        i = Math.min(i, results - kb.offset - 1);
      }
    } else if (key === "ArrowUp" && i < cols && kb.emoji && !this._kbOn(SHORTCUTS)) {
      kb.inRecent = true;
      i = Math.min(i * 2, RECENT_ROW - 1);
    } else if (count) {
      if (key === "ArrowRight") i = (i + 1) % count;
      else if (key === "ArrowLeft") i = (i + count - 1) % count;
      else if (key === "ArrowDown") i = i + cols < count ? i + cols : i % cols;
      else if (key === "ArrowUp") {
        if (i >= cols) i -= cols;
        else while (i + cols < count) i += cols;
      }
    }
    for (k = 0; k < this.items.length; k++) this.items[k].classList.toggle("current", !kb.inRecent && k === i && k < count);
    for (k = 0; k < RECENT_ROW; k++) this._kbRecent.children[k].classList.toggle("current", kb.inRecent && k === i);
    this.focusIndex = i;
    this._kbDrawBar();
  };

  // ------------------------------------------------------------ pages
  P._kbShow = function (emoji, page) {
    var kb = this._kbState(), self = this;
    kb.emoji = emoji;
    this.pageIndex = page;
    if (this._kbOn(SHORTCUTS)) kb.shortcuts = Core.Shortcuts.load(root.localStorage).slice(0, this._kbPerPage());
    if (this._kbOn(SEARCH)) {
      kb.typed.clear();
      this._kbSearch();
      loadData(function () { if (self.emojiSearching) self._kbSearch(); });
    }
    this._render();
    this._focus();
    this._updateSoftKeys();
  };
  P._next = function () { this._kbShow(this._kbState().emoji, (this.pageIndex + 1) % this._kbPageCount()); };
  P._kbSearch = function () {
    var kb = this._kbState(), self = this;
    kb.offset = 0;
    kb.results = index ? Core.search(index, kb.typed.text) : [];
    this._render();
    this._focus();
    root.clearTimeout(kb.timer); // drop the underline once the letter is final
    if (kb.typed.pending()) kb.timer = root.setTimeout(function () { self._kbDrawBar(); }, Core.MULTITAP_MS + 50);
  };

  var stockSetActive = P.setActive;
  P.setActive = function (on) {
    var kb = this._kbState();
    kb.emoji = kb.inRecent = false;
    root.clearTimeout(kb.timer);
    this.pageIndex = 0;
    if (on) this._render();
    return stockSetActive.apply(this, arguments);
  };

  // ------------------------------------------------------------ keys
  P._sendSymbolByKey = function (key) {
    var kb = this._kbState(), i = key === "Enter" ? this.focusIndex : this.NUMBER_KEYS.indexOf(key), text = "";
    if (key !== "Backspace") {
      text = kb.inRecent && key === "Enter" ? kb.recent[i] :
        this._kbOn(SHORTCUTS) ? kb.shortcuts[i] : this._kbPage()[i];
      if (!text) return; // an empty place: stay open
    }
    this.pendingDeactivating = true;
    if (!text) return;
    if (this._kbOn(SHORTCUTS)) {
      root.KbText.insert(this.app, text).catch(function (e) { console.error("[emoji] " + e); });
      return;
    }
    this.inputContext.setComposition(text);
    this.inputContext.endComposition(text);
    if (kb.emoji) {
      kb.recent = [text].concat(kb.recent.filter(function (e) { return e !== text; })).slice(0, RECENT_MAX);
      try { root.localStorage.setItem(RECENT_KEY, JSON.stringify(kb.recent)); } catch (e) {}
    }
  };

  P._handleKeydown = function (event) {
    var key = event.detail.key, kb = this._kbState();
    if (this.app.inputLanguage === "thai" || this.app.isInSpellMode() || !this._isActive) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (this.pendingDeactivating) return;
    if (key === "SoftRight") this._next();
    else if (key === "SoftLeft") { if (!this._kbNoEmoji()) this._kbShow(!kb.emoji, 0); }
    else if (this._isArrowKey(key)) this._focus(key);
    else if (this._kbOn(SEARCH) && key !== "Enter") {
      if (kb.typed.press(key) || (key === "Backspace" && kb.typed.backspace())) this._kbSearch();
      else if (key === "#") { kb.typed.clear(); this._kbSearch(); }
      else if (key === "Backspace") this._sendSymbolByKey(key);
    } else if (key === "Enter" || key === "Backspace" || (this._isNumberKey(key) && this.isPortrait)) {
      this._sendSymbolByKey(key);
    }
  };
  console.log("[emoji] ready");
})(window);
