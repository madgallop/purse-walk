# PURSE data logger (runs on the Linux side of the Arduino UNO Q)
#
# The sketch sends one reading per second. This program saves each wearing
# session to its own file:  data/session_001.csv, session_002.csv, ...
# It also keeps data/sessions_index.csv with one line per session.
#
# Columns in each session file:
#   unix_time      real time (seconds since 1970, UTC) - use this to match
#                  readings to a phone GPS track. Only correct once the board
#                  has the time from the internet (phone hotspot).
#   clock_time     the same time, human-readable, in LOCAL time (see TIMEZONE)
#   seconds        seconds since the animal first appeared (time zero)
#   raw            raw sensor reading, 0-1023 scale (higher = calmer/drier)
#   conductance    live skin conductance in microsiemens (higher = more aroused)
#   baseline       your slowly drifting baseline conductance
#   rise_pct       how far conductance is above baseline, in percent
#   stressed       1 if the animal was in its "stressed" behavior, else 0
#   animal         0 = bunny, 1 = turtle, 2 = gerbil
#   gsr_cal        the sensor setting (GSR_CAL in the sketch) used for this walk
#   stressed       uses the sweat-score rule: 10%+ above your normal (sketch v2)
#
# CLOCK FIX: the board has no battery clock. Right after power-up it shows the
# time it was last switched off, until Wi-Fi gives it the real time (this can
# take a minute or two). When the clock suddenly jumps to the real time, this
# program goes back and corrects the times of the rows it already saved.

import csv
import os
import time
from datetime import datetime, timezone
from pathlib import Path

from arduino.app_utils import App, Bridge

# Time zone for the clock_time column (unix_time is always UTC).
TIMEZONE = "America/New_York"
try:
    from zoneinfo import ZoneInfo
    LOCAL_TZ = ZoneInfo(TIMEZONE)
    TZ_NOTE = TIMEZONE
except Exception:                       # no time zone data on the board
    LOCAL_TZ = timezone.utc
    TZ_NOTE = "UTC (time zone data not found)"

# The App's folder is shared with the board's normal file system, so files
# saved in <app folder>/data can be copied off later.
DATA_DIR = Path(__file__).resolve().parent.parent / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

HEADER = ["unix_time", "clock_time", "seconds", "raw", "conductance",
          "baseline", "rise_pct", "stressed", "animal", "gsr_cal"]
INDEX_HEADER = ["session", "file", "board_clock_at_start", "note"]

# If the board's clock says it is earlier than this, it never got the real
# time from the internet, so the time columns are left blank instead of wrong.
CLOCK_OK_AFTER = datetime(2026, 1, 1, tzinfo=timezone.utc).timestamp()

# A clock that moves more than this many seconds differently from the sketch's
# own timer is treated as a clock jump (the board just got the real time).
JUMP_SECONDS = 5.0

_file = None
_writer = None
_path = None
_last_ms = None
_last_now = None
_buf = []            # rows of this session: [t_ms, raw, g_fast, g_base, rise, stressed, animal, unix_or_None, gsr_cal]
_session_no = 0


def _clock_ok(ts):
    return ts > CLOCK_OK_AFTER


def _local_text(ts):
    return datetime.fromtimestamp(ts, LOCAL_TZ).strftime("%Y-%m-%d %H:%M:%S")


def _row(e):
    t_ms, raw, g_fast, g_base, rise, stressed, animal, unix, gsr_cal = e
    return [
        round(unix, 1) if unix is not None else "",
        _local_text(unix) if unix is not None else "",
        round(t_ms / 1000.0, 1),
        round(raw / 10.0, 1),
        round(g_fast / 100.0, 2),
        round(g_base / 100.0, 2),
        round(rise / 10.0, 1),
        stressed,
        animal,
        gsr_cal if gsr_cal is not None else "",
    ]


def _next_session_number():
    numbers = []
    for f in DATA_DIR.glob("session_*.csv"):
        try:
            numbers.append(int(f.stem.split("_")[1]))
        except (IndexError, ValueError):
            pass
    return (max(numbers) + 1) if numbers else 1


def _save_to_disk():
    _file.flush()
    os.fsync(_file.fileno())


def _start_session():
    """Open a fresh file. Called for the first reading and whenever the
    sketch restarts (its clock jumps back to zero)."""
    global _file, _writer, _path, _session_no, _buf, _last_now
    if _file is not None:
        _file.close()
    _session_no = _next_session_number()
    name = f"session_{_session_no:03d}.csv"
    _path = DATA_DIR / name
    _file = open(_path, "w", newline="")
    _writer = csv.writer(_file)
    _writer.writerow(HEADER)
    _save_to_disk()
    _buf = []
    _last_now = None

    # Index line. The time written here is what the board's clock said at the
    # start, which is wrong if Wi-Fi hadn't given it the real time yet.
    now = time.time()
    note = "" if _clock_ok(now) else "CLOCK NOT SET AT START - times fixed later if Wi-Fi connects"
    index_path = DATA_DIR / "sessions_index.csv"
    new_index = not index_path.exists()
    with open(index_path, "a", newline="") as idx:
        w = csv.writer(idx)
        if new_index:
            w.writerow(INDEX_HEADER)
        w.writerow([_session_no, name,
                    _local_text(now) if _clock_ok(now) else "", note])
        idx.flush()
        os.fsync(idx.fileno())
    print(f"Started {name}", flush=True)


def _rewrite_file():
    """Rewrite the whole session file from memory (used after a clock fix)."""
    global _file, _writer
    _file.close()
    tmp = _path.with_suffix(".tmp")
    with open(tmp, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(HEADER)
        for e in _buf:
            w.writerow(_row(e))
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, _path)
    _file = open(_path, "a", newline="")
    _writer = csv.writer(_file)


def record(t_ms: int, raw: int, g_fast: int, g_base: int, rise: int,
           stressed: int, animal: int, gsr_cal: int = None):
    """Called by the sketch once per second."""
    global _last_ms, _last_now
    try:
        if _file is None or (_last_ms is not None and t_ms < _last_ms):
            _start_session()
        now = time.time()

        # Did the board clock just jump to the real time (or from blank to real)?
        jumped = False
        if _last_now is not None:
            board_dt = (t_ms - _last_ms) / 1000.0
            if abs((now - _last_now) - board_dt) > JUMP_SECONDS:
                jumped = True

        unix = now if _clock_ok(now) else None
        _buf.append([t_ms, raw, g_fast, g_base, rise, stressed, animal, unix, gsr_cal])

        if jumped and unix is not None:
            # Re-time every earlier row of this session from this reliable moment.
            for e in _buf[:-1]:
                e[7] = now - (t_ms - e[0]) / 1000.0
            _rewrite_file()
            print(f"Clock corrected: earlier rows of session_{_session_no:03d} re-timed", flush=True)
        else:
            _writer.writerow(_row(_buf[-1]))
            _save_to_disk()             # written to storage every reading

        _last_ms, _last_now = t_ms, now
    except Exception as e:              # never crash the logger mid-walk
        print("Logging problem:", e, flush=True)


Bridge.provide("record", record)
print("PURSE logger ready. Saving to", DATA_DIR, flush=True)
print("Board clock:", _local_text(time.time()), TZ_NOTE,
      "(OK)" if _clock_ok(time.time()) else "(NOT SET - connect to phone hotspot)",
      flush=True)


def loop():
    time.sleep(1)


App.run(user_loop=loop)
