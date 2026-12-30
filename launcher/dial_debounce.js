/* dial_debounce.js: the keyboard's same-key cooldown, for the dialer.
 *
 * The dialer is part of the home screen app (Launcher) and its number field is
 * x-inputmode="native", so its keys never reach the keyboard or its debounce.
 *
 * tools/build.py puts this in front of the Launcher's dist/app.bundle.js, and
 * makes DialerInput.onKeyDown call __dialBounce(key, event.timeStamp) before a
 * digit, #, * or + goes in. True = a bounce, drop it: the same key, pressed less
 * than the cooldown after its last kept press.
 *
 * The first digit is typed on the home screen, which opens the dialer when the
 * key is let go and passes on no event. It is always kept (the field was just
 * emptied for it), and counts from its real key press, noted by the listener
 * below. Only event times are compared, never another clock: Gecko 48 may count
 * them from a different start than performance.now().
 *
 * The cooldown is the system setting dialer.debounce.cooldown (ms, 0 = off),
 * written by the keyboard's settings page. Without it: 125 ms.
 *
 * It logs with dump(): this app's console.log doesn't reach logcat.
 *
 * Nothing here may throw: this is the home screen. On any error the key is kept.
 */
(function (root) {
  "use strict";
  try {
    var SETTING = "dialer.debounce.cooldown", DEFAULT = 125, MAX = 1000;
    var cooldown = DEFAULT, pressed = {}, kept = {};

    root.addEventListener("keydown", function (e) { pressed[e.key] = e.timeStamp; }, true);

    root.__dialBounce = function (key, time) {
      try {
        if (time === undefined) time = pressed[key]; // the first digit
        else if (time - kept[key] >= 0 && time - kept[key] < cooldown && time > 0) {
          dump("[ldebounce] drop " + key + " " + Math.round(time - kept[key]) + "ms\n");
          return true;
        }
        kept[key] = time;
      } catch (e) {}
      return false;
    };

    SettingsListener.observe(SETTING, DEFAULT, function (v) {
      cooldown = typeof v === "number" && v >= 0 && v <= MAX ? v : DEFAULT;
    });
  } catch (e) {}
})(window);
