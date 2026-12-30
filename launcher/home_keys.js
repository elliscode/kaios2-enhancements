/* home_keys.js: your own actions for the home screen's arrow keys and right soft
 * key, and your own apps in its side menu (stock: the Left key).
 *
 * tools/build.py puts this in front of the Launcher's dist/app.bundle.js and adds
 * the calls to __homeKey, __homeKeySet, __homeLabel and __sideMenu. The keyboard's settings
 * page (Home tab) writes these system settings; changes apply right away:
 *
 *   homekey.action.up|down|left|right|softright   "default" (stock), "none", "sidemenu",
 *       "quicksettings", "notices", "app:<uid>" or "url:<address>"
 *   homekey.sidemenu   JSON list of up to 5 uids, or "default" (stock)
 *
 * A uid is the Launcher's own name for something in its app list: the manifest
 * address, plus "+entry" for one of several icons, or a pinned page's address.
 * What there is to choose from is published for that page in homekey.apps:
 *   {"apps": [{"name", "uid"}], "side": [uids in the stock side menu]}
 *
 * Holding an arrow still does what it did. No flashlight action: the 4052R has no
 * light, although its stock code has one for holding Up.
 *
 * It logs with dump(): this app's console.log doesn't reach logcat.
 * Nothing here may throw: this is the home screen. On any error the stock
 * action runs.
 */
