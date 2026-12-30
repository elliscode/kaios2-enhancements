#!/usr/bin/env python3
"""Build build/keyboard/ from the phone's stock keyboard plus app/ and profiles/,
and build/launcher/ from the stock home screen plus launcher/.

The stock packages aren't in the repo (KaiOS's code): they are read from
vendor/stock/<app>.gaiamobile.org/. Without the home screen's, only the keyboard
is built. Output is reproducible.
"""
import hashlib, json, pathlib, zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
STOCK_MD5 = {  # 4052R build of 2020-11-25
    "keyboard": "b9955d244b1218acd263cf2a29d19b81",
    "launcher": "f7a9c190f8a52289d0798f6d62c90585",
}


def once(text, old, new):
    if text.count(old) != 1:
        raise SystemExit("expected exactly one %r, found %d" % (old, text.count(old)))
    return text.replace(old, new)


def minjson(name):
    return json.dumps(json.loads((ROOT / "profiles" / name).read_text()), separators=(",", ":"))


def stock(app):
    return ROOT / "vendor/stock" / (app + ".gaiamobile.org") / "application.zip"


def read_stock(app):
    if hashlib.md5(stock(app).read_bytes()).hexdigest() != STOCK_MD5[app]:
        raise SystemExit("unexpected stock application.zip: " + app)
    with zipfile.ZipFile(stock(app)) as z:
        return {i.filename: z.read(i) for i in z.infolist() if not i.is_dir()}


def write(app, files):
    out = ROOT / "build" / app
    out.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out / "application.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for name in sorted(files):
            info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, files[name])
    (out / "manifest.webapp").write_bytes(files["manifest.webapp"])
    print(hashlib.md5((out / "application.zip").read_bytes()).hexdigest(), out / "application.zip")


# ---------------------------------------------------------------- keyboard
files = read_stock("keyboard")

js = {p.name: p.read_text() for p in sorted((ROOT / "app/js").glob("*.js"))}
js["predict_core.js"] = once(js["predict_core.js"], "/*@predict-defaults@*/ null", minjson("predict.json"))
js["kb_config.js"] = once(js["kb_config.js"], "/*@debounce-defaults@*/ null", minjson("debounce.json"))
for name, text in js.items():
    if "js/" + name in files:
        raise SystemExit("would replace stock js/" + name)
    files["js/" + name] = text.encode()

for name in ["settings.html", "style/kb_settings.css"]:
    if name in files:
        raise SystemExit("would replace stock " + name)
    files[name] = (ROOT / "app" / name).read_bytes()

css = ROOT / "app/append/style/keyboard.css"
files["style/keyboard.css"] += css.read_bytes()

anchor = '<script defer="" type="text/javascript" src="js/keyboard/keyboard_app.js"></script>'
# Loaded by index.html, in this order; the others are loaded on demand or by settings.html.
order = ["predict_core.js", "kb_config.js", "key_layers.js", "debounce.js", "emoji_core.js", "emoji_panel.js",
         "text_picker.js", "voice_typing.js", "copy_paste.js", "predict_rules.js"]
assert set(js) - set(order) == {"emoji_data.js", "settings.js"} and set(order) <= set(js)
tags = "".join('<script defer="" type="text/javascript" src="js/%s"></script>\n  ' % n for n in order)
files["index.html"] = once(files["index.html"].decode(), anchor, tags + anchor).encode()

# The keyboard is loaded from "inputs"; launch_path is free for the settings page.
manifest = json.loads(files["manifest.webapp"].decode())
assert all(i["launch_path"].startswith("/index.html#") for i in manifest["inputs"].values())
manifest["launch_path"] = "/settings.html"
manifest["permissions"]["audio-capture"] = {}  # voice typing
files["manifest.webapp"] = json.dumps(manifest, ensure_ascii=False, separators=(",", ":")).encode()

write("keyboard", files)

# ---------------------------------------------------------------- home screen
if stock("launcher").exists():
    files = read_stock("launcher")
    bundle = once(files["dist/app.bundle.js"].decode(),
        'case"*":if(e.stopPropagation&&e.stopPropagation(),"0"===n&&',
        'case"*":if(e.stopPropagation&&e.stopPropagation(),window.__dialBounce&&window.__dialBounce(n,e.timeStamp)){'
        'e.preventDefault&&e.preventDefault();break}if("0"===n&&')
    # Right soft key and arrow keys on the home screen: MainView.onKeyDown and onKeyUp.
    bundle = once(bundle,
        'case"SoftRight":S.default.launch("manifestURL",',
        'case"SoftRight":window.__homeKeySet&&window.__homeKeySet(t)||S.default.launch("manifestURL",')
    bundle = once(bundle,
        'case"ArrowLeft":m.default.query("Sidemenu.itemCount")>0&&',
        'case"ArrowLeft":!(window.__homeKeySet&&window.__homeKeySet(t))&&m.default.query("Sidemenu.itemCount")>0&&')
    bundle = once(bundle,
        'var r=window.navigator.engmodeExtension.getPropertyValue("ro.operator.name");switch(t){case"Enter":if(!n.isValidKeyUp',
        'if(window.__homeKey&&window.__homeKey(t,{'
        'sideMenu:function(){m.default.query("Sidemenu.itemCount")>0&&m.default.request("openSheet","sidemenu")},'
        'panel:function(e){S.default.launch("iac","launcher-panel",{target:e})},'
        'contacts:function(){S.default.launch("manifestURL","app://contact.gaiamobile.org/manifest.webapp")}}))return;'
        'var r=window.navigator.engmodeExtension.getPropertyValue("ro.operator.name");switch(t){case"Enter":if(!n.isValidKeyUp')
    # The right soft key's label: MainView.componentDidMount and forcedRefresh.
    label = 'p.default.register({left:"notifications",center:"icon=all-apps",right:"contacts"},this.element)'
    if bundle.count(label) != 2:
        raise SystemExit("expected the soft key labels twice")
    bundle = bundle.replace(label, '(function(e){var t=function(t){p.default.register({left:"notifications",center:"icon=all-apps",right:t},e)};'
        'window.__homeLabel?window.__homeLabel(t):t("contacts")})(this.element)')
    # The apps in the side menu: Sidemenu.generateItems.
    bundle = once(bundle,
        'var e=A.default.map(function(e,t){var n=(0,E.findItemByProps)(AppStore.apps,e);return n&&0!==t&&(',
        'var e=(window.__sideMenu?window.__sideMenu(A.default):A.default).map(function(e,t){'
        'var n=e.uid?window.__sideItem(e.uid):(0,E.findItemByProps)(AppStore.apps,e);return n&&0!==t&&!e.uid&&(')
    ours = "".join((ROOT / "launcher" / n).read_text() for n in ["dial_debounce.js", "home_keys.js"])
    files["dist/app.bundle.js"] = (ours + bundle).encode()
    write("launcher", files)
else:
    print("no stock home screen in vendor/stock: build/launcher not built")
