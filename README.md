# KaiOS 2 Enhancements (Alcatel 4052R)

A patched build of the stock keyboard, ported from `kaios3-enhancements`:
debounce, prediction rules, emoji, shortcuts, copy and paste, and voice typing.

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
- The settings page has only keyboard settings.
- Shortcuts start empty.
- The voice server must allow the origin `app://keyboard.gaiamobile.org`
  (`VOICE_ORIGINS` on the author's server).

## Build and install

Needs a rooted `adb shell`, and the phone's stock keyboard in
`vendor/stock/keyboard.gaiamobile.org/` (not in the repo: it's KaiOS's code,
and so is most of `build/`).

```sh
python3 tools/build.py
node --test tools/test_keyboard.mjs
node tools/test_browser.mjs    # needs Chrome
tools/phone.sh try        # test it; a reboot undoes it
tools/phone.sh install    # keep it
tools/phone.sh status
tools/phone.sh rollback   # back to stock
```

`try` leaves out the microphone permission and the settings page, which come
with `install`. Root is lost at a reboot; the installed keyboard isn't.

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