(function (root) {
  "use strict";
  try {
    var KEYS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", SoftRight: "softright" };
    var PANELS = { quicksettings: "instant-settings", notices: "notice" };
    var HIDDEN = ["system", "input", "theme", "homescreen", "invisible", "carrier"]; // as in the stock app list
    var MAX = 5, BOUNCE = 250;
    var actions = { up: "default", down: "default", left: "default", right: "default", softright: "default" };
    var custom = null, stock = [], last = { key: "", at: 0 }, published = "", timer = 0;

    var log = function (s) { dump("[homekey] " + s + "\n"); };
    var items = function () { return (root.AppStore && root.AppStore.apps) || []; };
    var byUid = function (uid) { return items().filter(function (a) { return a.uid === uid; })[0]; };
    var openPage = function (url) { new MozActivity({ name: "view", data: { type: "url", url: url } }); };

    var check = function (v) {
      if (/^(none|sidemenu|quicksettings|notices)$/.test(v)) return v;
      return typeof v === "string" && /^(app:\S+|url:https?:\/\/\S+)$/.test(v) ? v : "default";
    };

    // Does this key have an action of its own? (Stock acts when Left and the soft
    // key go down; everything of ours runs when the key is let go.)
    root.__homeKeySet = function (key) { return !!KEYS[key] && actions[KEYS[key]] !== "default"; };

    // A key was let go on the home screen. True: done, skip the stock action.
    // "open" has the Launcher's own ways to open its side menu, System panels and Contacts.
    root.__homeKey = function (key, open) {
      if (!root.__homeKeySet(key)) return false;
      var a = actions[KEYS[key]], now = Date.now(), gap = now - last.at;
      if (last.key === key && gap >= 0 && gap < BOUNCE) return true;
      last = { key: key, at: now };
      log(KEYS[key] + " -> " + a);
      try {
        if (a === "sidemenu") open.sideMenu();
        else if (PANELS[a]) open.panel(PANELS[a]);
        else if (a.slice(0, 4) === "url:") openPage(a.slice(4));
        else if (a.slice(0, 4) === "app:") {
          var item = byUid(a.slice(4));
          if (!item) {
            log("not installed: " + a);
            if (key === "ArrowLeft") open.sideMenu(); // stock does these two on the way down
            else if (key === "SoftRight") open.contacts();
            else return false;
            return true;
          }
          if (item.mozApp) item.mozApp.launch(item.entry);
          else openPage(item.url);
        }
      } catch (e) { log("error: " + e); }
      return true;
    };

    // The word above the right soft key. The home screen hands over the function
    // that draws it, once; it is called again when the word changes. An app's name
    // is only known when the app list is in, so the last word is kept for a start.
    var LABEL = "homekey.label.softright", NAMES = { none: "", sidemenu: "Side menu", quicksettings: "Settings" };
    var draw = null, drawn = null, loaded = false;
    var label = function () {
      var a = actions.softright, item, old = null;
      if (a === "default") return "contacts"; // translated by the Launcher
      if (a in NAMES) return NAMES[a];
      if (a.slice(0, 4) === "url:") return "Web";
      item = byUid(a.slice(4));
      if (item) return item.displayName.length > 12 ? item.displayName.slice(0, 11) + "…" : item.displayName;
      if (!loaded) try { old = localStorage.getItem(LABEL); } catch (e) {}
      return old === null ? "contacts" : old;
    };
    var relabel = function () {
      try {
        var word = label();
        if (!draw || word === drawn) return;
        drawn = word;
        draw(word);
        localStorage.setItem(LABEL, word);
      } catch (e) {}
    };
    root.__homeLabel = function (f) {
      draw = f;
      drawn = null;
      relabel();
      if (drawn === null) f("contacts");
    };

    // The side menu's list. Stock takes its own apps out of All apps (all but the
    // first). With your own list nothing is taken out, so no app can go missing.
    root.__sideMenu = function (list) {
      try {
        stock = list;
        items().forEach(function (a) { a.isInSidemenu = false; });
        if (custom) return custom.map(function (uid) { return { uid: uid }; });
      } catch (e) {}
      return list;
    };
    root.__sideItem = byUid;

    var setSide = function (v) {
      var list = null;
      try { list = JSON.parse(v); } catch (e) {}
      list = Array.isArray(list) ? list.filter(function (u, i) {
        return typeof u === "string" && u && list.indexOf(u) === i;
      }).slice(0, MAX) : [];
      list = list.length ? list : null;
      if (JSON.stringify(list) === JSON.stringify(custom)) return;
      custom = list;
      log("side menu: " + (custom ? custom.length + " of your own" : "stock"));
      if (items().length) root.AppStore.notifyChange(); // redraws the menu and All apps
    };

    var publish = function () {
      loaded = true;
      relabel();
      try {
        var apps = items().filter(function (a) {
          return a.enabled && a.type !== "folder" && a.entry !== "dialer" && a.manifest &&
            HIDDEN.indexOf(a.manifest.role) < 0 && a.manifest.name !== "stk";
        }).map(function (a) { return { name: String(a.displayName), uid: a.uid }; });
        apps.sort(function (x, y) { return x.name.toLowerCase() < y.name.toLowerCase() ? -1 : 1; });
        var side = stock.map(function (s) {
          var a = items().filter(function (i) {
            return s.manifestURL ? i.manifestURL === s.manifestURL : i.origin === s.origin;
          })[0];
          return a && a.uid;
        }).filter(Boolean);
        var json = JSON.stringify({ apps: apps, side: side });
        if (!apps.length || json === published) return;
        published = json;
        navigator.mozSettings.createLock().set({ "homekey.apps": json });
        log("published " + apps.length + " apps");
      } catch (e) { log("error: " + e); }
    };

    // Right after a start the phone takes 10 s or more to answer with a setting,
    // so start from the last known value, kept in this app's own storage.
    var follow = function (name, use) {
      var old = null;
      try { old = localStorage.getItem(name); } catch (e) {}
      if (old !== null) use(old);
      SettingsListener.observe(name, "default", function (v) {
        use(v);
        try { localStorage.setItem(name, String(v)); } catch (e) {}
      });
    };
    Object.keys(actions).forEach(function (n) {
      follow("homekey.action." + n, function (v) { actions[n] = check(v); relabel(); });
    });
    follow("homekey.sidemenu", setSide);

    // The bundle makes AppStore right after this; it fills in later.
    var tries = 0, wait = setInterval(function () {
      if (!root.AppStore && ++tries < 60) return;
      clearInterval(wait);
      if (!root.AppStore) return;
      var soon = function () { relabel(); clearTimeout(timer); timer = setTimeout(publish, 3000); };
      root.AppStore.on("change", soon);
      soon();
    }, 1000);
  } catch (e) {}
})(window);
