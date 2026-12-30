# KaiOS 2 Enhancements (Alcatel 4052R)

A patched build of the stock keyboard, ported from `kaios3-enhancements`:
debounce, prediction rules, emoji, shortcuts, copy and paste, and voice typing.
Plus an optional patch to the home screen: the same debounce in the dialer, and
your own arrow keys, right soft key and side menu.

## Features

### Typing

- **Debounce:** a repeat of the same key within 125 ms is dropped (500 ms for
  Select), with optional gap rules.
- **Prediction rules:** your words first in predictive mode.
- A pink suggestion bar shows the patched build is running.

<p>
  <picture><img src="docs/screenshots/typing.png" alt="A sentence typed in predictive mode, with the pink suggestion bar"></picture>
</p>

### Emoji and emoji search

Press `*`, then the left soft key, for 24 common emoji and your recent ones. The
right soft key goes on to search: type a name with 2-9.

<p>
  <picture><img src="docs/screenshots/emoji.png" alt="Emoji panel with recent emoji in the top row"></picture>
  <picture><img src="docs/screenshots/emoji-search.png" alt="Emoji search results for the word heart"></picture>
</p>

### Shortcuts

Your saved texts are one page after emoji search. Keys 1-9, `*`, 0 and `#` insert
them. Write them in the settings.

<p>
  <picture><img src="docs/screenshots/shortcuts.png" alt="Shortcuts page with two sample texts"></picture>
</p>

### Copy and paste

Hold `*` for 1 second in a text field.

<p>
  <picture><img src="docs/screenshots/copy-menu.png" alt="Copy and paste menu"></picture>
  <picture><img src="docs/screenshots/select-text.png" alt="Selecting one word to copy or cut"></picture>
  <picture><img src="docs/screenshots/pasted.png" alt="The copied word pasted at the end of the note"></picture>
</p>

### Voice typing

Press Call in a text field. It needs a login first, on the settings page.

<p>
  <picture><img src="docs/screenshots/voice-typing.png" alt="Voice typing asking for a login first"></picture>
</p>

### Dialer debounce

A bouncing key can't enter a digit twice in the dialer either. The dialer is part
of the home screen app and its keys never reach the keyboard, so this is a
separate package (`launcher` below). It uses the keyboard's 123 cooldown, 125 ms
until you change it.

<p>
  <picture><img src="docs/screenshots/dialer.png" alt="A number typed in the dialer"></picture>
</p>

### Home screen keys and side menu

In the settings, on the Home tab (needs the `launcher` package):

- **Arrow keys:** each one can open an app, a web page, the side menu, quick
  settings or Notices, or do nothing.
- **Right soft key** (stock: Contacts): the same choices except Notices, where
  this key means Clear all. Its label changes too.
- **Side menu** (stock: the Left key): pick its apps, up to 5. The stock menu
  takes its apps out of All apps; your own list doesn't, so nothing goes missing.

Changes apply right away. **All stock**, then Save, undoes them.

<p>
  <picture><img src="docs/screenshots/home-screen.png" alt="Home screen with Camera on the right soft key"></picture>
  <picture><img src="docs/screenshots/side-menu.png" alt="Side menu with five chosen apps: Camera, Clock, Maps, Store and Settings"></picture>
  <picture><img src="docs/screenshots/settings-home-keys.png" alt="Home tab: what the arrow keys and the right soft key open"></picture>
  <picture><img src="docs/screenshots/settings-home-pick.png" alt="Choosing an app from the list"></picture>
  <picture><img src="docs/screenshots/settings-side-menu.png" alt="Home tab: the apps in the side menu"></picture>
</p>

### Settings

Hold `*` in a text field, then Keyboard settings. The right soft key goes to the
next tab, the left one saves.

<p>
  <picture><img src="docs/screenshots/settings-typing.png" alt="Typing settings: debounce times"></picture>
  <picture><img src="docs/screenshots/settings-rules.png" alt="Prediction rules settings"></picture>
  <picture><img src="docs/screenshots/settings-shortcuts.png" alt="Shortcuts settings with two sample texts saved"></picture>
  <picture><img src="docs/screenshots/settings-voice.png" alt="Voice typing login settings"></picture>
</p>

## Different from KaiOS 3

- The left soft key on the symbols panel was "Previous"; it is now emoji.
- Copy and paste needs no patched System app. The clipboard is the keyboard's
  own and is forgotten at a restart. Copying text that isn't in a text field
  isn't possible (on KaiOS 3 the System app does that).
- The settings page has only keyboard and home screen settings.
- Shortcuts start empty.
- Not needed here: the volume keys already do nothing with the lid closed, the
  sent-message sound is already in Settings, and the call screen fix is for a
  service KaiOS 2 doesn't have.
