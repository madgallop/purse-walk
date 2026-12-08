#!/usr/bin/env python3
"""Build walks.json, the list of walks the site shows.

Each person has a folder in data/ (data/madeleine, data/amy, ...). Friends
get a folder each inside data/friends/ (data/friends/maya, ...). Drop a
walk's two files into the person's folder, with any names:

    the Strava export   (.gpx)
    the purse log       (.csv from the board, e.g. session_004.csv)

This script pairs each GPX with the CSV whose times overlap it most, works out
the summary numbers, and writes walks.json. GitHub runs it on every push; to
run it yourself:  python3 tools/build_walks.py
Standard library only.
"""
import csv
import json
import re
import statistics
from datetime import datetime, timezone
from math import asin, cos, radians, sin, sqrt
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WALKS = ROOT / "data"
MIN_OVERLAP_S = 60          # a GPX and CSV must share at least this much time
MATCH_WINDOW_S = 5          # a reading counts for a GPS point within this many seconds
STRESS_RISE = 10.0          # "stressed" = sweat score 10%+ above your own normal (same as the site and sketch)


def haversine(a, b):
    dlat, dlon = radians(b[0] - a[0]), radians(b[1] - a[1])
    h = sin(dlat / 2) ** 2 + cos(radians(a[0])) * cos(radians(b[0])) * sin(dlon / 2) ** 2
    return 12742000 * asin(sqrt(h))


def parse_time(s):
    return datetime.fromisoformat(s.strip().replace("Z", "+00:00")).timestamp()


def read_gpx(path):
    text = path.read_text(encoding="utf-8", errors="replace")
    pts = []
    for m in re.finditer(r"<trkpt\b([^>]*)>(.*?)</trkpt>", text, re.S):
        attrs, body = m.groups()
        lat = re.search(r'lat="([-\d.]+)"', attrs)
        lon = re.search(r'lon="([-\d.]+)"', attrs)
        tm = re.search(r"<time>([^<]+)</time>", body)
        if lat and lon and tm:
            pts.append((float(lat.group(1)), float(lon.group(1)), parse_time(tm.group(1))))
    if len(pts) < 2:
        return None
    name = re.search(r"<trk>\s*<name>([^<]*)</name>", text) or re.search(r"<name>([^<]*)</name>", text)
    return {"pts": pts, "start": pts[0][2], "end": pts[-1][2],
            "name": (name.group(1).strip() if name else path.stem.replace("_", " "))}


