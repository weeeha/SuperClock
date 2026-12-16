# Live voice on SuperClock: design

Date: 2026-11-14. Status: draft for Nick's approval. Branch `claude/superclock-live-voice-2b2a57`.
Plan: `docs/superpowers/plans/2026-11-14-live-voice.md`.

**TL;DR.** On fastclock you tap, talk, and the real Lifey answers through the clock's speaker. The ring and the AI Face show what is really happening (listening, thinking, speaking). Six spoken clock commands (timer, open an app, add a todo, go home, cancel, stop) are caught before they reach Lifey and run on the clock at once. Audio travels over LiveKit between the kiosk's Chromium and a voice agent on the Mac Studio. Every model is local: whisper on the Mac, Kokoro in the agent, Lifey on OpenClaw with Gemma on ArtPC. Nothing leaves the house and nothing is paid.

## 1. Where this comes from

- **Said by Nick (2026-11-14):** apply the recent live voice and LiveKit work to SuperClock; both uses, talking to Lifey and voice commands for the clock; Lifey as the brain; about 3 s to her answer is acceptable; then "plan and spec everything and then I will run it with opus".
- **Prior work, outside this repo:**
  - The LiveKit Agents spike in `~/ClaudeCode Projects/Interview Simulator`, branch `spike/livekit-local-voice`, folder `agent/`. A fully local loop with a 2.01 s median reply gap. Console mode only: no LiveKit server and no browser client. Its `README.md` holds measurements and a decision log. `local_stack.py` and `kokoro_tts.py` are the files this design ports.
  - `~/ClaudeCode Projects/AI Speaker`: a hand-written gateway whose findings doc recommends LiveKit for turn taking and interruption.
- **Already in this repo, shaped for voice:** the Agents app's four-state ring (`src/apps/agents/StateRing.tsx`, `mic-state.ts`), today driven by a 4 s fake timer in `AgentsApp.tsx`; the mock `AgentProvider`; the AI Face `AvatarStateSource` seam whose spec reserves a `main-agent` source (`docs/superpowers/specs/2026-10-09-ai-face-design.md`, SP4); device flags `audio`, `mic` in `src/shared/capabilities.ts` (only `superclock-fast` has both).

## 2. What was measured before designing

All on 2026-11-14, Mac load 12 to 17. Script: `docs/drafts/live-voice/measure_brain.py`, results beside it.

