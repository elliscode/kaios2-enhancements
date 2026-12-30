#!/bin/bash
# Put a built app on a rooted KaiOS 2 phone over adb. /system is never written.
# The app is the keyboard, or the home screen with "launcher" added to the line.
#
#   tools/phone.sh status   [launcher]   which package is in use
#   tools/phone.sh try      [launcher]   test the build until the next reboot (bind mount)
#   tools/phone.sh untry    [launcher]   undo "try" now
#   tools/phone.sh install  [launcher]   keep it: copy to /data and point the app registry there
#   tools/phone.sh rollback [launcher]   point the registry back at the stock package
#
# All but "status" restart the phone's interface (b2g), not the phone itself.
set -euo pipefail
cd "$(dirname "$0")/.."
NAME=${2:-keyboard}
case "$NAME" in
keyboard) STOCK_MD5=b9955d244b1218acd263cf2a29d19b81 ;;
launcher) STOCK_MD5=f7a9c190f8a52289d0798f6d62c90585 ;;
*) echo "error: unknown app: $NAME" >&2; exit 1 ;;
esac
APP=$NAME.gaiamobile.org
SYS=/system/b2g/webapps
DATA=/data/local/webapps
REG=$DATA/webapps.json
SAVED=/data/local/kaios2-enhancements      # the registry as it was before the first install
ZIP=build/$NAME/application.zip
TRY=$SAVED/try-$NAME.zip
TMP=$(mktemp -d)
STOPPED=
# Whatever goes wrong, never leave the phone without its interface.
trap 'rm -rf "$TMP"; [ -z "$STOPPED" ] || adb shell "start b2g"' EXIT

sh_() { adb shell "$1" | tr -d '\r'; }     # this adb shell has no exit status: check output
die() { echo "error: $*" >&2; exit 1; }
md5_() { sh_ "md5sum $1" | cut -d' ' -f1; }
local_md5() { md5 -q "$1"; }
same_firmware() { # the build is a patched copy of this exact stock package
  mounted || [ "$(md5_ "$SYS/$APP/application.zip")" = "$STOCK_MD5" ] || die "this phone has a different stock $NAME"
}
mounted() { [ -n "$(sh_ "grep $SYS/$APP/application.zip /proc/mounts")" ]; }
b2g_stop() { STOPPED=1; sh_ "stop b2g"; sleep 3; [ "$(sh_ 'getprop init.svc.b2g')" = stopped ] || die "b2g did not stop"; }
b2g_start() { sh_ "start b2g"; STOPPED=; echo "b2g restarting"; }
push_checked() { # local remote
  adb push "$1" "$2" >/dev/null; [ "$(md5_ "$2")" = "$(local_md5 "$1")" ] || die "bad copy: $2"
}
registry() { # basePath: rewrites this app's entry only. b2g must be stopped.
  adb pull "$REG" "$TMP/old.json" >/dev/null
  python3 - "$TMP/old.json" "$TMP/new.json" "$APP" "$1" <<'PY'
import json, sys
old, new, app, base = sys.argv[1:]
d = json.load(open(old, encoding="utf-8"))
assert len(d) > 20 and d[app]["localId"], "unexpected registry"
d[app]["basePath"] = base
json.dump(d, open(new, "w", encoding="utf-8"), indent=2, ensure_ascii=False)
PY
  push_checked "$TMP/new.json" "$REG.new"
  sh_ "chown root:root $REG.new; chmod 600 $REG.new; chcon u:object_r:b2g_data_file:s0 $REG.new; mv $REG.new $REG"
  [ "$(md5_ "$REG")" = "$(local_md5 "$TMP/new.json")" ] || die "registry not replaced"
}
PERMS=/data/local/permissions.sqlite
permission() { # add|remove the microphone permission. b2g must be stopped.
  [ "$NAME" = keyboard ] || return 0
  local f
  for f in journal wal; do [ -z "$(sh_ "ls $PERMS-$f 2>/dev/null")" ] || die "$PERMS-$f exists: b2g didn't close the database"; done
  adb pull "$PERMS" "$TMP/perms" >/dev/null
  cp "$TMP/perms" "$TMP/perms.old"
  python3 tools/permission.py "$1" "$TMP/perms"
  cmp -s "$TMP/perms" "$TMP/perms.old" && return
  sh_ "[ -f $SAVED/permissions.sqlite.stock ] || cp -p $PERMS $SAVED/permissions.sqlite.stock"
  push_checked "$TMP/perms" "$SAVED/perms.new"
  sh_ "cat $SAVED/perms.new > $PERMS; rm $SAVED/perms.new" # keeps the file's owner, mode and label
  [ "$(md5_ "$PERMS")" = "$(local_md5 "$TMP/perms")" ] || die "permissions not written; the original is $SAVED/permissions.sqlite.stock"
}

case "$(sh_ id)" in uid=0*) ;; *) die "adb is not root on this phone" ;; esac
[ "$(sh_ 'getprop ro.product.model')" = 4052R ] || die "not an Alcatel 4052R"

case "${1:-}" in
status)
  mounted && echo "try: bind mount active" || true
  adb pull "$REG" "$TMP/r.json" >/dev/null
  base=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['$APP']['basePath'])" "$TMP/r.json")
  sum=$(md5_ "$base/$APP/application.zip")
  echo "registry: $base/$APP"
  [ "$sum" = "$STOCK_MD5" ] && echo "package: stock" || echo "package: patched ($sum)"
  ;;
try)
  mounted && die "already trying one: run untry first"
  same_firmware
  sh_ "mkdir -p $SAVED"
  push_checked "$ZIP" "$TRY"
  sh_ "chmod 644 $TRY; chcon u:object_r:system_file:s0 $TRY"
  b2g_stop
  sh_ "mount -o bind $TRY $SYS/$APP/application.zip"
  mounted && echo "bind mount active until reboot" || echo "bind mount FAILED; stock stays"
  b2g_start
  ;;
untry)
  b2g_stop; sh_ "umount $SYS/$APP/application.zip"; b2g_start
  mounted && die "still mounted: reboot the phone" || echo "the package from before is back"
  ;;
install)
  D=$DATA/$APP
  same_firmware
  sh_ "mkdir -p $SAVED $D.new; chmod 700 $D.new"
  push_checked "$ZIP" "$D.new/application.zip"
  push_checked build/$NAME/manifest.webapp "$D.new/manifest.webapp"
  sh_ "chown -R root:root $D.new; chmod 600 $D.new/application.zip $D.new/manifest.webapp; chcon -R u:object_r:b2g_data_file:s0 $D.new"
  b2g_stop
  mounted && sh_ "umount $SYS/$APP/application.zip"
  sh_ "[ -f $SAVED/webapps.json.stock ] || cp -p $REG $SAVED/webapps.json.stock"
  sh_ "rm -rf $D; mv $D.new $D"
  if [ "$(md5_ "$D/application.zip")" != "$(local_md5 "$ZIP")" ]; then die "package not in place; registry unchanged"; fi
  registry "$DATA"
  permission add
  sh_ "rm -f $TRY; sync"
  b2g_start
  ;;
rollback)
  [ "$(md5_ "$SYS/$APP/application.zip")" = "$STOCK_MD5" ] || die "stock package is not what it should be"
  b2g_stop; registry "$SYS"; permission remove; sh_ "rm -rf $DATA/$APP; sync"; b2g_start
  ;;
*) sed -n '2,11p' "$0"; exit 1 ;;
esac
