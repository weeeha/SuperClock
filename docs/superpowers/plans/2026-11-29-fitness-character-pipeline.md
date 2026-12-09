# Fitness Character Animation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Fitness app's still placeholder images with one animated character per exercise, rendered offline in Blender from Mixamo clips and played back from a sprite atlas at 12 fps behind the existing `ExerciseArt` seam.

**Architecture:** Four stages from the spec. Stage 1 is a one-off manual Mixamo session (no API). Stages 2 and 3 are Python scripts: Blender renders 24 transparent frames per clip, Pillow packs them into one WebP atlas per exercise plus a manifest. Stage 4 changes only the internals of `src/apps/fitness/ExerciseArt.tsx`, stepping a `transform` over the atlas; the prop signature does not change.

**Tech Stack:** Blender 5.1.1 headless (`/Applications/Blender.app/Contents/MacOS/Blender`, checked present 2026-11-29), Python 3 stdlib `unittest` for the pure helpers, Pillow, React 19, Vitest with jsdom.

**Spec:** `docs/superpowers/specs/2026-07-25-fitness-character-pipeline-design.md` (Spec B). Spec A, for the seam and the circuit rules: `docs/superpowers/specs/2026-07-24-fitness-workout-design.md`.

## Where it stands on main (2026-11-29)

1. Built (Spec A): the circuit, the watchface, voice cues, the streak; `ExerciseArt.tsx` shows `/fitness/<id>.png` (or `neutral.png` at rest) and dims to 45% opacity when paused.
2. Assets: 12 exercise PNGs plus `neutral.png` in `public/fitness/`, 12 voice clips in `public/fitness/voice/` (made by `scripts/gen-voice.sh` with macOS `say`, voice Samantha).
3. Not built: everything in Spec B. No `assets/`, no render or pack script, no atlas, no manifest.
4. The dev handle the spec relies on exists: `window.__fitness` in `FitnessApp.tsx`.
5. Inactive is already handled: `FitnessApp` dispatches `PAUSE` when `isActive` goes false, and `playing` is `state.phase !== 'paused'`.
6. Out of date: the spec lists 7 exercises leaving the circuit; main has 8 that are not in the new list (`crunches`, `bench-dips`, `lunges`, `shoulder-taps`, `mountain-climbers`, `push-up-rotation`, `high-knees`, `side-plank`). 4 stay (`push-ups`, `squats`, `plank`, `jumping-jacks`); 8 are new.
7. Out of date: the spec does not say how the 8 new voice clips are made; `scripts/gen-voice.sh` is the existing way and only needs new lines.
8. Unverified since 2025: that Mixamo still serves the 12 named clips and its auto-rigger; the spec itself records outages.
9. Still promised and sound: transparent RGBA frames, `Standard` view transform, EEVEE, one fleet-wide orthographic scale, loop trim, 512 px frames in a 3072 by 2048 atlas, `transform` not `background-position`, freeze on pause, a 30-minute soak to choose CSS `steps()` or rAF.
10. Licensing stands as written: atlases are committed, raw FBX files are not.

## Global Constraints