| Question | Result |
|---|---|
| Can a LiveKit agent use the real Lifey as its brain? | Yes. OpenClaw serves `POST /v1/chat/completions` on `127.0.0.1:18789` once `gateway.http.endpoints.chatCompletions.enabled` is true (switched on this day, backup `~/.openclaw/openclaw.json.bak-before-voice-spike-2026-11-14`). `/v1/models` lists `openclaw/main` and one id per agent. It streams. |
| How much later does Lifey start than the bare model? | Warm, back to back: first sentence at 2.21 s against 0.59 s (first word 1.13 s against 0.11 s). With other use of ArtPC's single slot between turns: 4.32 s against 0.86 s. |
| Estimated reply gap with Lifey | About 3.6 s as she talks today (the spike's 2.01 s plus the warm 1.6 s). Not measured end to end. |
| Cold start | One first turn of a new OpenClaw session took 59.5 s. Seen once, cause unknown. |
| Does Lifey follow a "short spoken sentences" system line? | No. She answered with bold text and replies that took 5 to 16 s to generate. |
| Can Lifey run a clock command through a tool the caller supplies? | **No, not reliably.** Asked "Set a timer for ten minutes" with a `start_timer` tool attached, she ignored it and called her own `cron.add` tool, which failed validation, again and again for 179 s until the caller hung up. No cron job was left behind. |
| fastclock audio | Fusion HAT card present for playback and capture, speaker amp on, Chromium 147 with `--autoplay-policy=no-user-gesture-required`. Whether the HAT is Chromium's default device is unknown. |

A second test the same afternoon, whole non-streamed replies to one-line questions:

| Call shape | Result |
|---|---|
| No session key (OpenClaw's default, a new session per call), history sent by the caller | Works ("Which fruit did I just say?" answered "Mango."). 2.0 to 2.4 s per reply. The first call after a pause took 33.8 s |
| A session key (`user`), only the new message sent | Works: she remembered the earlier turn herself. 1.1 s per reply. The first turn of the new session took 6.4 s |
| A session key, full history sent again | Works, 1.2 s |

So a keyed session is about a second faster per turn, and the long first reply (33.8 s here, 59.5 s earlier) appears whenever Lifey has not been used for a while, keyed or not. That delay sits in OpenClaw and ArtPC, not in this design, and v1 does not hide it: the ring shows thinking and the acknowledgment plays.

## 3. The one decision that changed after Nick chose

Nick chose "Lifey as the only brain", on my recommendation, before the tool test above was run. The test shows that a clock command sent to Lifey can hang for minutes, because her own tools compete with the clock's.

**So commands do not go to Lifey.** The voice agent checks each finished user turn against a small set of spoken patterns first. A match runs on the clock at once and is confirmed in a fixed phrase in the same voice. Everything else goes to Lifey unchanged. Lifey stays the only personality and the only thing that converses. This is my call and it is Nick's to overturn; the alternatives are in section 9.

## 4. Goals, non-goals, anti-goals

**Goals (v1, fastclock only)**
1. Tap to start a conversation with an agent; talk; hear the answer from the clock; interrupt by talking.
2. The ring and the AI Face show the agent's real state. The fake 4 s cycle is deleted.
3. Six spoken commands run on the clock without Lifey: start a timer, cancel the timer, open an app, add a todo, go home, end the conversation.
4. First sound within about 1.5 s of the end of speech; Lifey's answer within about 3.5 s, warm.
5. Every failure has a plain tell on screen. Commands keep working when ArtPC is off.

**Non-goals (v1)**
- A wake word. The mic is live only inside a session the user started.
- The mic-only clocks (small, square) and the LVGL clock (slow).
- A different voice per agent. One Kokoro voice.
- OpenClaw message history in the chat view; the admin UI for voice settings; alarms by voice; LiveKit Cloud or any paid voice or model.

**Anti-goals**
- The mic live without the ring on screen.
- A secret in the browser bundle, in the repo, or on a clock that does not need it. The OpenClaw token never leaves the Mac.
- A state the screen shows that is not happening (the reason the mock cycle goes).
- Anything that ticks, polls or holds a connection while voice is off.
- A command that fails silently, or a spoken "done" for something that did not happen.

## 5. How it works

```
fastclock                                         Mac Studio
┌───────────────────────────────┐                ┌──────────────────────────────────────────┐
│ Chromium kiosk (localhost:3000)│   WebRTC      │ livekit-server :7880                     │
│  src/core/voice                │◄─────────────►│        ▲                                 │
│   mic + speaker (Fusion HAT)   │   audio       │        │ joins every new room            │
│   ring, AI Face, transcript    │◄── state ─────│ voice-agent (Python, LiveKit Agents 1.8) │
│   clock.* RPC handlers         │◄── RPC ───────│   ears   whisper-server :8891            │
│                                │               │   voice  Kokoro, in process              │
│ Express :3000                  │               │   router spoken command patterns         │
│  GET /api/voice/token          │               │   brain  OpenClaw :18789 → Lifey         │
└───────────────────────────────┘                └──────────────────────────────────────────┘
                                                             │ Gemma 4 26B on ArtPC :8080
```

One turn of conversation: the user stops talking; the agent's VAD and whisper produce the text; the router finds no command; the text goes to OpenClaw as `openclaw/<agentId>`; the reply streams back; Kokoro speaks it sentence by sentence; the kiosk plays it and Chromium's echo cancelling keeps it out of the mic.

One command: the router matches "ten minute timer"; the agent calls the kiosk's `clock.start_timer` over LiveKit RPC; the kiosk starts the timer and answers `{ok:true}`; the agent says "Ten minutes, starting now."; Lifey is not called.

### 5.1 Mac Studio

**LiveKit server.** `livekit-server` 1.13 from Homebrew (free, open source, not installed today). A config file and key pair under `~/.config/superclock-voice/`, never in the repo. It listens on the LAN so the clocks reach it. Run by a LaunchAgent.

**Voice agent.** A new top-level folder `voice-agent/` in this repo: Python 3.12, `uv`, `livekit-agents[openai,silero]~=1.8`, `kokoro-onnx`. It is a port of the spike, not a rewrite:
- Ears: `whisper-server` (already installed) on `:8891`, reached through LiveKit's OpenAI plugin.
- Voice: Kokoro-82M in process on one dedicated thread, the spike's `kokoro_tts.py` with its warm-up and its 5-character sentence splitter.
- Brain: LiveKit's OpenAI plugin with `base_url=http://127.0.0.1:18789/v1`, `model=openclaw/<agentId>`, and the gateway token read from `~/.openclaw/openclaw.json` when the agent starts. The token is never logged.
- Turn taking: Silero VAD with the spike's silence policy, 0.5 s by default, an environment variable.
- The agent joins every new room on this server (automatic dispatch, as the spike does). The kiosk's participant attributes say which OpenClaw agent to be.
- It publishes its state (`lk.agent.state`: listening, thinking, speaking) and both transcripts (`lk.transcription`), which LiveKit does by default.

**The router.** A pure function `match(text) -> Command | None` in `voice-agent/router.py`, run when a user turn completes and before the brain is called. On a match the agent performs the RPC, speaks the confirmation (or the failure phrase the kiosk's answer maps to), adds both lines to the conversation so Lifey knows what happened, and skips the brain for that turn. Number words ("ten", "twenty five", "half an hour", "an hour and a half") are understood. An unmatched turn is logged with its text so the patterns can be tuned.

**The acknowledgment.** If no reply audio has started 700 ms after a turn ends, the agent plays a short pre-rendered Kokoro clip ("Mm.", "Okay.", "One sec."), not added to the conversation. `ACK_AFTER_MS=0` switches it off. Whether it feels right is a by-ear decision for Nick.

**Which agents.** Any of the 15 ids in the Agents app can be asked for. When a session starts the agent checks OpenClaw's `/v1/models` for `openclaw/<agentId>`. One of the 15, `lifeos`, has no OpenClaw agent today; for an id like that the agent sets `superclock.voice.error=no_agent`, speaks nothing, and commands still work.

**What reaches the voice.** Markdown and emoji are stripped before Kokoro by LiveKit's built-in text filters, and a test pins that. This ships without touching Lifey. Getting her to answer in short spoken sentences is a separate measured step (section 10), and the 3.5 s figure in section 8 is reported, not a gate that blocks the kiosk work.

**When the brain fails.** If the OpenClaw call errors or produces nothing for 20 s, the agent speaks a pre-rendered "I can't reach my model right now.", sets the participant attribute `superclock.voice.error=brain`, and keeps listening, so commands still work.

**Services.** Three LaunchAgents (LiveKit, whisper, the agent), installed by a script only from the main clone at `~/ClaudeCode Projects/SuperClock`, never from a worktree, because a worktree path dangles after cleanup.

### 5.2 The clock's server

`GET /api/voice/token?agent=<id>` in a new `server/voice-token.ts`, mounted in `server/api-mount.ts` beside the GitHub proxy:
- Reads `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` from the environment (`/etc/default/superclock` on the Pi). Any missing: `503 {"error":"voice_not_configured"}`.
- `agent` defaults to `main` and must be one of the known agent ids: otherwise `400 {"error":"unknown_agent"}`.
- Answers `{ url, token, room, identity, activation }`. The token is a LiveKit join token (an HS256 JWT) signed with `node:crypto`, so the server gains no dependency and the Pi needs no `npm ci` for it. Room `clock-<deviceId>-<6 random chars>`, identity `clock-<deviceId>`, 10 minute lifetime, grants to join, publish and subscribe in that one room, and participant attributes `superclock.agent` and `superclock.device`.
- `<deviceId>` comes from the existing `resolveDeviceId()` in `server/resolve-device.ts`, unchanged. The plan checks on fastclock that it answers `superclock-fast` before the first session, because the id is part of Lifey's session key.
- `LIVEKIT_URL` is plain `ws://`, which Chromium allows from the kiosk's `http://localhost:3000` page, so no certificate is needed. It names the Mac by its mDNS name (`ws://Mikalais-Mac-Studio.local:7880`), not a DHCP address.
- The token is needed only to join. A session may run longer than its 10 minutes.
- `activation` is `open` or `hold` from `VOICE_ACTIVATION` (default `open`).
- `Cache-Control: no-store`. The secret never reaches the browser.

The agent id list moves from `src/apps/agents/provider.ts` to `src/shared/agent-ids.ts` so the server can read it; the provider re-exports it.

### 5.3 The kiosk

A new `src/core/voice/`:

| File | Job |
|---|---|
| `voice-store.ts` | Zustand store, the single source of truth: `status` (`off`, `connecting`, `listening`, `thinking`, `speaking`), `agentId`, `error` (`not_configured`, `unreachable`, `mic_blocked`, `brain`, `no_agent`, or null), `turns` (the transcript), `start(agentId)`, `stop()`. |
| `transport.ts` | The `VoiceTransport` interface the store talks to, and the LiveKit implementation behind a dynamic `import('livekit-client')`, so the kiosk bundle stays small and the store is testable without WebRTC. |
| `commands.ts` | The `clock.*` RPC handlers. Each returns `{ok:true,...}` or `{ok:false,reason}`. |
| `capability.ts` | `voiceCapable(deviceId)`: the device declares both `audio` and `mic`. |
| `VoiceLayer.tsx` | Mounted once in `App.tsx`. While a session is live it draws the ring on top of any screen and a one-line tell when there is an error. It renders nothing when voice is off. |
| `ring.ts` | `registerVoiceRing(component)`, the pattern `src/core/alerts/views.ts` uses, because `src/core` is a semantic-token zone and the ring's colour lives in the Agents app. |

**Starting and ending.** Three entry points, all hidden on a clock that is not voice capable:
1. Agents app, chat or avatar view: tap the portrait to talk to that agent, tap again to stop.
2. AI Face with `source: 'main-agent'`: tap the face to talk to Lifey, tap again to stop.
3. Quick settings (the bottom-arc sheet, reachable from every screen): a "Talk to Lifey" row. This is how a command is spoken from any app without a new gesture.

A session ends on a second tap, on the spoken end command, on the three-finger panic gesture, or after 20 s in `listening` with no speech. Ending disconnects from the room, which stops the mic and ends the agent's session.

**Activation.** `open` (default): the mic is live for the whole session, with turn taking and interruption. `hold`: the mic is muted except while a finger is down on a round "Hold to talk" button that `VoiceLayer` draws in the lower centre of the disc, inside the inner gesture zone, so it never collides with the arc gestures. Nothing else in the layer takes touches. `hold` exists because nobody has yet tested whether the clock hears itself (section 8).

**A dropped connection.** LiveKit's client retries briefly on its own. If the room is lost anyway, the session ends with the `unreachable` tell. v1 does not rejoin by itself; the user taps again.

**While a session is live** the store holds the home screen (`useHomeHold('voice', live)`) and each transcript counts as a user gesture, so the idle return and the playlist do not pull the screen away mid-sentence.

**The Agents app.** The fake cycle in `AgentsApp.tsx` is deleted. `micState` comes from the store: the store's status when the session's agent is the one on screen, `idle` otherwise. In the chat view, once this session has produced turns for that agent, the view shows those turns and not the canned conversation. The canned list previews stay as they are; wiring real OpenClaw history is out of scope.

**The AI Face.** A new source, `main-agent`, added to the `source` enum of `app.ai-face` (an added enum value, so a minor schema change: `npm run snapshot:schemas`, no version bump). It maps the store's status to the face's activities: `off` to `idle`, `connecting` to `starting`, `listening` to `listening`, `thinking` to `thinking`, `speaking` to `answering`, an error to `error`. On a clock that is not voice capable it behaves as `idle`.

**Tells** (sentence case, no dashes):

| Condition | Text |
|---|---|
| `not_configured` | Voice is not set up on this clock |
| `unreachable` (no room, or no agent within 8 s) | Lifey is not answering |
| `mic_blocked` | The microphone is blocked |
| `brain` | Lifey's model is offline. Clock commands still work |
| `no_agent` | This agent is not set up for voice |

### 5.4 Commands

One manifest, `src/shared/voice-commands.json`, lists each command's name, parameters and spoken phrases. The kiosk handlers and the Python router are each tested against it, so adding a command is one manifest entry, one pattern and one handler.

| Command | Said like | On the clock | Spoken back |
|---|---|---|---|
| `start_timer {minutes}` | "ten minute timer", "set a timer for half an hour" | If the timer is idle: set the duration, start it, show the Timer app | "Ten minutes, starting now." or "A timer is already running." |
| `cancel_timer` | "cancel the timer", "stop the timer" | Reset the timer | "Timer cancelled." or "No timer is running." |
| `open_app {app}` | "show the weather", "open calendar" | Switch to the app if it is enabled on this clock | "Here's the weather." or "Weather isn't on this clock." |
| `add_todo {title}` | "add milk to my list" | Append to the todo store; the Todo app reloads when shown | "Added milk." |
| `go_home` | "go home", "show the clock" | `panicHome()` | "Okay." |
| `end_session` | "that's all", "stop listening", "goodbye" | End the session | "Okay." then the session closes |

Minutes are whole numbers from 1 to 60, the Timer's own range (`MAX_MS` in `src/apps/timer/dial.ts`), so no value is ever snapped to something else. Outside it the kiosk answers `out_of_range` and the agent says "The timer goes up to sixty minutes." The kiosk's answer carries the minutes it set, and the agent speaks that number, never its own. `open_app` accepts only ids in the clock's current app order.

### 5.5 One-time setup on fastclock

A script, `scripts/setup-voice-pi.sh`, run once on the Pi as root: writes the Chromium managed policy `AudioCaptureAllowedUrls: ["http://localhost:3000"]` so the kiosk never shows a mic prompt, checks that ALSA's default device is the Fusion HAT, and checks that the speaker amp is on. The LiveKit values go into `/etc/default/superclock` by hand.

## 6. Conversation memory

OpenClaw owns the conversation. The agent sends every brain call with the session key `superclock:<deviceId>:<agentId>` (the OpenAI `user` field), so each clock has one continuing conversation per agent that survives the end of a voice session, a kiosk reload and an agent restart, and Lifey's own long-term memory applies as it does on Telegram.

Because OpenClaw already holds the history, the agent does not resend it. Each brain call carries the spoken-style system line plus everything said since Lifey last answered: the new user turn, and before it any command turns the router handled in between ("Set a timer for ten minutes." / "Ten minutes, starting now."), so she knows what the clock did. LiveKit's own chat context is still kept in full for the transcript on screen.

Not in v1: starting a fresh conversation by voice, or listing old ones. The session key is one line to change when that is wanted.

The measured cost of the alternative (no session key, the caller resends history) is about one second more per turn, which is why it was not chosen.

## 7. Testing

- **Vitest (in `npm test`):** the token route (claims, 503, 400, no secret in the body), the store against a fake transport (every status path, every error, the 20 s end, the hold on home), each command handler against the real timer and todo stores, the manifest contract, `voiceCapable`, the AI Face source mapping, the Agents app reading the store, `VoiceLayer` rendering nothing when off.
- **pytest (in `voice-agent/`, run with `uv run pytest`, not part of `gates.sh`):** the router on a table of phrases that must match and phrases that must not, number words, the manifest contract, the brain configuration (the token is read and never printed).
- **Measured on the Mac:** the spike's `measure.py`, ported, with a scripted speaker through a fake mic: reply gap, first-sound gap, and command latency, five turns each.
- **In a desktop browser:** the dev kiosk at `localhost:5180` joins the same LiveKit server, so the whole path runs on the Mac with headphones before any Pi is touched.
- **On fastclock, by hand:** the checklist in section 8.

## 8. Acceptance on fastclock

1. A tap in the Agents avatar view starts a session and the ring breathes within 2 s.
2. Five warm turns with Lifey: first sound at or under 1.5 s median, her answer at or under 3.5 s median, from the agent's own turn metrics.
3. "Ten minute timer" starts the Timer in at most 2 s after speech ends, five of five, with ArtPC reachable and again with it unreachable.
4. **Echo:** in `open` activation, five turns with no turn started by the clock's own voice. If this fails, `VOICE_ACTIVATION=hold` becomes the default on fastclock and the failure is written down.
5. Talking over her stops her within a second.
6. The ring is on screen whenever the mic is live, on every app.
7. With the agent stopped: "Lifey is not answering" within 8 s. With `LIVEKIT_URL` unset: "Voice is not set up on this clock".
8. After ten minutes with voice off, the kiosk holds no LiveKit connection and no new timer (checked in the page).

## 9. Approaches considered

| | Approach | Trade-off | Outcome |
|---|---|---|---|
| A | One voice agent, Lifey as the only brain, commands as tools she calls | One memory, one personality. Measured: slower than the bare model, and a command hung for 179 s on her own tools | Chosen by Nick for conversation. Dropped for commands after the tool test |
| A' | **A, plus a pattern router in front for commands** | Commands are instant, work offline and are testable. A phrasing outside the patterns falls through to Lifey | **This design** |
| B | Two brains: a bare model answers commands and small talk, Lifey the rest | Fast and flexible phrasing, but a second personality, a routing model, and contention on ArtPC's single slot (the 4.32 s case) | Not chosen. The router's interface leaves room for a small model on the Mac later |
| C | OpenClaw's own Talk mode in the kiosk, no LiveKit | One server fewer. Untried here, reuses nothing from the spike, local-model support unconfirmed | Dropped |
| D | The clock as a speaker for the AI Speaker gateway | Cheapest. Gives up LiveKit's turn taking and interruption, the part the spike proved | Dropped |

## 10. Risks

- **Networking.** WebRTC between the Pi and the Mac needs LiveKit to advertise an address the Pi can reach. The Mac's LAN address is from DHCP. The plan tests this first, before any kiosk code.
- **The HAT as Chromium's audio device.** Unknown today. If Chromium uses HDMI, nothing is heard.
- **Echo.** Untested. `hold` activation is the fallback.
- **Lifey's style and cold starts.** She ignores the spoken-style line and once took 59.5 s. The plan measures three ways to tell her about voice. Changing her own workspace files needs Nick's yes.
- **ArtPC.** Not always on, one slot shared with every other agent. Conversation depends on it; commands do not.
- **OpenClaw's endpoint is operator-level access.** It is on loopback behind the token and stays that way. The agent runs on the same Mac.
- **Mac load.** The spike's numbers were taken at load 11 to 17; whisper, Kokoro and the agent all run there.

## 11. Decisions that are Nick's

1. **Commands bypass Lifey** (section 3). Built this way unless he says otherwise.
2. **A dedicated gesture for voice.** Not designed. v1 uses taps in the Agents app and AI Face, and a quick-settings row.
3. **Editing Lifey's workspace** to add a voice instruction, if the measurements say it is the only thing that works.
4. **The acknowledgment sound**, on or off, by ear.
5. **Installing the three LaunchAgents and `livekit-server`** on the Mac Studio. The plan stops and asks before it.

## 12. Left to the builder

- The exact LiveKit config for LAN reachability, and whether the clocks use the Mac's `.local` name or an address.
- How the tap target sits over the AI Face's iframe and the Agents portrait.
- The quick-settings row's layout, inside that sheet's existing visual language (run the `unslop` skill before and after).
- How the Todo app learns of a todo added by voice (reload when it becomes active, or an event).
- Spoken app names for `open_app` beyond the obvious one per app.