- The voice server must allow the origin `app://keyboard.gaiamobile.org`
  (`VOICE_ORIGINS` on the author's server).

## Known problem: the KaiStore never loads

The stock Store (2.4.5) stays on "Loading..." forever, with or without a SIM.
Nothing here changes that; this is what was found on 2026-12-29.

**Cause:** the Store sends the phone's model code (CURef), `4052R-EAAQUS3-R`, and
KaiOS's server refuses it. `GET https://api.kaiostech.com/v3.0/apps` answers:

```json
{"code":400,"id":"invalid_parameter_value","cause":"Invalid CURef provided."}
```

The Store's request code only handles a 401. Any other error is dropped, so there
is no message and nothing in `logcat`. WiFi, the clock, TLS and the login token
are all fine. Why the code is refused isn't known.

**What was tried, then removed:**

- A patched Store sending `4044O-2BAQUS1-R`, the code in the phone's default
  settings (`deviceinfo.cu` in `/system/b2g/defaults/settings.json`). The server
  accepted it, and the Store showed its 1,748 apps after about 25 seconds.
- Installing Wikipedia from it still failed with an install error. The Store only
  shows the list; Gecko's installer (`Webapps.jsm`) does the download and sends
  the code itself, in a `Kai-Device-Info` header. That is the likely reason, not
  a confirmed one.

**Not tried:** changing the code for the whole phone. Gecko reads it from the pref
`device.commercial.ref` in `/data/b2g/mozilla/*.default/prefs.js` (edit it only
while b2g is stopped). KaiOS's other services, ads and analytics would then see
the other model too.

**To see the Store's errors:** b2g hides certified apps from the debugger. Stop
b2g, add `user_pref("devtools.debugger.forbid-certified-apps", false);` to
`prefs.js`, start b2g, and remove the line the same way afterwards. The stock
Store runs from `/data/local/webapps/kaios-plus.kaiostech.com/`, not `/system`,
so `tools/phone.sh rollback` as written would delete it: don't add it there as is.

## Build and install

Needs a rooted `adb shell`, and the phone's stock keyboard in
`vendor/stock/keyboard.gaiamobile.org/` (not in the repo: it's KaiOS's code,
and so is most of `build/`). The home screen is optional; its stock package goes
in `vendor/stock/launcher.gaiamobile.org/`:

```sh
mkdir -p vendor/stock/launcher.gaiamobile.org
adb pull /system/b2g/webapps/launcher.gaiamobile.org/application.zip vendor/stock/launcher.gaiamobile.org/
```

```sh
python3 tools/build.py
node --test tools/test_keyboard.mjs
node tools/test_browser.mjs    # needs Chrome
node --test tools/test_launcher.mjs
tools/phone.sh try        # test it; a reboot undoes it
tools/phone.sh install    # keep it
tools/phone.sh status
tools/phone.sh rollback   # back to stock
```

`try` leaves out the microphone permission and the settings page, which come
with `install`. Root is lost at a reboot; the installed keyboard isn't.

Add `launcher` to any `phone.sh` line for the home screen
(`tools/phone.sh try launcher`). Always `try` that one first: if an installed
home screen doesn't start, `rollback launcher` needs root again. In the dialer,
type a number with a real double digit; `adb logcat | grep ldebounce` shows what
was dropped.

`profiles/` has the defaults. What you save on the settings page wins over them.

## How it works

- `/system` is never written. The package goes in
  `/data/local/webapps/keyboard.gaiamobile.org/`, and the keyboard's `basePath`
  in `/data/local/webapps/webapps.json` points there. b2g keeps that registry in
  memory and writes it back, so it is only edited while b2g is stopped.
- The registry from before the first install is kept on the phone in
  `/data/local/kaios2-enhancements/webapps.json.stock`.
- `install` also adds `audio-capture` (voice typing) to the keyboard's rows in
  `/data/local/permissions.sqlite`; b2g only reads it from the manifest at a
  system update.
- Symbols, T9Mode and Keypad each listen for keys on the input context.
  `app/js/key_layers.js` listens ahead of all three and offers each key to
  debounce, voice typing and copy/paste first.
- `launcher/dial_debounce.js` goes in front of the home screen's
  `dist/app.bundle.js`, with one edit in the dialer's key handler. The settings
  page passes it the 123 cooldown in the system setting
  `dialer.debounce.cooldown` (0 when debounce is off).
- `launcher/home_keys.js` goes in there too. The Home tab writes the system
  settings `homekey.action.*` and `homekey.sidemenu`; the home screen publishes
  the apps to choose from in `homekey.apps`.
- The manifest's `launch_path` is the settings page. The keyboard itself is
  loaded from the manifest's `inputs`.
- Certified apps can't use inline styles or scripts: CSS goes in
  `app/append/style/keyboard.css`.
- `app/js/emoji_data.js` has only what the phone's font (OpenMoji) can draw.
  In the emoji panel that font is named first, or the text font draws a black ❤.
  In a text field the app picks the font, so a few can still look black there.
- The phone runs Gecko 48: no `async`/`await` or object spread in `app/js`.
- To inject keys with `sendevent`: Backspace is on `/dev/input/event1`, the
  rest of the keypad on `/dev/input/event0`.