- `ExerciseArt` props stay `{ exerciseId: string; phase: 'work' | 'rest'; playing: boolean }`; no caller changes.
- 24 frames per exercise, 12 fps (a 2 s cycle), 512 by 512 per frame, atlas at most 4096 px on a side (`GL_MAX_TEXTURE_SIZE` on the Pis), one atlas loaded at a time.
- Playback steps `transform` only; never `background-position`.
- Paused freezes on the current frame at full opacity (the 45% dim is removed).
- Raw files in `assets/mixamo/` and `assets/quaternius/` are gitignored; `assets/README.md` says how to get them again.
- The full-body circuit keeps upper, lower, core alternation (`exercises.test.ts`).
- `workoutId` values (`full-body`, `core`, `lower`) do not change, so no schema change and no `FLEET_SCHEMA_VERSION` bump.
- No paid service. Image-to-3D (the spec's fallback) is paid and needs Nick's yes.

## Review Focus

1. The loop seam: a clip rendered without trimming Mixamo's duplicate last pose hitches every cycle. Held by the "first and last frames differ" check in Task 4.
2. A clip downloaded without "In Place" walks out of frame. Held by the bounding-box check in Task 3 (every frame's box sits inside the fleet-wide ortho frame).
3. Memory over weeks: switching exercise must drop the previous atlas (one `<img>` or background at a time). Test in Task 6.
4. A paused or inactive app must not run rAF. Test in Task 6; `npm run check:rules` (`KIO-1`) must stay at 0.
5. A missing atlas (deploy ran before the build copied it): the art slot shows the neutral frame, not a broken image. Test in Task 6.

---

### Task 1: Keep raw files out of git

**Files:**
- Modify: `.gitignore`
- Create: `assets/README.md`, `scripts/lib/fitness-assets.test.ts`

- [ ] **Step 1: Write the failing test** `it('ignores the raw Mixamo and Quaternius files and keeps the README')`: runs `git check-ignore -q assets/mixamo/x.fbx` and `assets/quaternius/x.fbx` (exit 0 expected) and `git check-ignore -q assets/README.md` (exit 1 expected) with `execFileSync`, repo root from `fileURLToPath(import.meta.url)`.
- [ ] **Step 2: Run** `npx vitest run scripts/lib/fitness-assets.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**: `.gitignore` lines `assets/mixamo/`, `assets/quaternius/`, `build/fitness-frames/`; `assets/README.md` with the Stage 1 steps from the spec, the licence summary (Quaternius CC0; Mixamo frames are a derivative and fine, raw files are not redistributed), and the clip table.
- [ ] **Step 4: Run** the test. Expected: PASS.
- [ ] **Step 5: Commit** `"fitness: raw character and clip files stay out of git"`.

### Task 2: Stage 1, the Mixamo session (needs Nick at the browser)

**Files:**
- Local only: `assets/quaternius/<character>.fbx`, `assets/mixamo/<clip>.fbx` (12 files), `assets/mixamo/rig.fbx`

- [ ] **Step 1 (needs Nick):** Nick signs in to Mixamo himself (an agent never types his password). Check that each of the 12 clips in the spec's table exists by name: `Push Up`, `Air Squat`, `Situps`, `Front Raises`, `Jumping Jacks`, `Plank`, `Arm Stretching`, `Cross Jumps`, `Bicycle Crunch`, `Jump Push Up`, `Burpee`, `Circle Crunch`. If any is gone, stop and write which in the agent log; the circuit table is Nick's call.
- [ ] **Step 2 (needs Nick):** one character from the Quaternius Ultimate Modular Men Pack (CC0) as FBX into `assets/quaternius/`; upload it to Mixamo's auto-rigger; download the rigged character as `assets/mixamo/rig.fbx`.
- [ ] **Step 3 (needs Nick):** each clip with "In Place" ticked, FBX, "Without Skin" off, 30 fps, into `assets/mixamo/<exercise-id>.fbx` using the ids in Task 5.
- [ ] **Step 4: Check** `ls assets/mixamo | wc -l` is 13 and `git status --short assets` lists nothing (every raw file is ignored).

### Task 3: Render helpers and the Blender render script

**Files:**
- Create: `scripts/fitness_render/geometry.py`, `scripts/fitness_render/test_geometry.py`, `scripts/render-exercises.py`, `scripts/fitness_render/template.py`

**Interfaces:**
- Produces: `sample_frames(first_key: int, last_key: int, count: int = 24) -> list[float]` (the duplicate last pose excluded: frame `first_key + i * (last_key - first_key) / count` for `i` in `0..count-1`); `ortho_scale(boxes: list[tuple[float, float, float, float]], margin: float = 0.06) -> float` (boxes are camera-plane `(min_x, min_y, max_x, max_y)` over all frames of all clips; returns the side of the square that holds their union plus the margin); `inside(box, scale) -> bool`.
- Produces: `render-exercises.py`, run as `Blender -b --python scripts/render-exercises.py -- --out build/fitness-frames [--only <id>] [--measure]`. `--measure` prints the union box as JSON and renders nothing; a normal run writes `build/fitness-frames/<id>/00.png` to `23.png` and `build/fitness-frames/neutral/00.png` (frame 1 of the rig's rest pose).

- [ ] **Step 1: Write the failing tests** (`unittest`): `test_sample_frames_excludes_the_duplicate_last_pose` (`sample_frames(1, 49)` has 24 values, first `1.0`, last `47.0`); `test_ortho_scale_covers_the_union` (two boxes `(-1,0,1,2)` and `(-3,0,0,1)` give `ortho_scale(...) == 3.0 * 1.06` for the larger side 3); `test_inside` true and false cases.
- [ ] **Step 2: Run** `python3 -m unittest discover -s scripts/fitness_render -v`. Expected: FAIL, import error.
- [ ] **Step 3: Implement `geometry.py`.**
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Implement `template.py`** (scene setup in code instead of a binary `template.blend`, so it diffs in review): EEVEE; Film Transparent on; output PNG, RGBA, 8 bit, 512 by 512; view transform `Standard`; orthographic camera facing the character's front at a three-quarter angle Nick can change in one constant; one sun light; one flat material replacing Mixamo's. FBX import: Manual Orientation, forward `-Z`, up `Y`, Apply Scalings `FBX All`, Ignore Leaf Bones on, Automatic Bone Orientation on.
- [ ] **Step 6: Implement `render-exercises.py`**: `--measure` pass over all clips, then the render pass at one `ortho_scale`; for every rendered frame assert `inside(box, scale)` and stop with the clip id if not (catches a clip downloaded without "In Place").
- [ ] **Step 7: Run one clip**: `/Applications/Blender.app/Contents/MacOS/Blender -b --python scripts/render-exercises.py -- --out build/fitness-frames --only squats`. Expected: 24 PNGs; `python3 -c "from PIL import Image; im=Image.open('build/fitness-frames/squats/00.png'); print(im.mode, im.size, im.getpixel((0,0)))"` prints `RGBA (512, 512) (.., .., .., 0)`.
- [ ] **Step 8: Commit** `"fitness: render helpers and the headless Blender render script"` (no frames committed).

### Task 4: Atlas packer and manifest

**Files:**
- Create: `scripts/fitness_render/atlas.py`, `scripts/fitness_render/test_atlas.py`, `scripts/pack-atlas.py`
- Generated (committed): `public/fitness/atlas/<id>.webp` (12), `public/fitness/atlas/neutral.webp`, `public/fitness/atlas/manifest.json`

**Interfaces:**
- Produces: `grid_for(frames: int, frame: int = 512, max_side: int = 4096) -> tuple[int, int]` returning `(cols, rows)` with `cols * frame <= max_side` and the fewest rows (24 gives `(6, 4)`); `frames_differ(a: Path, b: Path) -> bool` (byte comparison).
- Produces: `manifest.json` = `{ "fps": 12, "frameSize": 512, "exercises": { "<id>": { "frames": 24, "cols": 6, "rows": 4 }, "neutral": { "frames": 1, "cols": 1, "rows": 1 } } }`.

- [ ] **Step 1: Write the failing tests**: `test_grid_for_24` is `(6, 4)`; `test_grid_for_1` is `(1, 1)`; `test_grid_never_exceeds_the_texture_limit` for frames 1 to 64; `test_frames_differ` on two temp files.
- [ ] **Step 2: Run** `python3 -m unittest discover -s scripts/fitness_render -v`. Expected: FAIL.
- [ ] **Step 3: Implement** `atlas.py`, then `pack-atlas.py` (`python3 scripts/pack-atlas.py build/fitness-frames public/fitness/atlas`): for each clip, refuse to pack if `frames_differ(00.png, 23.png)` is false (the loop trim was missed), paste frames row-major, save WebP (`quality=90`, `method=6`, alpha kept), write the manifest.
- [ ] **Step 4: Run** the tests, then render all clips (Task 3's command without `--only`, about a minute of EEVEE) and pack. Expected: 13 WebP files, each 3072 by 2048 except `neutral` (512 by 512); print their sizes in the commit message.
- [ ] **Step 5: Commit** `"fitness: atlases and manifest for the 12 exercises and the neutral pose"`.

### Task 5: The reworked circuit

**Files:**
- Modify: `src/apps/fitness/exercises.ts`, `src/apps/fitness/exercises.test.ts`, `scripts/gen-voice.sh`, `scripts/lib/asset-liveness.mjs` (the `fitness/` note)
- Create: `src/apps/fitness/atlas-manifest.test.ts`, `public/fitness/voice/<new id>.m4a` (8)
- Delete: the 12 `public/fitness/<id>.png`, `public/fitness/neutral.png`, and the voice clips of the 8 leaving ids

**Interfaces:**
- Produces: `EXERCISES` in this order: `push-ups` (upper), `squats` (lower), `sit-ups` (core), `front-raises` (upper), `jumping-jacks` (lower), `plank` (core), `arm-stretch` (upper), `cross-jumps` (lower), `bicycle-crunch` (core), `jump-push-ups` (upper), `burpees` (lower), `circle-crunch` (core), names as in the spec's table.

- [ ] **Step 1: Write the failing tests.** In `exercises.test.ts`: `it('is the Mixamo circuit from Spec B')` with the 12 ids above in order; the asset-coherence block now asserts `public/fitness/atlas/<id>.webp` and `voice/<id>.m4a` for every exercise and `atlas/neutral.webp`. `atlas-manifest.test.ts`: `it('has an entry for every exercise and neutral')`, `it('declares frames that fit its grid')` (`frames <= cols * rows`, `cols * frameSize <= 4096`), `it('matches each atlas file\'s pixel size')`: read width and height from the WebP `VP8X` chunk (Pillow writes it when alpha is present): bytes 24 to 26 hold width minus 1 and bytes 27 to 29 height minus 1, little-endian 24-bit; the repo has no image library to lean on.
- [ ] **Step 2: Run** `npx vitest run src/apps/fitness`. Expected: FAIL.
- [ ] **Step 3: Implement**: the new `EXERCISES`; `gen-voice.sh` `CLIPS` lines for the 12 ids (`"sit-ups|Sit ups"`, `"front-raises|Front raises"`, `"arm-stretch|Arm stretch"`, `"cross-jumps|Cross jumps"`, `"bicycle-crunch|Bicycle crunch"`, `"jump-push-ups|Jump push ups"`, `"burpees|Burpees"`, `"circle-crunch|Circle crunch"` plus the 4 kept); run `./scripts/gen-voice.sh`; delete the old files with `git rm`.
- [ ] **Step 4: Run** `npx vitest run src/apps/fitness src/shared/asset-liveness.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `"fitness: the Mixamo circuit, new voice clips, placeholder stills removed"`.

### Task 6: Atlas playback in `ExerciseArt`

**Files:**
- Modify: `src/apps/fitness/ExerciseArt.tsx`
- Create: `src/apps/fitness/atlas.ts`, `src/apps/fitness/atlas.test.ts`, `src/apps/fitness/ExerciseArt.test.tsx`

**Interfaces:**
- Produces: `frameAt(elapsedMs: number, fps: number, frames: number): number` (`Math.floor(elapsedMs * fps / 1000) % frames`); `atlasOffset(frame: number, cols: number): { col: number; row: number }`; `export const PLAYBACK: 'raf' | 'css' = 'raf'` (the soak in Task 8 decides the final value).

- [ ] **Step 1: Write the failing tests.** `atlas.test.ts`: `frameAt(0,12,24) === 0`, `frameAt(1000,12,24) === 12`, `frameAt(2000,12,24) === 0`; `atlasOffset(7, 6)` is `{ col: 1, row: 1 }`. `ExerciseArt.test.tsx` (jsdom, fake timers and a fake `requestAnimationFrame`): `it('steps transform, never background-position')`; `it('freezes on the current frame at full opacity when playing is false')` (no rAF scheduled after the pause, opacity not set below 1); `it('shows the neutral frame at rest without scheduling rAF')`; `it('mounts one atlas at a time')` (rerender with another `exerciseId`, one atlas element in the DOM); `it('falls back to the neutral frame when the atlas fails to load')` (fire `error` on the image).
- [ ] **Step 2: Run** `npx vitest run src/apps/fitness/atlas.test.ts src/apps/fitness/ExerciseArt.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** A square viewport with `overflow: hidden` holding one `<img>` of the whole atlas at `cols * 100%` by `rows * 100%`, positioned with `transform: translate(-col * 100% / cols, -row * 100% / rows)` (percent of the image box). `raf` mode: one rAF loop only while `phase === 'work' && playing`, which commits a new frame only when `frameAt` changes (12 times a second). `css` mode: a keyframes animation with `steps()` per row is awkward for a 2D grid, so `css` mode uses one `@keyframes` with 24 explicit `transform` stops and `animation-timing-function: step-end`, `animation-play-state` from `playing`. Manifest imported as JSON.
- [ ] **Step 4: Run** `npx vitest run src/apps/fitness && npm run check:rules`. Expected: PASS and 0 violations. `KIO-1` (`rules/superclock.json`, method `requires`: a file with `requestAnimationFrame(` must also say `isActive` or `active`) will flag `ExerciseArt.tsx`. Do not change the prop signature: add `{ "path": "src/apps/fitness/ExerciseArt.tsx", "reason": "rAF runs only while phase is work and playing; FitnessApp dispatches PAUSE when isActive goes false, so playing is false whenever the app is inactive" }` to that rule's `exempt` list, as the Calendar and AI Face entries there do, then `npm run report`.
- [ ] **Step 5: Commit** `"fitness: ExerciseArt plays the atlas at 12 fps and freezes on pause"`.

### Task 7: Browser pass

**Files:**
- Create: `docs/design/2026-11-29-fitness-atlas-{work,rest}.png`
- Modify: `docs/agent-log.md`

- [ ] **Step 1: Gates** `./scripts/gates.sh`. Expected: exit 0.
- [ ] **Step 2: Browser pass.** `preview_start` `dev-alt` (5181) at 1080 by 1080; open Fitness; with the pane hidden rAF is suppressed (the spec's note), so step phases with `window.__fitness` and check each exercise's atlas shows its first frame; with the pane shown, watch one work phase animate. Repeat for 3 exercises in WebKit through Playwright, where rAF runs headless. Screenshots into `docs/design/`.
- [ ] **Step 3: Commit** screenshots and an agent-log entry (what ran in Chromium and WebKit; real Safari and the glass not verified).

### Task 8: On glass and the 30-minute soak (needs fastclock)

**Files:**
- Modify: `src/apps/fitness/atlas.ts` (`PLAYBACK`), `docs/agent-log.md`

- [ ] **Step 1 (needs fastclock):** online check (`tailscale status | grep fastclock`), local main matches origin, ask Nick, deploy per `.claude/rules/pi-deployment.md`, `/api/health` shows the commit.
- [ ] **Step 2 (needs fastclock, Nick at the clock):** one full circuit; Nick judges each animation at arm's length and across the room. Record pass or fail per exercise.
- [ ] **Step 3 (needs fastclock):** 30 minutes with a workout looping in `raf` mode, then 30 in `css` mode (rebuild with the constant flipped): every minute record `top -bn1` CPU for chromium, `vcgencmd measure_temp`, `vcgencmd get_throttled`. Keep the mode with the lower steady CPU unless it throttles.
- [ ] **Step 4: Commit** the chosen `PLAYBACK` and the table in the agent log.

## My calls (planner)

- Scene setup lives in a Python module, not a committed `template.blend`, so a reviewer can read it.
- Frames are resampled to exactly 24 per cycle from the clip's own keyframe span, whatever its length; the spec's "render 1..N and trim one" becomes `sample_frames`.
- `neutral` is one frame of the rigged character's rest pose, packed like the others.
- WebP at quality 90 with alpha; lossless would roughly triple the files for no visible gain at 512 px.
- The new voice clips come from the existing `gen-voice.sh` and its Samantha voice, so all 12 sound the same.

## Needs Nick

1. Accept Spec B's trade: a CC0 figure instead of the Figma character, and a circuit chosen by what Mixamo has (lunges and 7 others leave). Recommended: yes, as the spec argues; hand-keying can come later.
2. A Mixamo session of about 45 minutes at the Mac, signed in with your Adobe account (Task 2). Recommended: yes, once, keeping the files locally.
3. The camera angle and the character's colour are on the glass for weeks. Recommended: a three-quarter front view in one flat colour, decided after Task 7's screenshots.
