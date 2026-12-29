#!/usr/bin/env python3
"""Add or remove the keyboard's audio-capture permission in a copy of the phone's
permissions.sqlite. b2g fills that file from the manifests only at a system update,
so a permission added to ours later has to be put in by hand.

  permission.py add|remove permissions.sqlite
"""
import sqlite3, sys

ORIGIN = "app://keyboard.gaiamobile.org"
NEW = "audio-capture"


def main(action, path):
    db = sqlite3.connect(path)
    if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
        sys.exit("permissions database is damaged")
    tables = [t for (t,) in db.execute("SELECT name FROM sqlite_master WHERE type='table'") if t in ("moz_perms", "moz_hosts")]
    done = False
    for t in tables:
        cols = [c[1] for c in db.execute("PRAGMA table_info(%s)" % t)]
        if "origin" not in cols:
            continue
        # The keyboard's own rows: app://keyboard.gaiamobile.org^appId=1015
        mine = "(origin = '%s' OR origin LIKE '%s^%%')" % (ORIGIN, ORIGIN)
        rows = db.execute("SELECT %s FROM %s WHERE %s AND type = 'input' AND permission = 1" % (",".join(cols), t, mine)).fetchall()
        if len(rows) != 1:
            continue
        db.execute("DELETE FROM %s WHERE %s AND type = ?" % (t, mine), (NEW,))
        if action == "add":
            row = dict(zip(cols, rows[0]), type=NEW)
            row.pop("id", None)
            db.execute("INSERT INTO %s (%s) VALUES (%s)" % (t, ",".join(row), ",".join("?" * len(row))), list(row.values()))
        done = True
    if not done:
        sys.exit("the keyboard's permissions weren't found: nothing changed")
    db.commit()
    db.close()


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in ("add", "remove"):
        sys.exit(__doc__)
    main(*sys.argv[1:])
