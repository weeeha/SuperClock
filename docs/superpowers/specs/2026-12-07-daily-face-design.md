# Daily face: design (phase 1, still image)

Approved by Nick 2026-12-07 ("Yes, build it"), relayed by the controller session. Draft: `docs/drafts/daily-face/`.

## Intent
Entry for the Design category of Runway's AI Festival 2027 (deadline 2027-04-05). The judging asks for AI-generated content; SuperClock's faces are all code-drawn. A face whose dial art is generated fresh each day, from the day itself, closes that gap, and an archive of 100+ daily faces by the deadline feeds a case-study grid or time-lapse.

## Goals
- One new face, `daily`: today's generated art behind code-drawn hour marks and hands. AI makes the art, code keeps the time.
- One daily job that builds a prompt from the day, generates, archives, and pushes the image to the fleet.
- Fail safe: a failed or missing generation changes nothing on the clock; the last good image stays.
- An archive of every day: image, date, prompt, inputs.

## Non-goals
- Runway loops (phase 2). Not designed out: the archive day folder and the pushed metadata carry an optional `loop` field; the face will play a video when one is present.
- The LVGL `slow` clock.
- Admin UI for the archive.

## Anti-goals
- Art that makes the time hard to read. Hands and marks carry a dark halo and the centre has a soft scrim, whatever the image.
- Showing a stale or placeholder image as if it were today's without a tell. A clock that never received art says "no art yet".
- Calendar event titles leaving the house: the prompt gets only the calendar's shape (count, busiest part of day).

## Approaches considered
1. **Generate on the Mac, push to each Pi (chosen).** Only the Mac holds the Codex (ChatGPT plan) login the `codex-image` route needs. Pushing reuses the admin-token POST pattern of config pushes, needs no scheduler on the Pis, and a Mac that is off simply pushes nothing.
2. Generate on the Mac, Pis pull on a timer. Needs the Mac reachable at a fixed time and a poller per Pi; a down Mac becomes polling errors on every clock.
3. Generate on ArtPC with a local image model. Free, but ArtPC is not always on and its GPU is shared; kept as a later fallback lane.

## Design
- **Mac job** `mac-daemon/daily-face/daily-face.mjs`, run by LaunchAgent `com.superclock.daily-face` at 04:30 local, and by hand with `--date`, `--dry-run`, `--no-push`. Retries hourly until 08:00 via the plist's calendar intervals; a day already archived is skipped.
  - Inputs: date, weekday, season (Montreal); weather from Open-Meteo daily forecast (the Weather app's source) for the configured lat/lon; calendar shape from a clock's `GET /api/calendar` for that day (count, timed vs all-day, busiest of morning/afternoon/evening). Any input that fails is recorded as unavailable and the prompt goes on without it.
  - Prompt: pure function `buildPrompt(inputs)` in `src/shared/daily-face/prompt.ts` (tested). House constraints: fill the whole square edge to edge, no drawn circle or vignette; detail in the outer ring but landmarks kept in from the edge (the round mask crops corners); calm centre; no text, numbers, hands. Style rotates daily from a fixed list, seeded by the date.
  - Generate with `~/.claude/skills/codex-image/scripts/codex-image.sh`; resize to 1080 JPEG with `sips`.
  - Archive: `~/ClaudeCode Projects/SuperClock Daily Faces/YYYY/YYYY-MM-DD/` holding `original.png`, `dial.jpg`, `meta.json` (date, prompt, style, inputs, generator, tokens, createdAt) and a top-level `index.json`.
  - Push: `POST /api/device/daily-face` to each clock in the job config, with the admin bearer token when set.
- **Pi store** `server/daily-face-store.ts`: validates (JPEG/PNG magic bytes, size cap, zod meta), writes image and meta to temp files, fsyncs, renames; meta renamed last so a crash never pairs new meta with an old image. Keeps the last 7 days. `getCurrent()` returns the newest complete entry. Directory `DAILY_FACE_DIR` (default `<cwd>/data/daily-face`).
- **Routes**: `GET /api/daily-face` (meta + image URL, 404 `no_daily_face` when none), `GET /api/daily-face/image/:date` (bytes, long cache), `POST /api/device/daily-face` (token-gated like config POST).
- **Face** `src/apps/clock/DailyClock.tsx`: fetches `/api/daily-face` on mount and every 15 minutes while active; keeps the last loaded image if a refetch fails or the new image errors; with nothing ever loaded shows a dark dial and "no art yet". Hands from `useClockHands`, accent second hand from config.

## Left to the builder
Exact hand numbers, scrim strength, style list wording.
