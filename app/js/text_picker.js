/* text_picker.js: the copy/paste menu and text picker, on their own.
 *
 * From kaios3-enhancements. It only draws and handles keys; what copying means
 * is up to the caller (copy_paste.js).
 *
 *   var ui = TextPicker.create(host);          // host: an empty element
 *   ui.menu(text, [[id, enabled], ...], done); // ids: names in STRINGS
 *   ui.pick(text, canCut, done);
 *   ui.key(key);                               // one key press
 * done(action, a, b) runs once, after the UI is hidden: "close"; "copy" with the
 * range a..b of text; "cut" with a..b; or the id of a menu row. The row "pick"
 * opens the picker instead.
 */
(function (root) {
  "use strict";

  // ------------------------------------------------------------ pure logic
  function isLow(c) { return c >= 0xdc00 && c <= 0xdfff; }
  function joins(text, i) { // is the character at i part of the one before it?
    var c = text.charCodeAt(i);
    return isLow(c) || c === 0x200d || (c >= 0xfe00 && c <= 0xfe0f) || c === 0x20e3 ||
      text.charCodeAt(i - 1) === 0x200d ||
      (c === 0xd83c && text.charCodeAt(i + 1) >= 0xdffb && text.charCodeAt(i + 1) <= 0xdfff);
  }
  // One step left or right, never into the middle of an emoji.
  function step(text, i, dir) {
    var j = i + dir;
    while (j > 0 && j < text.length && joins(text, j)) j += dir;
    return Math.max(0, Math.min(text.length, j));
  }
  // One line up or down. rectOf(i) = {left, top} of the character at i.
  function stepLine(text, i, dir, goalX, rectOf) {
    var n = text.length, top = rectOf(i).top, j = i;
    var other = function (k) { return dir > 0 ? rectOf(k).top > top + 2 : rectOf(k).top < top - 2; };
    while (!other(j)) {
      if (dir > 0 ? j >= n : j <= 0) return dir > 0 ? n : 0;
      j = step(text, j, dir);
    }
    var lineTop = rectOf(j).top, best = j, bestD = Infinity;
    for (;;) {
      var r = rectOf(j);
      if (Math.abs(r.top - lineTop) > 2) break;
      var d = Math.abs(r.left - goalX);
      if (d < bestD) { bestD = d; best = j; }
      if (dir > 0 ? j >= n : j <= 0) break;
      j = step(text, j, dir);
    }
    return best;
  }
  // Editable page areas can report one line break more than what's shown.
  function trimEnd(t) { return t.replace(/\n$/, ""); }

  var core = { step: step, stepLine: stepLine, trimEnd: trimEnd };
  if (typeof module !== "undefined" && module.exports) { module.exports = core; return; }

  var STRINGS = {
    en: { title: "Copy and paste", copyAll: "Copy all", pick: "Select text", cutAll: "Cut all",
      settings: "Keyboard settings", paste: "Paste", cancel: "Cancel", ok: "Select", start: "Start",
      clear: "Clear", copy: "Copy", cut: "Cut" },
    es: { title: "Copiar y pegar", copyAll: "Copiar todo", pick: "Seleccionar texto", cutAll: "Cortar todo",
      settings: "Ajustes del teclado", paste: "Pegar", cancel: "Cancelar", ok: "Elegir", start: "Iniciar",
      clear: "Borrar", copy: "Copiar", cut: "Cortar" }
  };
  function lang() {
    var l = String(document.documentElement.lang || navigator.language || "en").slice(0, 2);
    return STRINGS[l] ? l : "en";
  }
  function str(k) { return STRINGS[lang()][k]; }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function create(host) {
    var ui = null; // null, or {mode: "menu" | "pick", text, done, ...}
    host.id = "copy-paste";

    function draw(children, keys) {
      host.textContent = "";
      children.forEach(function (c) { host.appendChild(c); });
      var bar = el("div", "cp-keys");
      keys.forEach(function (k) { bar.appendChild(el("span", "", k)); });
      host.appendChild(bar);
      host.className = "show";
    }
    function hide() {
      ui = null;
      host.className = "";
      host.textContent = "";
    }
    function finish(action, a, b) {
      var done = ui.done;
      hide();
      done(action, a, b);
    }

    // ---------------------------------------------------------- menu
    function menu(text, items, done, canCut) {
      ui = { mode: "menu", text: text, items: items, done: done, canCut: !!canCut, at: 0 };
      while (!items[ui.at][1]) ui.at++;
      drawMenu();
    }
    function drawMenu() {
      var box = el("div", "cp-menu");
      box.appendChild(el("div", "cp-title", str("title")));
      ui.items.forEach(function (it, i) {
        box.appendChild(el("div", "cp-item" + (it[1] ? "" : " disabled") + (i === ui.at ? " current" : ""), str(it[0])));
      });
      draw([box], [str("cancel"), str("ok"), ""]);
    }
    function menuKey(key) {
      if (key === "ArrowUp" || key === "ArrowDown") {
        var n = ui.items.length, d = key === "ArrowUp" ? n - 1 : 1;
        do { ui.at = (ui.at + d) % n; } while (!ui.items[ui.at][1]);
        drawMenu();
      } else if (key === "SoftLeft" || key === "Backspace") {
        finish("close");
      } else if (key === "Enter") {
        var id = ui.items[ui.at][0];
        if (id === "pick") pick(ui.text, ui.canCut, ui.done);
        else finish(id);
      }
    }

    // ---------------------------------------------------------- picker
    function pick(text, canCut, done) {
      // mark: where the selection started, or null
      ui = { mode: "pick", text: text, canCut: !!canCut, done: done, pos: 0, mark: null, goalX: null };
      var body = ui.body = el("div", "cp-body");
      var t = ui.el = el("div", "cp-text");
      // The extra zero-width character gives the end of the text a position too.
      t.appendChild(ui.node = document.createTextNode(text + "\u200b"));
      t.appendChild(ui.marks = el("div"));
      t.appendChild(ui.cursor = el("div", "cp-cursor"));
      body.appendChild(t);
      draw([el("div", "cp-title", str("pick")), body], ["", "", ""]);
      ui.keys = host.lastChild.children;
      drawPick();
    }
    function rectOf(i) {
      var r = document.createRange();
      r.setStart(ui.node, i);
      r.setEnd(ui.node, i < ui.text.length ? step(ui.text, i, 1) : i + 1);
      return r.getClientRects()[0] || r.getBoundingClientRect();
    }
    function range() {
      return ui.mark === null ? [0, 0] : [Math.min(ui.mark, ui.pos), Math.max(ui.mark, ui.pos)];
    }
    function drawPick() {
      // Bring the cursor's line into view first: the marks are only drawn there.
      var view = ui.body.getBoundingClientRect(), c = rectOf(ui.pos);
      if (c.top < view.top) ui.body.scrollTop -= view.top - c.top;
      else if (c.top + c.height > view.bottom) ui.body.scrollTop += c.top + c.height - view.bottom;
      c = rectOf(ui.pos);

      var base = ui.el.getBoundingClientRect(), sel = range(), some = sel[1] > sel[0], i;
      ui.cursor.style.left = (c.left - base.left) + "px";
      ui.cursor.style.top = (c.top - base.top) + "px";
      ui.cursor.style.height = c.height + "px";
      ui.marks.textContent = "";
      if (some) {
        var r = document.createRange();
        r.setStart(ui.node, sel[0]);
        r.setEnd(ui.node, sel[1]);
        var rects = r.getClientRects();
        for (i = 0; i < rects.length; i++) {
          if (rects[i].top + rects[i].height < view.top || rects[i].top > view.bottom) continue;
          var m = el("div", "cp-mark");
          m.style.left = (rects[i].left - base.left) + "px";
          m.style.top = (rects[i].top - base.top) + "px";
          m.style.width = rects[i].width + "px";
          m.style.height = rects[i].height + "px";
          ui.marks.appendChild(m);
        }
      }
      ui.keys[0].textContent = str(some && ui.canCut ? "cut" : "cancel");
      ui.keys[1].textContent = str(ui.mark === null ? "start" : "clear");
      ui.keys[2].textContent = some ? str("copy") : "";
    }
    function pickKey(key) {
      var sel = range(), some = sel[1] > sel[0];
      if (key === "ArrowLeft" || key === "ArrowRight") {
        ui.pos = step(ui.text, ui.pos, key === "ArrowLeft" ? -1 : 1);
        ui.goalX = null;
        drawPick();
      } else if (key === "ArrowUp" || key === "ArrowDown") {
        if (ui.goalX === null) ui.goalX = rectOf(ui.pos).left;
        ui.pos = stepLine(ui.text, ui.pos, key === "ArrowUp" ? -1 : 1, ui.goalX, rectOf);
        drawPick();
      } else if (key === "Enter") {
        ui.mark = ui.mark === null ? ui.pos : null;
        drawPick();
      } else if (key === "Backspace" || (key === "SoftLeft" && !(some && ui.canCut))) {
        finish("close");
      } else if (key === "SoftLeft") {
        finish("cut", sel[0], sel[1]);
      } else if (key === "SoftRight" && some) {
        finish("copy", sel[0], sel[1]);
      }
    }

    return {
      menu: menu, pick: pick, hide: hide,
      key: function (key) {
        if (!ui) return;
        if (ui.mode === "menu") menuKey(key); else pickKey(key);
      }
    };
  }

  // Keys the menu keeps to itself. The End, volume, power and lid keys go on
  // to the phone.
  function isOurs(key) {
    return /^(Arrow(Up|Down|Left|Right)|Enter|SoftLeft|SoftRight|Backspace|Call|MicrophoneToggle|[0-9*#])$/.test(key);
  }

  root.TextPicker = { create: create, isOurs: isOurs, lang: lang, trimEnd: trimEnd };
})(typeof window !== "undefined" ? window : globalThis);
