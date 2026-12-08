# PURSE: personal stress maps of the city

A purse with a Grove GSR (skin conductance) sensor and an Arduino UNO Q. While you walk, a pixel pet on the purse's LCD reacts to your stress and a logger saves one reading per second. This site keeps an archive of everyone's walks and maps where in the city each person's stress went up.

**Live site:** https://madgallop.github.io/purse-walk/

## Pages

| Page | What it shows |
| --- | --- |
| `index.html` | Home: one card per person with their stats and latest walks |
| `walker.html?who=madeleine` | One person's stress map, with three views: **Each walk**, **All routes** overlaid, **Hotspots** (average stress per ~30 m square). Only that person's walks, never mixed with anyone else's. |
| `walk.html?id=…` | Replay of one walk: the pet walks the route while the line fills in by stress |

## How stress is measured

- **Sweat score** = skin conductance in microsiemens (µS). The sensor passes a tiny current through your skin; sweat carries it, so higher = sweatier. The raw 0–1023 number is only a needle position: it depends on the sensor's screw setting and isn't evenly spaced, so nothing uses it for decisions any more.
- **Colours** show how far your sweat score is above or below **your own** recent normal (a one-minute moving average), in %.
- **Stressed** = sweat score **10%+ above your own normal**, ending once it drops back below +5%. One rule for everyone. The website applies it to every walk (old ones included) and the sketch uses it for the pet.
- The animal is picked from your resting sweat score at calibration: over 20 µS gerbil, under 8 µS turtle, otherwise bunny.

## Sensor setting (`GSR_CAL`)

`GSR_CAL` in the sketch must equal the raw reading with **no fingers on the pads**. Re-measure it (and update the sketch) whenever anyone turns the small screw on the GSR board. The logger saves it in every walk's `gsr_cal` column.

| Walks | GSR_CAL |
| --- | --- |
| Dec 1, 2026 and before (old screw setting) | 600 |
| Dec 2 – Dec 7, 2026 | 544 |
| Dec 8, 2026 onwards | 653 |

## Adding a walk

1. Walk with the purse on and record on Strava. Connect the board to your phone hotspot so it knows the real time.
2. On Strava, open the activity → ⋯ → **Export GPX**. Copy that walk's `session_XXX.csv` off the board.
3. On GitHub, go to your folder (`data/madeleine/` or `data/amy/`) → **Add file → Upload files**, drop both files in, and click **Commit changes**.
4. Wait a minute or two. GitHub runs `tools/build_walks.py`, which pairs each GPX with the CSV whose times overlap it, writes `walks.json`, and republishes the site.

File names don't matter: pairing is by time. A GPX with no matching log still shows as a grey route. Anything that couldn't be paired is listed under `problems` in `walks.json`.

**A new person?** Make a folder `data/<name>/` with their files. They get their own page automatically.

## One-time GitHub setup

Repo **Settings → Pages → Build and deployment → Source: GitHub Actions**. The workflow in `.github/workflows/deploy.yml` then builds and publishes on every push. Check the **Actions** tab if a walk doesn't show up.

## Working on it locally

The pages load `walks.json` and the walk files with `fetch`, which browsers block for files opened straight from disk. Run a tiny local server instead:

```bash
python3 tools/build_walks.py      # refresh walks.json after adding files
python3 -m http.server 8000       # then open http://localhost:8000
```

## Files

| Path | What it is |
| --- | --- |
| `assets/purse.js`, `assets/purse.css` | Shared code and styles: file parsing, stress colours, the LCD pets, the pink map |
| `tools/build_walks.py` | Pairs GPX + CSV files and writes `walks.json` (standard-library Python) |
| `data/<person>/` | Each person's GPX and CSV files |
| `arduino/sketch/sketch.ino` | Runs on the board: reads the sensor, animates the bunny/turtle/gerbil, sends readings to the logger |
| `arduino/python/main.py` | Runs on the UNO Q's Linux side: saves each session to `data/session_XXX.csv` with real clock time and the sensor setting |

Maps: tiles © Esri; data © OpenStreetMap contributors.
