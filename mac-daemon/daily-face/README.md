# Daily face job (Mac)

Once a day this builds a prompt from the date, season, Montreal weather and the
shape of the calendar (event count and busiest part of the day, never titles),
generates the dial art through the `codex-image` skill on the ChatGPT plan,
archives it, and pushes it to every Chromium clock. The Pis never generate:
only this Mac holds the Codex login.

    npx tsx mac-daemon/daily-face/daily-face.ts [--date YYYY-MM-DD] [--dry-run] [--no-push] [--force]

- Archive: `~/ClaudeCode Projects/SuperClock Daily Faces/<year>/<date>/` holds
  `original.png`, `dial.jpg` (1080, sent to the clocks), `meta.json` (date,
  prompt, style, inputs, generator) and `generate.log`; `index.json` lists every
  day for the later grid and time-lapse.
- Push: `POST <clock>/api/device/daily-face`, admin bearer token if the clock
  has one. Each Pi keeps the last 7 days and serves the newest; a failed run or
  a Mac that is off leaves the last good face up, marked "art from <date>".
- Config (optional): `~/.config/superclock/daily-face.json`, or the file
  `DAILY_FACE_CONFIG` names: `place`, `latitude`, `longitude`, `clocks`,
  `calendarFrom` (null to skip the calendar), `archiveDir`, `token`.
- Cost: one image a day, about 20k to 28k plan tokens and 1.5 minutes.

## Schedule

`install.sh` loads a LaunchAgent that runs at 04:30 and retries at 05:30,
06:30, 07:30 and 12:30; a retry regenerates nothing and only pushes to clocks
that lack the day. Run it from the main checkout, never from a
`.claude/worktrees/` path (the agent would point at a folder that gets
deleted). `uninstall.sh` removes it and leaves the archive.