def read_csv(path):
    """Purse logger CSV. Re-times rows logged before the board's clock was set,
    using the sketch's own 'seconds' column (same rule as the website)."""
    with path.open(newline="", encoding="utf-8", errors="replace") as f:
        rows = list(csv.DictReader(f))
    if not rows or "unix_time" not in rows[0]:
        return None
    out = []
    for r in rows:
        try:
            unix = float(r["unix_time"]) if r.get("unix_time") else None
            sec = float(r["seconds"]) if r.get("seconds") else None
        except ValueError:
            continue
        num = lambda k: float(r[k]) if r.get(k) not in (None, "") else None
        out.append({"unix": unix, "sec": sec, "raw": num("raw"), "cond": num("conductance"),
                    "rise": num("rise_pct"), "st": int(float(r.get("stressed") or 0)),
                    "animal": int(float(r["animal"])) if r.get("animal") not in (None, "") else None,
                    "cal": float(r["gsr_cal"]) if r.get("gsr_cal") not in (None, "") else None})
    timed = [r for r in out if r["unix"] is not None and r["sec"] is not None]
    if not timed:
        return None
    tail = sorted(r["unix"] - r["sec"] for r in timed[len(timed) // 2:])
    offset = tail[len(tail) // 2]
    for r in out:
        r["t"] = (r["sec"] + offset) if r["sec"] is not None else r["unix"]
        r["off"] = (r["cond"] == 0) or (r["raw"] is not None and (r["raw"] < 1 or r["raw"] >= 500))
    out = sorted([r for r in out if r["t"] is not None], key=lambda r: r["t"])
    on = 0   # same stressed rule as the website: enter at +10%, leave below +5%
    for r in out:
        if r["off"] or r["rise"] is None:
            r["st"] = 0; continue
        if not on and r["rise"] >= STRESS_RISE: on = 1
        elif on and r["rise"] < STRESS_RISE / 2: on = 0
        r["st"] = on
    return {"rows": out, "start": out[0]["t"], "end": out[-1]["t"]}


def overlap(a, b):
    return max(0.0, min(a["end"], b["end"]) - max(a["start"], b["start"]))


def summarise(gpx, log):
    pts = gpx["pts"]
    dist = sum(haversine(pts[i - 1], pts[i]) for i in range(1, len(pts)))
    lats, lons = [p[0] for p in pts], [p[1] for p in pts]
    s = {"start": datetime.fromtimestamp(gpx["start"], timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
         "duration_s": round(gpx["end"] - gpx["start"]),
         "distance_m": round(dist),
         "bbox": [round(min(lats), 6), round(min(lons), 6), round(max(lats), 6), round(max(lons), 6)],
         "readings": 0, "stressed_pct": None, "avg_rise": None, "pet": None, "gsr_cal": None}
    if log:
        inside = [r for r in log["rows"] if gpx["start"] - MATCH_WINDOW_S <= r["t"] <= gpx["end"] + MATCH_WINDOW_S]
        good = [r for r in inside if not r["off"] and r["rise"] is not None]
        s["readings"] = len(good)
        if good:
            s["stressed_pct"] = round(100 * sum(r["st"] for r in good) / len(good), 1)
            s["avg_rise"] = round(statistics.mean(r["rise"] for r in good), 1)
        pets = [r["animal"] for r in log["rows"] if r["animal"] in (0, 1, 2)]
        s["pet"] = statistics.mode(pets) if pets else None
        cals = [r["cal"] for r in log["rows"] if r["cal"]]
        s["gsr_cal"] = statistics.mode(cals) if cals else None
    return s


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "walk"


FRIENDS = "friends"   # data/friends/<name>/ holds friends' walks, one folder per friend


def people():
    """(folder, group) for every walker: data/<name>/ is "core", data/friends/<name>/ is "friend"."""
    out = []
    for p in sorted(WALKS.iterdir()):
        if not p.is_dir() or p.name.startswith("."):
            continue
        if p.name.lower() == FRIENDS:
            out += [(f, "friend") for f in sorted(p.iterdir()) if f.is_dir() and not f.name.startswith(".")]
        else:
            out.append((p, "core"))
    return out


def main():
    walkers, walks, problems = {}, [], []
    friends_dir = WALKS / FRIENDS
    if friends_dir.is_dir():
        for f in sorted(friends_dir.iterdir()):
            if f.is_file() and f.suffix.lower() in (".gpx", ".csv"):
                problems.append({"who": FRIENDS, "file": f.relative_to(ROOT).as_posix(),
                                 "problem": "friends' files go in a folder named after the friend, e.g. data/friends/maya/"})
    for person, group in people():
        who = slug(person.name)
        if who in walkers:          # a friend with the same name as someone else
            who = f"{who}-friend"
        walkers[who] = {"name": person.name.replace("-", " ").replace("_", " ").title(), "group": group}
        gpxs, csvs = [], []
        for f in sorted(person.rglob("*")):
            rel = f.relative_to(ROOT).as_posix()
            if f.suffix.lower() == ".gpx":
                g = read_gpx(f)
                (gpxs.append((rel, g)) if g else problems.append({"who": who, "file": rel, "problem": "no timed track points"}))
            elif f.suffix.lower() == ".csv":
                c = read_csv(f)
                (csvs.append((rel, c)) if c else problems.append({"who": who, "file": rel, "problem": "not a purse log (needs unix_time and seconds columns)"}))
        # pair GPX <-> CSV by largest time overlap, best pairs first
        pairs = sorted(((overlap(g, c), gi, ci) for gi, (_, g) in enumerate(gpxs) for ci, (_, c) in enumerate(csvs)), reverse=True)
        g_used, c_used, match = set(), set(), {}
        for ov, gi, ci in pairs:
            if ov >= MIN_OVERLAP_S and gi not in g_used and ci not in c_used:
                match[gi] = ci; g_used.add(gi); c_used.add(ci)
        for gi, (grel, g) in enumerate(gpxs):
            crel, c = csvs[match[gi]] if gi in match else (None, None)
            if c is None:
                problems.append({"who": who, "file": grel, "problem": "no purse log overlaps this walk's times; route shown without stress"})
            entry = {"who": who, "name": g["name"], "gpx": grel, "csv": crel}
            entry.update(summarise(g, c))
            try:  # name the walk by its New York date, not the UTC date
                from zoneinfo import ZoneInfo
                day = datetime.fromtimestamp(g["start"], ZoneInfo("America/New_York")).strftime("%Y-%m-%d")
            except Exception:
                day = entry["start"][:10]
            base = f"{who}/{day}-{slug(g['name'])}"
            entry["id"], n = base, 2
            while any(w["id"] == entry["id"] for w in walks):
                entry["id"], n = f"{base}-{n}", n + 1
            walks.append(entry)
        for ci, (crel, _) in enumerate(csvs):
            if ci not in c_used:
                problems.append({"who": who, "file": crel, "problem": "no GPX overlaps this log's times"})
    walks.sort(key=lambda w: w["start"], reverse=True)
    out = {"generated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
           "walkers": walkers, "walks": walks, "problems": problems}
    (ROOT / "walks.json").write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8")
    print(f"walks.json: {len(walks)} walks for {', '.join(walkers) or 'nobody yet'}")
    for p in problems:
        print(f"  note: {p['file']}: {p['problem']}")


if __name__ == "__main__":
    main()
