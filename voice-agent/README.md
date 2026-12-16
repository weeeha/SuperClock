# SuperClock voice agent

Talk to Lifey through fastclock: the kiosk joins a LiveKit room, this agent
answers there. Spoken clock commands (timer, open an app, add a todo, go home,
end) are caught by a pattern router and run on the clock over LiveKit RPC;
everything else goes to the OpenClaw agent the kiosk asked for. Every model is
local. Design: `docs/superpowers/specs/2026-11-14-live-voice-design.md`.

## What runs where

| Piece | Where | Port |
|---|---|---|
| `livekit-server` (Homebrew, 1.13.11) | Mac Studio | 7880 (signal), 7881 TCP, 7882 UDP |
| `whisper-server` with `ggml-large-v3-turbo` | Mac Studio | 8891 |
| this agent (`main.py`): router, Kokoro voice in process, Silero VAD | Mac Studio | none, it dials LiveKit |
| OpenClaw gateway (Lifey and the other agents) | Mac Studio, loopback | 18789 |
| Gemma 4 26B behind OpenClaw | ArtPC | 8080 |
| the kiosk (`src/core/voice/`), `/api/voice/token` | the clock | 3000 (5180 in dev) |

## Run it

```bash
livekit-server --dev --bind 127.0.0.1
```

```bash
whisper-server -m ~/whisper.cpp/models/ggml-large-v3-turbo.bin --port 8891 --inference-path /v1/audio/transcriptions -l en
```

```bash
cd voice-agent && LIVEKIT_URL=ws://127.0.0.1:7880 LIVEKIT_API_KEY=devkey LIVEKIT_API_SECRET=secret uv run main.py dev
```

Then the dev kiosk with the `dev-voice` configuration in `.claude/launch.json`
(it passes the same three values to the dev API), or the measuring harness:

```bash
cd voice-agent && uv run measure.py
```

`uv run main.py console` talks through this Mac's mic and speakers with no
LiveKit server; commands are logged, not sent. `devkey` / `secret` are
LiveKit's built-in `--dev` pair: keep a dev server on 127.0.0.1. The clocks get
a real key pair (Task 16 of the plan).

## Environment

| Variable | Default | What |
|---|---|---|
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | none | the LiveKit server the agent joins |
| `OPENCLAW_URL` | `http://127.0.0.1:18789/v1` | OpenClaw's OpenAI-style endpoint; the token is read from `~/.openclaw/openclaw.json` and never logged |
| `STT_URL`, `STT_MODEL` | `http://127.0.0.1:8891/v1`, `whisper-large-v3-turbo` | whisper |
| `KOKORO_VOICE` | `af_heart` | the agent's voice |
| `MIN_SENTENCE_LEN` | `5` | shortest sentence spoken on its own |
| `ENDPOINT_MIN_DELAY`, `ENDPOINT_MAX_DELAY` | `0.5`, `3.0` | silence before the agent takes its turn |
| `ACK_AFTER_MS` | `700` | "Mm." if Lifey has said nothing by then; `0` switches it off |
| `BRAIN_SILENCE_S` | `20` | no text from the brain this long: "I can't reach my model right now." |
| `MEASURE_VOICE` | `am_michael` | the scripted speaker's voice in `measure.py` |

## Measured (2026-11-14, Mac load about 12, through a real LiveKit room)

`measure.py` stands in for the clock: a token from the kiosk's own route, real-time
speech into the room, the `clock.*` RPCs answered and timed. Results in
`docs/drafts/live-voice/results/`.

| | Run 1 | Run 2 | Spec |
|---|---|---|---|
| First sound after speech ends (median of 5) | 2.09 s | 2.06 s | 1.5 s |
| Lifey's answer (median of 3) | 15.89 s | 4.63 s | 3.5 s |
| Command reaches the clock (median of 2) | 0.90 s | 0.91 s | |
| Command confirmed aloud (median of 2) | 1.40 s | 1.42 s | 2 s |

A third run with the agent in `start` mode (warm processes, how the LaunchAgent
should run it): first sound 2.16 s, Lifey 9.97 s (15.5, 4.0, 10.0), command to
the clock 0.81 s, confirmed aloud 1.31 s. From the dev kiosk, a tap to
`listening` took 2.8, 2.8 and 3.0 s in `start` mode against 6.5 s in `dev` mode
(the agent's 8 s join limit is the kiosk's tell threshold).

**After the style change (plan Task 14), `start` mode:** first sound 2.12 s,
Lifey's answer 2.24 s (5.5, 2.2, 2.1), command to the clock 0.79 s, confirmed
aloud 1.22 s, agent listening 2.4 s after the join. Lifey now answers in two or
three plain sentences.

The style is sent both as the system line and as a bracketed prefix on the newest
user line (`clock_agent.brain_context`). Measured with
`docs/drafts/live-voice/measure_brain.py --style`, five questions each: system line
alone 0 of 5 short openers (the first two runs above, long markdown answers);
prefix alone, OpenClaw answered the literal text "No response from OpenClaw." 4
of 5 times; both, 4 of 5 short openers, median 3 sentences, no markdown, first
sentence 3.0 s median. Lifey's own workspace under `~/.openclaw/` is untouched. Before the style change her per-turn
times were 15.9, 7.2, 21.4 s in run 1 and 12.4, 4.6, 2.2 s in run 2.

## Not verified

A person talking: the Browser pane blocks the mic, so the dev kiosk was driven
with pre-rendered speech through a patched `getUserMedia` (real store,
transport, RPC handlers and Timer). Echo on the clock's own
speaker, fastclock, the LaunchAgents, interruption by talking over her.
