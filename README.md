# PURSE: walk, replayed with a pulse

A purse with a Grove GSR (skin conductance) sensor and an Arduino UNO Q. While you walk, an animal on the purse's LCD reacts to your stress, and a logger saves one reading per second. This site replays a walk: a dot follows the Strava route while the line behind it is painted by the stress reading at that second.

**Live site:** open `index.html` in a browser, or turn on GitHub Pages (see below).

## What's here

| Path | What it is |
| --- | --- |
| `index.html` | The whole site: route map, playback, stress chart. Today's Afternoon Walk (Dec 1, 2026) is built in. |
| `data/walk.gpx` | Strava export of that walk |
| `data/stress.csv` | Purse logger session for that walk |
| `arduino/sketch/sketch.ino` | Runs on the board: reads the sensor, animates the bunny/turtle/gerbil, sends readings to the logger |
| `arduino/python/main.py` | Runs on the UNO Q's Linux side: saves each session to `data/session_XXX.csv` with real clock time |

## Showing a different walk

1. Record the walk on Strava with the purse on. Connect the board to a phone hotspot so it knows the real time.
2. On Strava, open the activity → ⋯ → **Export GPX**.
3. Copy that walk's `session_XXX.csv` off the board.
4. Open the site and drag both files onto the page (or use the **Load GPX** / **Load stress CSV** buttons).

The page matches readings to the route using `unix_time`. Rows logged before the board's clock was set are re-timed from the `seconds` column, and readings with fingers off the pads are drawn grey. If things still look shifted, nudge **Sensor offset**.

To make a new walk the one that loads by default, ask Claude (or edit the data block near the end of `index.html`).

## Putting it online with GitHub Pages

1. Create a new repository on GitHub and upload everything in this folder (or `git push` it).
2. In the repo: **Settings → Pages → Build and deployment → Deploy from a branch**, pick `main` and `/ (root)`, and save.
3. After a minute the site is at `https://<your-username>.github.io/<repo-name>/`.
