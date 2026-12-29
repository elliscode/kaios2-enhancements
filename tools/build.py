#!/usr/bin/env python3
"""Build build/keyboard/ from the phone's stock keyboard plus app/ and profiles/.

The stock package isn't in the repo (KaiOS's code): it is read from
vendor/stock/keyboard.gaiamobile.org/. Output is reproducible.
"""
import hashlib, json, pathlib, zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
STOCK = ROOT / "vendor/stock/keyboard.gaiamobile.org"
STOCK_SHA = "b9955d244b1218acd263cf2a29d19b81"  # md5, 4052R build of 2020-11-25
OUT = ROOT / "build/keyboard"


def once(text, old, new):
    if text.count(old) != 1:
        raise SystemExit("expected exactly one %r, found %d" % (old, text.count(old)))
    return text.replace(old, new)


def minjson(name):
    return json.dumps(json.loads((ROOT / "profiles" / name).read_text()), separators=(",", ":"))


raw = (STOCK / "application.zip").read_bytes()
if hashlib.md5(raw).hexdigest() != STOCK_SHA:
    raise SystemExit("unexpected stock application.zip")
with zipfile.ZipFile(STOCK / "application.zip") as z:
    files = {i.filename: z.read(i) for i in z.infolist() if not i.is_dir()}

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

OUT.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(OUT / "application.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for name in sorted(files):
        info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        z.writestr(info, files[name])
(OUT / "manifest.webapp").write_bytes(files["manifest.webapp"])
print(hashlib.md5((OUT / "application.zip").read_bytes()).hexdigest(), OUT / "application.zip")
