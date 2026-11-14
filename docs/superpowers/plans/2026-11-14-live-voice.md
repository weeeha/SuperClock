# Live Voice on SuperClock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On fastclock, tap and talk to the real Lifey through the clock's mic and speaker, with the ring and AI Face showing her real state, and six spoken clock commands that run without her.

**Architecture:** The kiosk's Chromium joins a LiveKit room (WebRTC) served by `livekit-server` on the Mac Studio. A Python voice agent on the Mac (a port of the Interview Simulator spike: whisper ears, Kokoro voice) joins every room, routes spoken commands to the kiosk over LiveKit RPC, and sends everything else to Lifey through OpenClaw's OpenAI-style endpoint. The clock's Express server mints the join token so no secret reaches the browser.

**Tech Stack:** TypeScript, React 19, Zustand, Vitest, Express 5, `livekit-client` 2.24 (kiosk, dynamic import). Python 3.12, `uv`, `livekit-agents[openai,silero]~=1.8`, `kokoro-onnx`, pytest. `livekit-server` 1.13 (Homebrew), `whisper-server`, OpenClaw 2026.10.3.

**Spec:** `docs/superpowers/specs/2026-11-14-live-voice-design.md`. Read it first; this plan argues from it. Measurements behind it: `docs/drafts/live-voice/`.

**Source to port from (Nick's own repo, read-only for this work):** `/Users/nickv/ClaudeCode Projects/Interview Simulator/.claude/worktrees/livekit-local-voice/agent/` (`local_stack.py`, `kokoro_tts.py`, `measure.py`, `README.md`). Its `.venv` holds LiveKit Agents 1.8.12; read that source when an API detail is unclear.

## Global Constraints

- Read `AGENTS.md` and the top entry of `docs/agent-log.md` before starting. Work lands as local commits on this branch. No pull request unless Nick asks. Append an agent-log entry after each phase.
- The checkout path contains spaces. Quote every shell path. Multi-line shell probes run as a bash script, not zsh inline.
- Fresh worktree: run `npm ci` before any test or build.
- `./scripts/gates.sh` (lint, `check:tokens`, test, build) must be green before each commit that touches TypeScript.
- `src/core/**` is a semantic-token zone: no hex or raw colour there. `src/apps/**` and `src/core/**` strings: no em dash, no spaced middle dot (rule `CPY-5`), sentence case.
- Timers and intervals run only while something is active (rule `KIO-1`). With voice off, the kiosk holds no timer, no interval and no connection.
- TypeScript: `import type` for type-only imports, no enums, no unused locals or parameters. ESLint runs the full react-hooks v7 ruleset: no `setState` inside an effect body; use `useSyncExternalStore` or a Zustand selector.
- Nav-store slots (`verticalSwipeCallback`, `backCallback`, `homeHold`) use the guarded cleanup: release only if you still own it.
- Secrets: nothing with a `VITE_` prefix. The OpenClaw gateway token is read on the Mac at run time, never logged, never written to this repo, never sent to a clock. LiveKit keys live in `/etc/default/superclock` (Pi), the shell environment (dev) and `~/.config/superclock-voice/` (Mac).
- No paid service or model. No Gemini. Everything named in this plan is local.
- Python lives only in `voice-agent/`, pinned to 3.12 (`kokoro-onnx` needs below 3.14). Run with `uv`. pytest is not part of `gates.sh`.
- Never install a LaunchAgent or service from a path under `.claude/worktrees/`. Service files point at `~/ClaudeCode Projects/SuperClock`.
- Hardware work uses fastclock (`ssh nickv2026@100.78.29.28`) and no other clock. In the dev admin, edit only the `fast` device.
- Exact values from the spec: agent join timeout 8 s; idle end 20 s; acknowledgment after 700 ms; brain silence limit 20 s; silence wait 0.5 s; timer 1 to 60 whole minutes; todo title at most 80 characters; token lifetime 600 s; tell shown 6 s.
- **Stop and ask Nick** before: installing `livekit-server` (Task 5), editing anything under `~/.openclaw/` (Task 14), installing LaunchAgents (Task 16), deploying to fastclock (Task 15).

## Review Focus

Failure modes the spec implies that are most likely to bite, each pinned by a test in the task that owns the code:

1. **Whisper invents a short line from silence** ("Thank you.", "Thanks for watching."). Expected: nothing happens; it is neither a command nor sent to Lifey. Test in Task 1 (`is_phantom`), used in Task 4.
2. **A timer request the patterns cannot parse** ("two and a half minute timer", "timer for a bit"). Expected: the clock says how to phrase it; the request never reaches Lifey, whose own reminder tool hung for 179 s on exactly this. Test in Task 1 (`unparsed_timer`).
3. **Start pressed twice, or stop pressed while connecting.** Expected: one session at most, and a stop during connect leaves nothing connected. Test in Task 7.
4. **A command arrives as the session ends, or a handler throws.** Expected: the RPC answers `{ok:false}` and the agent says the failure phrase; the kiosk never throws across the RPC boundary. Test in Task 8.
5. **A todo title that is empty, enormous, or padded with "please".** Expected: trimmed, capped at 80 characters, refused when empty. Tests in Tasks 1 and 8.

---

## File Structure

```
src/shared/voice-commands.json        the command manifest (names, RPC ids, phrases, spoken app names)
src/shared/agent-ids.ts               AGENT_IDS moved here so server and kiosk share it
server/voice-token.ts                 join-token signing and the /api/voice/token handler
src/core/voice/types.ts               VoiceStatus, VoiceError, VoiceTurn, VoiceTransport
src/core/voice/voice-store.ts         the Zustand store: start, stop, status, error, turns
src/core/voice/transport.ts           LiveKit implementation of VoiceTransport (dynamic import)
src/core/voice/commands.ts            the clock.* handler registry and the core-owned handlers
src/core/voice/capability.ts          voiceCapable(deviceId)
src/core/voice/ring.ts                registerVoiceRing / getVoiceRing
src/core/voice/VoiceLayer.tsx         global ring, tell, hold-to-talk button
src/apps/timer/voice.ts               start_timer, cancel_timer handlers
src/apps/todo/voice.ts                add_todo handler
src/apps/ai-face/sources/main-agent.ts  the AI Face source that follows the voice store
scripts/setup-voice-pi.sh             one-time Pi setup: mic policy, audio checks
voice-agent/                          Python agent (see Task 1 onward)
  router.py  brain.py  stack.py  kokoro_tts.py  clips.py  clock_agent.py  main.py  measure.py
  tests/  services/  README.md  pyproject.toml  .python-version  .gitignore
```

---

## Phase A: the voice agent on the Mac

### Task 1: Command manifest and the router

**Files:**
- Create: `src/shared/voice-commands.json`
- Create: `voice-agent/pyproject.toml`, `voice-agent/.python-version` (`3.12`), `voice-agent/.gitignore` (`.venv/`, `__pycache__/`, `results/`)
- Create: `voice-agent/router.py`
- Test: `voice-agent/tests/test_router.py`

**Interfaces:**
- Produces (Python): `Command(name: str, params: dict)` frozen dataclass; `match(text: str) -> Command | None`; `is_phantom(text: str) -> bool`; `parse_minutes(text: str) -> int | None`; `spoken_minutes(n: int) -> str`; `load_manifest() -> dict`; `confirmation(manifest: dict, command: Command, result: dict) -> str`.
- Produces (manifest): the shape below. Later tasks on both sides read it; nothing else defines command names.

- [x] **Step 1: Write `src/shared/voice-commands.json`** exactly:

```json
{
  "version": 1,
  "commands": [
    { "name": "start_timer", "rpc": "clock.start_timer",
      "say": { "ok": "{duration}, starting now.", "timer_running": "A timer is already running.", "out_of_range": "The timer goes up to sixty minutes." } },
    { "name": "cancel_timer", "rpc": "clock.cancel_timer",
      "say": { "ok": "Timer cancelled.", "no_timer": "No timer is running." } },
    { "name": "open_app", "rpc": "clock.open_app",
      "say": { "ok": "Here's the {app_name}.", "app_not_enabled": "The {app_name} isn't on this clock." } },
    { "name": "add_todo", "rpc": "clock.add_todo",
      "say": { "ok": "Added {title}.", "empty": "I didn't catch what to add." } },
    { "name": "go_home", "rpc": "clock.go_home", "say": { "ok": "Okay." } },
    { "name": "end_session", "rpc": "clock.end_session", "say": { "ok": "Okay." } },
    { "name": "unparsed_timer", "rpc": null,
      "say": { "ok": "Say it like this: ten minute timer." } }
  ],
  "fallback": "That didn't work.",
  "apps": {
    "weather": ["weather", "forecast"],
    "calendar": ["calendar", "schedule"],
    "timer": ["timer"],
    "todo": ["to do list", "todo list", "list"],
    "clock": ["clock"],
    "alarm": ["alarm"],
    "habits": ["habits"],
    "fitness": ["workout", "fitness"],
    "github": ["github"],
    "agents": ["agents"],
    "countdown": ["countdown"],
    "quote": ["quote"],
    "photo-frame": ["photos", "photo frame"],
    "fireplace": ["fireplace", "fire"],
    "breathing": ["breathing"],
    "time-tracking": ["time tracking"],
    "claude-usage": ["usage", "claude usage"],
    "ai-face": ["face"]
  }
}
```

The first spoken name of an app is the one used in `{app_name}`.

- [x] **Step 2: Write `voice-agent/pyproject.toml`**

```toml
[project]
name = "superclock-voice-agent"
version = "0.1.0"
requires-python = ">=3.12,<3.14"
dependencies = [
    "kokoro-onnx>=0.6",
    "livekit-agents[openai,silero]~=1.8",
    "httpx>=0.27",
]

[dependency-groups]
dev = ["pytest>=8"]

[tool.pytest.ini_options]
pythonpath = ["."]
testpaths = ["tests"]
```

Run: `cd voice-agent && uv sync`. Expected: a `.venv` and `uv.lock` (commit the lock).

- [x] **Step 3: Write the failing tests** in `voice-agent/tests/test_router.py`

```python
import pytest
from router import Command, confirmation, is_phantom, load_manifest, match, parse_minutes, spoken_minutes

MATCH = [
    ("Ten minute timer.", Command("start_timer", {"minutes": 10})),
    ("Set a timer for 25 minutes", Command("start_timer", {"minutes": 25})),
    ("set a timer for half an hour please", Command("start_timer", {"minutes": 30})),
    ("Start a 5-minute timer", Command("start_timer", {"minutes": 5})),
    ("timer for an hour", Command("start_timer", {"minutes": 60})),
    ("A one minute timer", Command("start_timer", {"minutes": 1})),
    ("Set a timer for ninety minutes", Command("start_timer", {"minutes": 90})),
    ("Cancel the timer.", Command("cancel_timer", {})),
    ("stop the timer", Command("cancel_timer", {})),
    ("Show the weather", Command("open_app", {"app": "weather"})),
    ("open calendar", Command("open_app", {"app": "calendar"})),
    ("Show me my to do list", Command("open_app", {"app": "todo"})),
    ("Add milk to my list.", Command("add_todo", {"title": "milk"})),
    ("add call the dentist to the todo list please", Command("add_todo", {"title": "call the dentist"})),
    ("Go home", Command("go_home", {})),
    ("show the clock", Command("go_home", {})),
    ("That's all.", Command("end_session", {})),
    ("Stop listening", Command("end_session", {})),
    ("goodbye", Command("end_session", {})),
    ("Two and a half minute timer", Command("unparsed_timer", {})),
    ("set a timer for a bit", Command("unparsed_timer", {})),
]

NO_MATCH = [
    "What's the weather like in Lisbon next week?",
    "Tell me about the history of timekeeping",
    "How long should I boil an egg?",
    "I listened to a good show yesterday",
    "Add some context to what you said",
    "",
]


@pytest.mark.parametrize("text,expected", MATCH)
def test_match(text, expected):
    assert match(text) == expected


@pytest.mark.parametrize("text", NO_MATCH)
def test_no_match(text):
    assert match(text) is None


def test_ninety_minutes_is_matched_so_the_clock_can_refuse_it():
    # Range is the kiosk's rule (1 to 60); the router only parses.
    assert match("Set a timer for ninety minutes").params["minutes"] == 90


@pytest.mark.parametrize("text,n", [("ten", 10), ("twenty five", 25), ("45", 45), ("half an hour", 30),
                                     ("an hour", 60), ("a minute", 1), ("an hour and a half", 90)])
def test_parse_minutes(text, n):
    assert parse_minutes(text) == n


def test_parse_minutes_refuses_fractions_and_nonsense():
    assert parse_minutes("two and a half") is None
    assert parse_minutes("a bit") is None


def test_spoken_minutes():
    assert spoken_minutes(1) == "One minute"
    assert spoken_minutes(10) == "Ten minutes"
    assert spoken_minutes(25) == "Twenty five minutes"


@pytest.mark.parametrize("text", ["Thank you.", "thanks for watching", "Thank you for watching.", "you", "."])
def test_phantoms(text):
    assert is_phantom(text)


def test_real_short_turns_are_not_phantoms():
    assert not is_phantom("Go home")
    assert not is_phantom("Thanks, that's all")


def test_add_todo_title_is_cleaned_and_capped():
    assert match("add    buy   oat milk   to my list")  == Command("add_todo", {"title": "buy oat milk"})
    long = "add " + "x" * 200 + " to my list"
    assert len(match(long).params["title"]) == 80


def test_confirmations_come_from_the_manifest_and_the_clocks_answer():
    m = load_manifest()
    assert confirmation(m, Command("start_timer", {"minutes": 10}), {"ok": True, "minutes": 10}) == "Ten minutes, starting now."
    assert confirmation(m, Command("start_timer", {"minutes": 90}), {"ok": False, "reason": "out_of_range"}) == "The timer goes up to sixty minutes."
    assert confirmation(m, Command("open_app", {"app": "weather"}), {"ok": True, "app": "weather"}) == "Here's the weather."
    assert confirmation(m, Command("open_app", {"app": "weather"}), {"ok": False, "reason": "app_not_enabled"}) == "The weather isn't on this clock."
    assert confirmation(m, Command("add_todo", {"title": "milk"}), {"ok": True, "title": "milk"}) == "Added milk."
    assert confirmation(m, Command("unparsed_timer", {}), {"ok": True}) == "Say it like this: ten minute timer."
    assert confirmation(m, Command("go_home", {}), {"ok": False, "reason": "something_new"}) == "That didn't work."


def test_every_manifest_command_except_unparsed_has_an_rpc():
    for c in load_manifest()["commands"]:
        assert (c["rpc"] is None) == (c["name"] == "unparsed_timer")
```

- [x] **Step 4: Run** `cd voice-agent && uv run pytest tests/test_router.py -q`. Expected: FAIL, `ModuleNotFoundError: router`.

- [x] **Step 5: Implement `voice-agent/router.py`.** Decisions the tests do not fully fix:
  - `load_manifest()` reads `Path(__file__).resolve().parent.parent / "src/shared/voice-commands.json"`.
  - Normalise before matching: lowercase, strip punctuation except apostrophes and hyphens, collapse spaces, drop a trailing "please".
  - Order of checks: phantom (return `None` is wrong here, see next line), `end_session`, `cancel_timer`, timer, `add_todo`, `go_home`, `open_app`. `match` itself does not call `is_phantom`; the agent does (Task 4).
  - Timer rule: the text contains the word `timer`. If `parse_minutes` finds a whole number of minutes anywhere in it, `start_timer`; otherwise `unparsed_timer`. "cancel" or "stop" with "timer" is `cancel_timer`.
  - `open_app` needs a leading verb (`show`, `show me`, `open`, `go to`, `switch to`) followed, after optional `the`/`my`, by a spoken name from the manifest's `apps`. Longest spoken name wins. "show the clock" is `go_home`, not `open_app`.
  - `add_todo`: `add <title> to (my|the) (todo |to do |to-do )?list`.
  - `is_phantom`: the normalised text is one of `{"thank you", "thanks for watching", "thank you for watching", "you", ""}`.
  - `parse_minutes` number words cover one to ninety-nine, plus `half an hour`, `an hour`, `one hour`, `an hour and a half`, `a minute`. A phrase containing `and a half` with `minute` returns `None`.
  - `confirmation`: pick `say[result.get("reason")]` when `ok` is false, `say["ok"]` when true, the manifest's `fallback` when the key is missing. Fill `{duration}` from `spoken_minutes(result["minutes"])`, `{app_name}` from the first spoken name of `result.get("app") or command.params["app"]`, `{title}` from `result["title"]`.

- [x] **Step 6: Run** `uv run pytest tests/test_router.py -q`. Expected: all pass.

- [x] **Step 7: Commit**

```bash
git add src/shared/voice-commands.json voice-agent/pyproject.toml voice-agent/uv.lock voice-agent/.python-version voice-agent/.gitignore voice-agent/router.py voice-agent/tests/test_router.py
git commit -m "voice: command manifest and the spoken-command router"
```

### Task 2: The brain contract

**Files:**
- Create: `voice-agent/brain.py`
- Test: `voice-agent/tests/test_brain.py`

**Interfaces:**
- Produces: `OPENCLAW_URL = os.getenv("OPENCLAW_URL", "http://127.0.0.1:18789/v1")`; `gateway_token(config_path: Path = Path.home()/".openclaw/openclaw.json") -> str` (raises `BrainNotConfigured` when absent); `model_id(agent_id: str) -> str`; `session_key(device_id: str, agent_id: str) -> str`; `async agent_available(agent_id: str, *, base_url: str, token: str, client: httpx.AsyncClient | None = None) -> bool`; `Turn(id: str, role: str, text: str)` frozen dataclass; `trim_for_brain(turns: list[Turn], router_ids: set[str]) -> list[Turn]`.

- [x] **Step 1: Write the failing tests**

```python
import json
import httpx
import pytest
from brain import BrainNotConfigured, Turn, agent_available, gateway_token, model_id, session_key, trim_for_brain


def test_ids():
    assert model_id("main") == "openclaw/main"
    assert session_key("superclock-fast", "main") == "superclock:superclock-fast:main"


def test_token_is_read_from_the_gateway_config(tmp_path):
    p = tmp_path / "openclaw.json"
    p.write_text(json.dumps({"gateway": {"auth": {"mode": "token", "token": "s3cret"}}}))
    assert gateway_token(p) == "s3cret"


def test_missing_token_raises_without_leaking_the_file(tmp_path):
    p = tmp_path / "openclaw.json"
    p.write_text(json.dumps({"gateway": {"auth": {"mode": "token"}}}))
    with pytest.raises(BrainNotConfigured) as e:
        gateway_token(p)
    assert "s3cret" not in str(e.value) and "gateway.auth.token" in str(e.value)


@pytest.mark.asyncio
async def test_agent_available_reads_v1_models():
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["authorization"] == "Bearer t"
        return httpx.Response(200, json={"data": [{"id": "openclaw/main"}, {"id": "openclaw/chat"}]})
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
        assert await agent_available("main", base_url="http://x/v1", token="t", client=c)
        assert not await agent_available("lifeos", base_url="http://x/v1", token="t", client=c)


@pytest.mark.asyncio
async def test_agent_available_is_false_when_the_gateway_is_down():
    def handler(request):
        raise httpx.ConnectError("down")
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
        assert not await agent_available("main", base_url="http://x/v1", token="t", client=c)


def T(i, role, text):
    return Turn(str(i), role, text)


def test_trim_sends_only_what_lifey_has_not_seen():
    turns = [T(1, "user", "hi"), T(2, "assistant", "hello"),
             T(3, "user", "ten minute timer"), T(4, "assistant", "Ten minutes, starting now."),
             T(5, "user", "what should I cook?")]
    # 2 came from the brain, 4 from the router: everything after 2 is new to her.
    assert [t.id for t in trim_for_brain(turns, router_ids={"4"})] == ["3", "4", "5"]


def test_trim_on_a_first_turn_sends_everything():
    assert [t.id for t in trim_for_brain([T(1, "user", "hi")], router_ids=set())] == ["1"]
```

Add `pytest-asyncio>=0.24` to the dev group and `asyncio_mode = "auto"` under `[tool.pytest.ini_options]`.

- [x] **Step 2: Run** `uv run pytest tests/test_brain.py -q`. Expected: FAIL, no module `brain`.
- [x] **Step 3: Implement `brain.py`.** `trim_for_brain`: find the last `assistant` turn whose id is not in `router_ids`; return the turns after it; if there is none, return all. `agent_available` does `GET {base_url}/models` with a 5 s timeout and returns `False` on any exception or non-200.
- [x] **Step 4: Run** the test. Expected: pass.
- [x] **Step 5: Commit** `git add voice-agent/brain.py voice-agent/tests/test_brain.py voice-agent/pyproject.toml voice-agent/uv.lock && git commit -m "voice: brain contract (OpenClaw model id, session key, history trim)"`

### Task 3: Port the voice stack

**Files:**
- Create: `voice-agent/kokoro_tts.py` (copy the spike's file unchanged except the module docstring's last line: `uv run kokoro_tts.py` stays valid)
- Create: `voice-agent/stack.py`, `voice-agent/clips.py`
- Test: `voice-agent/tests/test_stack.py`

**Interfaces:**
- Consumes: `brain.OPENCLAW_URL`, `gateway_token`, `model_id`, `session_key`.
- Produces: `SPOKEN_STYLE: str`; `silence_policy() -> TurnHandlingOptions`; `build_voice() -> tts.TTS`; `build_brain(agent_id: str, device_id: str) -> openai.LLM`; `build_session(agent_id: str, device_id: str) -> AgentSession`; `clips.ACK_LINES = ("Mm.", "Okay.", "One sec.")`; `clips.BRAIN_DOWN_LINE = "I can't reach my model right now."`; `async clips.prerender(voice: KokoroTTS, lines: Iterable[str]) -> dict[str, list[rtc.AudioFrame]]`.

- [x] **Step 1: Check the models exist.** Run: `ls ~/models/kokoro/kokoro-v1.0.onnx ~/models/kokoro/voices-v1.0.bin ~/whisper.cpp/models/ggml-large-v3-turbo.bin`. Expected: three paths. If one is missing, stop and report; the spike's README says where they come from.

- [x] **Step 2: Write the failing tests** in `tests/test_stack.py`

```python
import stack


def test_spoken_style_says_voice_and_forbids_markdown():
    s = stack.SPOKEN_STYLE.lower()
    assert "spoken" in s and "markdown" in s and "short" in s


def test_silence_policy_defaults(monkeypatch):
    monkeypatch.delenv("ENDPOINT_MIN_DELAY", raising=False)
    p = stack.silence_policy()
    assert p["turn_detection"] == "vad" and p["endpointing"]["min_delay"] == 0.5


def test_brain_points_at_openclaw_with_the_session_key(monkeypatch):
    monkeypatch.setattr(stack, "gateway_token", lambda: "t")
    llm = stack.build_brain("main", "superclock-fast")
    assert llm.model == "openclaw/main"
    opts = llm._opts  # LiveKit's OpenAI plugin keeps its options here in 1.8; adjust if renamed
    assert opts.user == "superclock:superclock-fast:main"


def test_markdown_and_emoji_never_reach_the_voice():
    # Lifey answered with **bold** in the 2026-11-14 measurements.
    assert stack.speakable("How about a **Sheet Pan** dinner? 🌱") == "How about a Sheet Pan dinner?"
```

- [x] **Step 3: Run** `uv run pytest tests/test_stack.py -q`. Expected: FAIL.

- [x] **Step 4: Implement `stack.py`** as a port of the spike's `local_stack.py`:
  - Keep: `STT_URL`, `STT_MODEL`, `KOKORO_VOICE`, `MIN_SENTENCE_LEN=5`, `silence_policy()`, the `tts.StreamAdapter` with `tokenize.blingfire.SentenceTokenizer(min_sentence_len=MIN_SENTENCE_LEN, retain_format=True)`.
  - Drop: the persona, `REPO`, CV and JD reading, `FAST_OPENER`, the Qwen branch.
  - `SPOKEN_STYLE = "This is a spoken conversation through a small desk clock. Answer in short spoken sentences, two or three at most. Start with a very short first sentence. No markdown, no lists, no emoji."`
  - `build_brain`: `openai.LLM(model=model_id(agent_id), base_url=OPENCLAW_URL, api_key=gateway_token(), user=session_key(device_id, agent_id), timeout=httpx.Timeout(60.0, connect=5.0))`. No `temperature`: the agent's own settings apply.
  - `speakable(text: str) -> str`: strip markdown emphasis, headings, list markers, backticks and emoji. Pass it to the session as a text transform in addition to LiveKit's built-ins: `AgentSession(..., tts_text_transforms=["filter_markdown", "filter_emoji"])`. Confirm those two names in `livekit/agents/voice/agent_session.py` (`TextTransforms`); if the built-ins already make the test pass, `speakable` may call them.
  - `build_session(agent_id, device_id)`: `AgentSession(vad=silero.VAD.load(), stt=openai.STT(model=STT_MODEL, base_url=STT_URL, api_key="local", language="en"), llm=build_brain(agent_id, device_id), tts=build_voice(), turn_handling=silence_policy(), tts_text_transforms=[...], user_away_timeout=None)`.

- [x] **Step 5: Implement `clips.py`.** `prerender` awaits `voice.render_async(line)` for each line and wraps the 24 kHz mono PCM as `rtc.AudioFrame` objects of 20 ms, keyed by the line.

- [x] **Step 6: Run** `uv run pytest -q`. Expected: all pass. Then `uv run kokoro_tts.py`. Expected: timings printed, "Got it." under 0.5 s on the dedicated thread.

- [x] **Step 7: Commit** `git add voice-agent/kokoro_tts.py voice-agent/stack.py voice-agent/clips.py voice-agent/tests/test_stack.py && git commit -m "voice: port the local voice stack from the LiveKit spike"`

### Task 4: The clock agent and its entrypoint

**Files:**
- Create: `voice-agent/clock_agent.py`, `voice-agent/main.py`
- Test: `voice-agent/tests/test_clock_agent.py`

**Interfaces:**
- Consumes: `router.match`, `router.is_phantom`, `router.confirmation`, `router.load_manifest`, `brain.trim_for_brain`, `brain.Turn`, `brain.agent_available`, `stack.build_session`, `clips.*`.
- Produces: `class ClockLink(Protocol): async def call(self, rpc: str, params: dict) -> dict`; `class RoomLink(ClockLink)` (LiveKit RPC to one participant identity); `class LoggingLink(ClockLink)` (answers `{"ok": True, **params}`, for console mode); `async handle_turn(text: str, link: ClockLink, manifest: dict) -> str | None` returning the sentence to speak, or `None` when the turn belongs to Lifey; `class ClockAgent(Agent)`.
- Participant attributes read: `superclock.agent`, `superclock.device`. Attribute written on the agent's own participant: `superclock.voice.error` with value `brain`, `no_agent` or empty string.
- RPC wire format: request payload is the JSON of `params`; response payload is the JSON of `{"ok": bool, ...}`.

- [x] **Step 1: Write the failing tests**

```python
import pytest
from clock_agent import LoggingLink, handle_turn
from router import load_manifest

M = load_manifest()


class Link:
    def __init__(self, answer=None, fail=False):
        self.calls, self.answer, self.fail = [], answer, fail

    async def call(self, rpc, params):
        self.calls.append((rpc, params))
        if self.fail:
            raise RuntimeError("clock went away")
        return self.answer if self.answer is not None else {"ok": True, **params}


async def test_a_command_is_run_on_the_clock_and_confirmed():
    link = Link()
    assert await handle_turn("Ten minute timer", link, M) == "Ten minutes, starting now."
    assert link.calls == [("clock.start_timer", {"minutes": 10})]


async def test_the_clocks_refusal_is_what_gets_spoken():
    link = Link(answer={"ok": False, "reason": "timer_running"})
    assert await handle_turn("Ten minute timer", link, M) == "A timer is already running."


async def test_conversation_goes_to_lifey():
    link = Link()
    assert await handle_turn("What should I cook tonight?", link, M) is None
    assert link.calls == []


async def test_an_unparsed_timer_never_reaches_the_clock_or_lifey():
    link = Link()
    assert await handle_turn("timer for a bit", link, M) == "Say it like this: ten minute timer."
    assert link.calls == []


async def test_a_phantom_turn_is_dropped_silently():
    link = Link()
    assert await handle_turn("Thank you.", link, M) == ""
    assert link.calls == []


async def test_a_dead_clock_link_is_spoken_not_raised():
    assert await handle_turn("Go home", Link(fail=True), M) == "That didn't work."


async def test_logging_link_says_yes():
    assert await LoggingLink().call("clock.go_home", {}) == {"ok": True}
```

`handle_turn` returns `""` for a phantom: handled, say nothing. `None` means "not mine".

- [x] **Step 2: Run** `uv run pytest tests/test_clock_agent.py -q`. Expected: FAIL.

- [x] **Step 3: Implement `handle_turn`, `LoggingLink`, `RoomLink`.** `RoomLink(room, identity)` calls `room.local_participant.perform_rpc(destination_identity=identity, method=rpc, payload=json.dumps(params), response_timeout=5.0)` and parses the answer; any exception or unparseable answer becomes `{"ok": False, "reason": "link"}` (which has no phrase, so the fallback is spoken).

- [x] **Step 4: Implement `ClockAgent(Agent)`** with these behaviours (signatures are LiveKit 1.8's; the source is in the spike's `.venv/lib/python3.12/site-packages/livekit/agents/voice/agent.py`):
  - `__init__(self, link: ClockLink, manifest: dict)`: `super().__init__(instructions=SPOKEN_STYLE)`; keeps `self._router_ids: set[str]`.
  - `async def on_user_turn_completed(self, turn_ctx, new_message)`: `spoken = await handle_turn(new_message.text_content or "", self._link, self._manifest)`. If `spoken is None`, return (Lifey answers). Otherwise, if `spoken` is non-empty, `handle = self.session.say(spoken)` and record the id of the assistant item it adds in `self._router_ids`; then `raise StopResponse()` (`from livekit.agents import StopResponse`) so the brain is not called. For a phantom, also remove the user message from the context.
  - `def llm_node(self, chat_ctx, tools, model_settings)`: build a copy of `chat_ctx` holding the instructions plus `trim_for_brain(...)` applied to its user and assistant messages, then delegate to `Agent.default.llm_node(self, trimmed, [], model_settings)`. Tools are always an empty list: Lifey is never offered clock tools (spec section 3).

- [x] **Step 5: Implement `main.py`**

```python
"""SuperClock voice agent.

    uv run main.py console   # this Mac's mic and speakers, no LiveKit server, commands are logged
    uv run main.py dev       # joins rooms on LIVEKIT_URL (needs LIVEKIT_API_KEY / LIVEKIT_API_SECRET)
"""
```

`entrypoint(ctx: JobContext)`:
  1. `await ctx.connect()`; `participant = await ctx.wait_for_participant()`.
  2. `agent_id = participant.attributes.get("superclock.agent", "main")`, `device_id = participant.attributes.get("superclock.device", "unknown")`. In console mode there is no participant: use `main`, `console`, and `LoggingLink`.
  3. If `not await agent_available(agent_id, ...)`: `await ctx.room.local_participant.set_attributes({"superclock.voice.error": "no_agent"})` and run the session with an agent whose `llm_node` yields nothing, so commands still work.
  4. `session = build_session(agent_id, device_id)`; `await session.start(agent=ClockAgent(link, manifest), room=ctx.room)`. Do not greet: the user speaks first.
  5. Acknowledgment: on `user_input_transcribed` with `is_final`, start a 700 ms timer (`ACK_AFTER_MS`, `0` disables). Cancel it on `agent_state_changed` to `speaking`. When it fires, `session.say("", audio=<frames of a random ACK line>, add_to_chat_ctx=False)`. Confirm `say`'s `audio` parameter takes an async iterable of frames in 1.8 and wrap the list accordingly.
  6. Brain failure: on the session `error` event from the LLM, or 20 s in `thinking` with no speech, play `BRAIN_DOWN_LINE` from its clip, set `superclock.voice.error` to `brain`, and return to listening. Clear the attribute on the next successful brain reply.
  7. Log one line per turn: `turn kind=<command|lifey|phantom> text=<...> ms_to_first_audio=<...>`. Never log the token or request headers.

- [x] **Step 6: Run** `uv run pytest -q`. Expected: all pass.

- [ ] **Step 7: Console smoke test** (headphones on). Start `whisper-server -m ~/whisper.cpp/models/ggml-large-v3-turbo.bin --port 8891 --inference-path /v1/audio/transcriptions -l en` in one terminal, then `uv run main.py console`. Say "ten minute timer": expect "Ten minutes, starting now." and a log line `kind=command`. Say "what's a good breakfast": expect Lifey to answer (ArtPC must be up: `curl -s -m 20 http://192.168.100.2:8080/v1/models`). Record what happened in the agent log, including anything that sounded wrong.

- [x] **Step 8: Commit** `git add voice-agent/clock_agent.py voice-agent/main.py voice-agent/tests/test_clock_agent.py && git commit -m "voice: clock agent with command routing, acknowledgment and brain-failure line"`

### Task 5: LiveKit server for development, and the numbers

**Files:**
- Create: `voice-agent/measure.py`, `voice-agent/README.md`
- Create: `docs/drafts/live-voice/results/<stamp>-gap.json` (output)

**Interfaces:**
- Produces: a running dev LiveKit server at `ws://127.0.0.1:7880` with key `devkey` and secret `secret` (LiveKit's dev defaults), used by Tasks 9 to 13.

- [ ] **Step 1: STOP. Ask Nick** for a yes to `brew install livekit` on the Mac Studio (free, open source, a new install; spec section 11 item 5). Do not continue this task without it. Tasks 6 to 8 do not need it and can go first.
- [ ] **Step 2:** `brew install livekit`, then in a terminal: `livekit-server --dev --bind 0.0.0.0`. Expected log: `starting LiveKit server` with port 7880.
- [ ] **Step 3:** In another terminal: `cd voice-agent && LIVEKIT_URL=ws://127.0.0.1:7880 LIVEKIT_API_KEY=devkey LIVEKIT_API_SECRET=secret uv run main.py dev`. Expected: `registered worker`.
- [ ] **Step 4: Port `measure.py`** from the spike. Keep its method (a scripted speaker's clips fed through a fake mic in real time; gap = end of speech to first reply audio frame). Change: import `stack` and `ClockAgent` with a `LoggingLink`; five lines: three for Lifey ("What is a good way to start a slow morning?", "Give me one idea for dinner tonight.", "What should I focus on this afternoon?") and two commands ("Ten minute timer.", "Show the weather."); report three medians: first sound, Lifey's answer, command confirmation; write JSON to `docs/drafts/live-voice/results/`; print `uptime` load first and refuse to call a run valid above load 50.
- [ ] **Step 5: Run** `uv run measure.py` twice. Record both tables in the agent log. No pass or fail threshold here: the spec's 1.5 s and 3.5 s are reported, not a gate.
- [ ] **Step 6: Write `voice-agent/README.md`**: what runs where (table), the three run commands, every environment variable with its default (`ENDPOINT_MIN_DELAY`, `MIN_SENTENCE_LEN`, `KOKORO_VOICE`, `ACK_AFTER_MS`, `OPENCLAW_URL`, `STT_URL`, `LIVEKIT_*`), the measured numbers, and "not verified" items. No em dashes.
- [ ] **Step 7: Commit** `git add voice-agent/measure.py voice-agent/README.md docs/drafts/live-voice/results && git commit -m "voice: measuring harness and agent README"`

---

## Phase B: the clock's server

### Task 6: Shared agent ids and the token route

**Files:**
- Create: `src/shared/agent-ids.ts`
- Modify: `src/apps/agents/provider.ts` (import `AGENT_IDS` and `AgentId` from shared, re-export them; delete the local definitions)
- Create: `server/voice-token.ts`
- Modify: `server/api-mount.ts` (one route, beside `/api/github/contributions`)
- Modify: `.env.example`
- Test: `server/voice-token.test.ts`

**Interfaces:**
- Produces:

```ts
// src/shared/agent-ids.ts
export const AGENT_IDS: readonly [...]   // the same 15 ids, same order
export type AgentId = (typeof AGENT_IDS)[number];
export function isAgentId(v: string): v is AgentId;

// server/voice-token.ts
export interface VoiceEnv { LIVEKIT_URL?: string; LIVEKIT_API_KEY?: string; LIVEKIT_API_SECRET?: string; VOICE_ACTIVATION?: string }
export interface VoiceTokenBody { url: string; token: string; room: string; identity: string; activation: 'open' | 'hold' }
export function signJoinToken(o: { apiKey: string; apiSecret: string; identity: string; room: string; attributes: Record<string, string>; ttlSeconds: number; nowSeconds: number }): string;
export function buildVoiceToken(env: VoiceEnv, agent: string | undefined, deviceId: string, o?: { nowSeconds?: number; suffix?: string }):
  | { status: 200; body: VoiceTokenBody }
  | { status: 400 | 503; body: { error: 'unknown_agent' | 'voice_not_configured' } };
export function voiceTokenHandler(req: Request, res: Response): void;   // GET /api/voice/token?agent=<id>
```

- [x] **Step 1: Write the failing test** `server/voice-token.test.ts`

```ts
import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import { buildVoiceToken, signJoinToken } from './voice-token';

const ENV = { LIVEKIT_URL: 'ws://mac.local:7880', LIVEKIT_API_KEY: 'key1', LIVEKIT_API_SECRET: 'sec1' };
const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString());

describe('signJoinToken', () => {
  const token = signJoinToken({ apiKey: 'key1', apiSecret: 'sec1', identity: 'clock-superclock-fast', room: 'clock-superclock-fast-abc123',
    attributes: { 'superclock.agent': 'main', 'superclock.device': 'superclock-fast' }, ttlSeconds: 600, nowSeconds: 1_000 });
  const [h, p, s] = token.split('.');

  it('is an HS256 JWT signed with the secret', () => {
    expect(decode(h)).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(s).toBe(createHmac('sha256', 'sec1').update(`${h}.${p}`).digest('base64url'));
  });
  it('grants one room and carries the agent and device', () => {
    expect(decode(p)).toEqual({
      iss: 'key1', sub: 'clock-superclock-fast', nbf: 1_000, exp: 1_600,
      video: { room: 'clock-superclock-fast-abc123', roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true },
      attributes: { 'superclock.agent': 'main', 'superclock.device': 'superclock-fast' },
    });
  });
});

describe('buildVoiceToken', () => {
  it('answers url, room, identity and activation, and never the secret', () => {
    const r = buildVoiceToken(ENV, undefined, 'superclock-fast', { nowSeconds: 1_000, suffix: 'abc123' });
    expect(r.status).toBe(200);
    if (r.status !== 200) return;
    expect(r.body).toMatchObject({ url: 'ws://mac.local:7880', room: 'clock-superclock-fast-abc123', identity: 'clock-superclock-fast', activation: 'open' });
    expect(JSON.stringify(r.body)).not.toContain('sec1');
    expect(decode(r.body.token.split('.')[1]).attributes['superclock.agent']).toBe('main');
  });
  it('is 503 when any LiveKit value is missing', () => {
    for (const k of ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET'] as const) {
      expect(buildVoiceToken({ ...ENV, [k]: '' }, 'main', 'superclock-fast')).toEqual({ status: 503, body: { error: 'voice_not_configured' } });
    }
  });
  it('is 400 for an agent id that is not one of the fifteen', () => {
    expect(buildVoiceToken(ENV, 'main"; drop', 'superclock-fast')).toEqual({ status: 400, body: { error: 'unknown_agent' } });
  });
  it('reads hold activation and falls back to open on anything else', () => {
    const hold = buildVoiceToken({ ...ENV, VOICE_ACTIVATION: 'hold' }, 'main', 'superclock-fast');
    const junk = buildVoiceToken({ ...ENV, VOICE_ACTIVATION: 'loud' }, 'main', 'superclock-fast');
    expect(hold.status === 200 && hold.body.activation).toBe('hold');
    expect(junk.status === 200 && junk.body.activation).toBe('open');
  });
  it('gives every call its own room', () => {
    const a = buildVoiceToken(ENV, 'main', 'superclock-fast');
    const b = buildVoiceToken(ENV, 'main', 'superclock-fast');
    expect(a.status === 200 && b.status === 200 && a.body.room !== b.body.room).toBe(true);
  });
});
```

- [x] **Step 2: Run** `npx vitest run server/voice-token.test.ts`. Expected: FAIL, cannot find `./voice-token`.
- [x] **Step 3: Implement.** `signJoinToken` uses `node:crypto` only (`createHmac`, base64url). `buildVoiceToken` generates the suffix with `randomBytes(4).toString('hex').slice(0, 6)`. `voiceTokenHandler` calls `buildVoiceToken(process.env, typeof req.query.agent === 'string' ? req.query.agent : undefined, resolveDeviceId())`, sets `Cache-Control: no-store`, and sends the status and body. Header comment: why the token is signed here (the GitHub proxy's reasoning) and that the claim layout was confirmed by joining a room in Task 9.
- [x] **Step 4:** Mount `app.get('/api/voice/token', voiceTokenHandler);` in `server/api-mount.ts`. Add to `.env.example`, with comments in the file's existing style: `LIVEKIT_URL=`, `LIVEKIT_API_KEY=`, `LIVEKIT_API_SECRET=`, `VOICE_ACTIVATION=open`.
- [x] **Step 5: Run** `npx vitest run server/voice-token.test.ts src/apps/agents/provider.test.ts`. Expected: pass. Then `./scripts/gates.sh`. Expected: green. If `docs/health.md` is reported stale, run `npm run report` and include it.
- [x] **Step 6: Commit** `git add src/shared/agent-ids.ts src/apps/agents/provider.ts server/voice-token.ts server/voice-token.test.ts server/api-mount.ts .env.example docs/health.md && git commit -m "voice: join-token route and shared agent ids"`

---

## Phase C: the kiosk

### Task 7: Voice types, capability and the store

**Files:**
- Create: `src/core/voice/types.ts`, `src/core/voice/capability.ts`, `src/core/voice/voice-store.ts`
- Test: `src/core/voice/voice-store.test.ts`, `src/core/voice/capability.test.ts`

**Interfaces:**
- Produces:

```ts
// types.ts
export type VoiceStatus = 'off' | 'connecting' | 'listening' | 'thinking' | 'speaking';
export type VoiceError = 'not_configured' | 'unreachable' | 'mic_blocked' | 'brain' | 'no_agent';
export type Activation = 'open' | 'hold';
export type AgentState = 'initializing' | 'idle' | 'listening' | 'thinking' | 'speaking';
export interface VoiceTurn { id: string; role: 'user' | 'agent'; text: string; final: boolean; agentId: string }
export type CommandHandler = (params: Record<string, unknown>) => Promise<Record<string, unknown>> | Record<string, unknown>;
export interface TransportEvents {
  onAgentJoined(): void;
  onAgentState(s: AgentState): void;
  onTurn(t: { id: string; role: 'user' | 'agent'; text: string; final: boolean }): void;
  onAgentError(e: 'brain' | 'no_agent' | null): void;
  onClosed(): void;                       // the room is gone and we did not ask for it
}
export interface VoiceTransport {
  connect(o: { url: string; token: string; events: TransportEvents; commands: Record<string, CommandHandler> }): Promise<void>;  // rejects with Error('mic_blocked') or Error('unreachable')
  setMicEnabled(on: boolean): Promise<void>;
  disconnect(): Promise<void>;
}
export interface TokenOk { ok: true; url: string; token: string; activation: Activation }
export interface TokenFail { ok: false; error: 'not_configured' | 'unreachable' }

// capability.ts
export function voiceCapable(deviceId: string | undefined): boolean;    // declares both 'audio' and 'mic'

// voice-store.ts
export const AGENT_JOIN_TIMEOUT_MS = 8_000;
export const IDLE_END_MS = 20_000;
export const TELL_MS = 6_000;
export function statusFromAgentState(s: AgentState): VoiceStatus;       // initializing→connecting, idle→listening, rest as named
export function micStateFor(status: VoiceStatus): 'idle' | 'listening' | 'thinking' | 'speaking';  // off→idle, connecting→thinking
export interface VoiceState {
  status: VoiceStatus; agentId: string | null; error: VoiceError | null; activation: Activation; holding: boolean; turns: VoiceTurn[];
  start(agentId: string): Promise<void>; stop(): Promise<void>; toggle(agentId: string): Promise<void>; setHolding(on: boolean): void;
}
export interface VoiceDeps {
  fetchToken(agentId: string): Promise<TokenOk | TokenFail>;
  makeTransport(): Promise<VoiceTransport>;
  commands(): Record<string, CommandHandler>;
  noteActivity(): void;                   // nav.noteUserGesture
}
export function createVoiceStore(deps: VoiceDeps): UseBoundStore<StoreApi<VoiceState>>;
export const useVoice: UseBoundStore<StoreApi<VoiceState>>;   // real deps, wired in Task 9
```

- [x] **Step 1: Write the failing tests** (`voice-store.test.ts`, node environment, `vi.useFakeTimers()`)

```ts
function fake() {
  const t = { events: null as TransportEvents | null, mic: [] as boolean[], disconnected: 0, connectError: null as string | null,
    connect: vi.fn(async (o) => { if (t.connectError) throw new Error(t.connectError); t.events = o.events; }),
    setMicEnabled: vi.fn(async (on: boolean) => { t.mic.push(on); }),
    disconnect: vi.fn(async () => { t.disconnected += 1; }) };
  const deps = { fetchToken: vi.fn(async () => ({ ok: true as const, url: 'ws://x', token: 'tok', activation: 'open' as const })),
    makeTransport: vi.fn(async () => t), commands: () => ({}), noteActivity: vi.fn() };
  return { t, deps, store: createVoiceStore(deps) };
}
```

  Tests, each one `it(...)` with these assertions:
  1. `'starts off'`: `status === 'off'`, `agentId === null`, `error === null`, `turns` is `[]`.
  2. `'start goes connecting, then listening when the agent reports it'`: after `start('main')`, `status === 'connecting'`, `agentId === 'main'`, `t.mic` is `[true]`; after `t.events.onAgentJoined(); t.events.onAgentState('listening')`, `status === 'listening'`.
  3. `'follows the agent state'`: `thinking` then `speaking` then `listening` are mirrored; `initializing` maps to `connecting`.
  4. `'not configured'`: `fetchToken` resolves `{ok:false,error:'not_configured'}`; then `status === 'off'`, `error === 'not_configured'`, `makeTransport` not called; after `vi.advanceTimersByTime(6_000)`, `error === null`.
  5. `'mic blocked'`: `t.connectError = 'mic_blocked'`; then `status === 'off'`, `error === 'mic_blocked'`, `t.disconnected === 1`.
  6. `'no agent within 8 s is unreachable'`: after `start`, `advanceTimersByTime(8_000)` with no `onAgentJoined`: `status === 'off'`, `error === 'unreachable'`, `t.disconnected === 1`.
  7. `'a second start while live is ignored'`: two `start('main')` calls; `deps.makeTransport` called once.
  8. `'stop while connecting leaves nothing connected'`: make `fetchToken` hang on a manual promise, call `start`, call `stop`, resolve the promise; `status === 'off'`, `makeTransport` not called or `t.disconnected === 1`, and `t.mic` never contains `true` after the stop.
  9. `'ends itself after 20 s of listening with no speech'`: reach `listening`, `advanceTimersByTime(20_000)`: `status === 'off'`, `error === null`, `t.disconnected === 1`.
  10. `'a turn resets the 20 s and counts as activity'`: reach `listening`, advance 15 s, `onTurn({id:'u1',role:'user',text:'hi',final:true})`, advance 15 s: still `listening`; `deps.noteActivity` called.
  11. `'turns are upserted by id and tagged with the agent'`: `onTurn` twice with id `a1`, texts `'Hel'` (final false) and `'Hello.'` (final true): `turns` has one entry `{id:'a1', role:'agent', text:'Hello.', final:true, agentId:'main'}`.
  12. `'an agent error is shown and the session stays up'`: `onAgentError('brain')`: `error === 'brain'`, `status` unchanged; `onAgentError(null)`: `error === null`.
  13. `'a lost room ends with unreachable'`: reach `listening`, `onClosed()`: `status === 'off'`, `error === 'unreachable'`.
  14. `'a user stop is quiet'`: reach `listening`, `stop()`: `status === 'off'`, `error === null`, `t.disconnected === 1`; a later `onClosed()` changes nothing.
  15. `'hold activation keeps the mic muted until held'`: token `activation: 'hold'`; after start `t.mic` is `[false]`; `setHolding(true)` pushes `true`; `setHolding(false)` pushes `false`.
  16. `'no timer is pending once off'`: after any path that ends in `off` and after `advanceTimersByTime(6_000)`, `vi.getTimerCount() === 0`.
  17. `'turns survive the end of a session and clear on the next start for another agent'`: turns for `main` remain after `stop()`; `start('chat')` keeps them (they are tagged) and new turns carry `agentId: 'chat'`.

  `capability.test.ts`: `voiceCapable('superclock-fast') === true`; `'superclock-small'`, `'superclock-square'`, `'superclock-slow'`, `undefined`, `'nope'` are all `false`.

- [x] **Step 2: Run** `npx vitest run src/core/voice`. Expected: FAIL.
- [x] **Step 3: Implement** the three files. In the store, a monotonically increasing session counter guards every async continuation (the fix for tests 7, 8 and 14): a continuation whose counter is stale disconnects what it made and returns. All timers are created through `setTimeout` and cleared in one `clearTimers()` called on every transition to `off`. `useVoice` is created with placeholder deps that reject with `unreachable` until Task 9 replaces them through an exported `configureVoice(deps)`.
- [x] **Step 4: Run** the tests. Expected: pass. `./scripts/gates.sh`. Expected: green.
- [x] **Step 5: Commit** `git add src/core/voice && git commit -m "voice: kiosk store, types and device capability"`

### Task 8: Clock command handlers

**Files:**
- Create: `src/core/voice/commands.ts`, `src/apps/timer/voice.ts`, `src/apps/todo/voice.ts`
- Modify: `src/apps/timer/index.ts`, `src/apps/todo/index.ts` (side-effect import of their `voice.ts`)
- Modify: `src/apps/todo/TodoApp.tsx` (reload from the store when a `superclock:todo-changed` window event fires, and when `isActive` turns true)
- Test: `src/core/voice/commands.test.ts`, `src/apps/timer/voice.test.ts`, `src/apps/todo/voice.test.ts`

**Interfaces:**
- Consumes: `CommandHandler` (Task 7); `useTimer`/`createTimerStore`, `timerAppSchema`; `createTodoStore`, `TODO_STORAGE_KEY`; `useNavigation`.
- Produces:

```ts
// commands.ts
export function registerVoiceCommand(rpc: string, handler: CommandHandler): void;
export function voiceCommands(): Record<string, CommandHandler>;          // every handler wrapped by safe()
export function safe(handler: CommandHandler): CommandHandler;            // a throw becomes { ok: false, reason: 'failed' }
export interface CoreCommandDeps { appOrder(): string[]; switchToApp(id: string): void; panicHome(): void; noteUserGesture(): void; endSession(): void }
export function createCoreCommands(deps: CoreCommandDeps): Record<string, CommandHandler>;   // clock.open_app, clock.go_home, clock.end_session
// timer/voice.ts
export function createTimerCommands(timer: typeof useTimer, o: { sound(): boolean; showTimer(): void }): Record<string, CommandHandler>;
// todo/voice.ts
export const TODO_CHANGED_EVENT = 'superclock:todo-changed';
export function createTodoCommands(store: TodoStore, notify: () => void): Record<string, CommandHandler>;
```

- [x] **Step 1: Write the failing tests.**

  `timer/voice.test.ts` (real `createTimerStore(null, useAlerts)` per test):
  - `start_timer {minutes: 10}` on an idle timer returns `{ok:true, minutes:10}`; state is `running` with `durationMs === 600_000`; `showTimer` called once.
  - `{minutes: 61}`, `{minutes: 0}`, `{minutes: 2.5}`, `{minutes: 'ten'}`, `{}` each return `{ok:false, reason:'out_of_range'}` and leave the timer idle.
  - `start_timer` while running returns `{ok:false, reason:'timer_running'}`; `endsAt` unchanged. Same while paused.
  - `cancel_timer` while running returns `{ok:true}` and the state is `idle`; while idle returns `{ok:false, reason:'no_timer'}`.
  - `sound()` returning `false` schedules the alert with `sound: false` (read it from the alert store).

  `todo/voice.test.ts` (a `Map`-backed storage):
  - `add_todo {title: 'milk'}` returns `{ok:true, title:'milk'}`; `store.load()` then holds one item `{title:'milk', done:false, doneAt:null}` with a non-empty `id`; `notify` called once.
  - Existing items are kept and the new one is last.
  - `{title: '   '}`, `{title: ''}`, `{}`, `{title: 5}` return `{ok:false, reason:'empty'}`; nothing is saved; `notify` not called.
  - A 200-character title is saved as its first 80 characters, and the returned `title` is those 80.

  `commands.test.ts`:
  - `open_app {app:'weather'}` with `appOrder: () => ['clock','weather']` calls `switchToApp('weather')` and `noteUserGesture()`, returns `{ok:true, app:'weather'}`.
  - `open_app {app:'calendar'}` with the same order returns `{ok:false, reason:'app_not_enabled', app:'calendar'}` and does not switch. So do `{app: 42}` and `{}` (with `app` omitted from the answer).
  - `go_home` calls `panicHome()`, returns `{ok:true}`.
  - `end_session` returns `{ok:true}` first and calls `endSession` afterwards (assert with a microtask flush that it was not called synchronously before the return value existed, so the RPC answer can leave before the room closes).
  - `safe(() => { throw new Error('x') })({})` resolves `{ok:false, reason:'failed'}`.
  - **Manifest contract:** after `import '../../apps'`, the sorted union of the keys of `voiceCommands()` (the app-owned handlers) and of `createCoreCommands(stubDeps)` equals the sorted non-null `rpc` values in `src/shared/voice-commands.json`, with no key in both; and every key under the manifest's `apps` is in `ALL_KIOSK_APP_IDS`.

- [x] **Step 2: Run** `npx vitest run src/core/voice/commands.test.ts src/apps/timer/voice.test.ts src/apps/todo/voice.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement.** `timer/voice.ts` registers with `sound: () => timerAppSchema.parse(loadLocalConfig()?.instances.find((i) => i.appId === 'timer')?.config ?? {}).sound` (fall back to the schema default if that parse throws) and `showTimer: () => { if (nav.appOrder.includes('timer')) nav.switchToApp('timer') }`. Start is `setDuration(minutes * 60_000)` then `start(sound)`. `todo/voice.ts` registers with `createTodoStore(localStorage)` and `notify: () => window.dispatchEvent(new Event(TODO_CHANGED_EVENT))`; ids from `ulid()`. Core commands are registered from `src/core/voice/commands.ts` itself in Task 9, where `endSession` exists.
- [x] **Step 4:** In `TodoApp.tsx`, reload through the existing `store.load()` path on the event and on activation. Follow the file's existing effect and the react-hooks v7 rules; extend `TodoApp.test.tsx` with: dispatching the event after an external `store.save([...])` shows the new title.
- [x] **Step 5: Run** the tests, then `./scripts/gates.sh`. Expected: green.
- [x] **Step 6: Commit** `git add src/core/voice/commands.ts src/core/voice/commands.test.ts src/apps/timer src/apps/todo && git commit -m "voice: clock command handlers for timer, todo, apps and home"`

### Task 9: The LiveKit transport, and the first real conversation

**Files:**
- Modify: `package.json`, `package-lock.json` (`npm install livekit-client@2.24.1`)
- Create: `src/core/voice/transport.ts`
- Modify: `src/core/voice/voice-store.ts` (`configureVoice` with the real deps), `src/core/voice/commands.ts` (register the core commands)
- Create: `src/core/voice/wire.ts` (called once from `src/App.tsx`: builds the real deps)
- Modify: `src/App.tsx` (call `wireVoice()` once at module scope)
- Test: `src/core/voice/transport.test.ts` (pure parts only)

**Interfaces:**
- Consumes: Task 6's `GET /api/voice/token`, Task 7's types and `configureVoice`, Task 8's `voiceCommands()`.
- Produces: `createLiveKitTransport(): Promise<VoiceTransport>`; `fetchVoiceToken(agentId: string, fetchImpl?: typeof fetch): Promise<TokenOk | TokenFail>`; `parseAgentError(attrs: Record<string, string>): 'brain' | 'no_agent' | null`; `wireVoice(): void`.

- [x] **Step 1: Write the failing tests** for the pure parts:
  - `fetchVoiceToken`: a 200 body maps to `{ok:true, url, token, activation}`; 503 maps to `{ok:false, error:'not_configured'}`; a rejected fetch or a 500 maps to `{ok:false, error:'unreachable'}`; the request URL is `/api/voice/token?agent=main` (the id is `encodeURIComponent`-ed).
  - `parseAgentError({'superclock.voice.error': 'brain'}) === 'brain'`; `'no_agent'` likewise; `''`, a missing key and `'other'` are `null`.
- [x] **Step 2: Run** `npx vitest run src/core/voice/transport.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement `transport.ts`.** The LiveKit calls, to be confirmed against `node_modules/livekit-client/dist/src/index.d.ts` after the install (names are from livekit-client 2.x and are the decision this step carries):

```ts
const { Room, RoomEvent, Track } = await import('livekit-client');
const room = new Room({ audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
room.on(RoomEvent.TrackSubscribed, (track) => { if (track.kind === Track.Kind.Audio) audioEl = track.attach(); });
room.on(RoomEvent.ParticipantConnected, (p) => { if (p.isAgent) events.onAgentJoined(); });
room.on(RoomEvent.ParticipantAttributesChanged, (_changed, p) => {
  if (!p.isAgent) return;
  const s = p.attributes['lk.agent.state']; if (s) events.onAgentState(s as AgentState);
  events.onAgentError(parseAgentError(p.attributes));
});
room.on(RoomEvent.Disconnected, () => { if (!closing) events.onClosed(); });
room.registerTextStreamHandler('lk.transcription', async (reader, who) => {
  const role = who.identity === room.localParticipant.identity ? 'user' : 'agent';
  const id = reader.info.attributes?.['lk.segment_id'] ?? reader.info.id;
  let text = '';
  for await (const chunk of reader) { text += chunk; events.onTurn({ id, role, text, final: false }); }
  events.onTurn({ id, role, text, final: true });
});
for (const [rpc, handler] of Object.entries(commands))
  room.registerRpcMethod(rpc, async (data) => JSON.stringify(await handler(JSON.parse(data.payload || '{}'))));
await room.connect(url, token);                           // failure → throw new Error('unreachable')
await room.localParticipant.setMicrophoneEnabled(true);   // NotAllowedError → throw new Error('mic_blocked')
```

  Also: an agent already in the room when we join counts as joined (check `room.remoteParticipants` after connect, and read its current attributes once). `disconnect()` sets `closing`, detaches and removes the audio element, and awaits `room.disconnect()`. `setMicEnabled` calls `setMicrophoneEnabled`. Nothing in this file runs until `connect`.
- [x] **Step 4: Implement `wire.ts`**: `configureVoice({ fetchToken: fetchVoiceToken, makeTransport: createLiveKitTransport, commands: voiceCommands, noteActivity: () => useNavigation.getState().noteUserGesture() })`, and register each entry of `createCoreCommands({ appOrder: () => useNavigation.getState().appOrder, switchToApp: (id) => useNavigation.getState().switchToApp(id), panicHome: () => useNavigation.getState().panicHome(), noteUserGesture: () => useNavigation.getState().noteUserGesture(), endSession: () => void useVoice.getState().stop() })` through `registerVoiceCommand`.
- [x] **Step 5: Run** `npx vitest run src/core/voice`, then `./scripts/gates.sh`. Expected: green. Check the build output: `livekit-client` is in its own chunk, not in the entry chunk (`ls -la dist/assets | sort -k5 -n | tail`), and note both sizes in the agent log.
- [ ] **Step 6: First real conversation, on the Mac.** With Task 5's dev server and agent running, start the dev kiosk with the three `LIVEKIT_*` values in the environment the dev API reads (find how `CALENDAR_ICS_URL` reaches it: `.claude/launch.json` or the shell), `LIVEKIT_URL=ws://127.0.0.1:7880`, key `devkey`, secret `secret`. Open the kiosk in the Browser pane, and in the page console run `(await import('/src/core/voice/voice-store.ts')).useVoice.getState().start('main')`. Expected, each verified and logged: `/api/voice/token` answers 200; the status goes `connecting` then `listening`; speaking a question (headphones on) produces `thinking`, `speaking`, an audible answer, and turns in the store; "ten minute timer" starts the dev kiosk's Timer and is confirmed aloud. If the join is refused, the token's claim layout is wrong: compare with a token from `lk token create` (LiveKit CLI) or switch `signJoinToken` to `livekit-server-sdk`, and record which.
- [x] **Step 7: Commit** `git add package.json package-lock.json src/core/voice src/App.tsx && git commit -m "voice: LiveKit transport and wiring; first end-to-end conversation in the dev kiosk"`

### Task 10: The voice layer

**Files:**
- Create: `src/core/voice/ring.ts`, `src/core/voice/VoiceLayer.tsx`
- Modify: `src/App.tsx` (mount `<VoiceLayer />` after `<AlertLayer />`), `src/apps/agents/index.ts` (`registerVoiceRing(StateRing)`), `src/core/hooks/useGestures.ts` (the three-finger tap also stops voice)
- Test: `src/core/voice/VoiceLayer.test.tsx` (`// @vitest-environment jsdom`)

**Interfaces:**
- Consumes: `useVoice`, `micStateFor`, `useHomeHold`, `useNavigation`.
- Produces: `registerVoiceRing(c: ComponentType<{ state: 'idle' | 'listening' | 'thinking' | 'speaking' }>): void`; `getVoiceRing()`; `VOICE_TELLS: Record<VoiceError, string>` with the spec's five strings exactly; `default VoiceLayer`.

- [x] **Step 1: Write the failing tests** (a store built with `createVoiceStore` and injected through a prop `store?: typeof useVoice`, defaulting to `useVoice`):
  - Voice off and no error: the layer renders nothing (`container.firstChild === null`).
  - `status: 'listening'`, active app `weather`: the registered ring is rendered with `state="listening"`.
  - `status: 'connecting'`: ring `state="thinking"`.
  - `status: 'listening'`, active app `agents`: no ring from the layer (the Agents app draws its own).
  - `error: 'unreachable'`, status off: the text `Lifey is not answering` is shown; every `VoiceError` key has its string from spec section 5.3.
  - `activation: 'hold'` while live: a button with the accessible name `Hold to talk`; `pointerdown` calls `setHolding(true)`, `pointerup` and `pointercancel` call `setHolding(false)`. With `activation: 'open'` there is no such button.
  - The layer's root has `pointer-events: none`; only the hold button takes pointer events.
  - While live, `useNavigation.getState().homeHold === 'voice'`; after the session ends it is `null`.
  - In `src/core/hooks/useAppGestures.test.tsx`: the three-finger tap that calls `panicHome()` also ends a live voice session (spec section 5.3). The spoken `go_home` command calls `panicHome()` too and must not end it, so the stop belongs in the gesture handler in `src/core/hooks/useGestures.ts`, not in the nav action.
- [x] **Step 2: Run** `npx vitest run src/core/voice/VoiceLayer.test.tsx src/core/hooks/useAppGestures.test.tsx`. Expected: FAIL.
- [x] **Step 3: Implement.** Before writing JSX, load the `unslop` skill (the repo's anti-slop audit) and apply it to the tell and the hold button. The tell is one line of text near the bottom of the disc in the kiosk's existing type and semantic tokens (`--ink`, `--surface-*`); the hold button sits in the lower centre, inside the inner gesture zone. No hex in this file. `z-index` above apps and below `AlertLayer`.
- [x] **Step 4: Run** the tests and `./scripts/gates.sh`. Expected: green. In the dev kiosk at 1080 by 1080, start a session from the console on the Weather app and take a screenshot showing the ring over Weather; attach it to the agent log entry.
- [x] **Step 5: Commit** `git add src/core/voice src/App.tsx src/apps/agents/index.ts && git commit -m "voice: global ring, tells and hold-to-talk layer"`

### Task 11: The Agents app talks

**Files:**
- Modify: `src/apps/agents/AgentsApp.tsx`, `AgentAvatarView.tsx`, `AgentChatView.tsx`
- Delete from use: the 4 s cycle (`nextMicState` loses its only caller; delete it and its test case, keep `MIC_STATES` and `MicState`)
- Modify: `src/apps/agents/StateRing.meta.json` (purpose line: driven by the voice store), then `npm run build:index`
- Modify: `src/shared/app-capabilities.ts` (the `agents` comment: a real mic session, not a mock)
- Test: `src/apps/agents/AgentsApp.test.tsx` (new, jsdom)

**Interfaces:**
- Consumes: `useVoice`, `micStateFor`, `voiceCapable`, the device id source that `deviceHasAudio` callers use (grep `deviceHasAudio(`).

- [x] **Step 1: Write the failing tests:**
  - No interval is created by the app in any view (`vi.getTimerCount() === 0` after opening an agent with fake timers on).
  - In the avatar view for `main` on a voice-capable device, a tap on the portrait calls `toggle('main')`.
  - On a device that is not voice capable, the portrait is not a button and a tap does nothing.
  - Ring state: the store at `{status:'speaking', agentId:'main'}` gives the `main` view `speaking`; the `health` view gets `idle`.
  - Chat view: with no live turns for the agent, the canned conversation is shown; once the store has a turn `{agentId:'main', role:'user', text:'hello there', final:true}`, the chat shows `hello there` and none of the canned lines.
  - Inactive (`isActive: false`): the ring state is `idle` whatever the store says.
- [x] **Step 2: Run** `npx vitest run src/apps/agents`. Expected: FAIL.
- [x] **Step 3: Implement.** Replace the mock effect and `micState` state with a selector over `useVoice`. The portrait becomes a button (accessible name `Talk to <name>` when off, `Stop talking to <name>` when live) only when voice capable. The status line under the avatar keeps its three words, written without the ellipsis character if `CPY` rules flag it. In the chat view, live turns render through the existing message bubbles (`from: 'user' | 'agent'`).
- [x] **Step 4: Run** the tests, `npm run build:index`, `./scripts/gates.sh` (regenerate `docs/health.md` with `npm run report` if stale). Expected: green.
- [ ] **Step 5: Verify in the dev kiosk** with the dev server and agent running: open Agents, open Lifey, swipe to the avatar view, tap the portrait, talk. The ring follows the real states and the chat view shows what was said. Screenshot for the agent log.
- [x] **Step 6: Commit** `git add src/apps/agents src/shared/app-capabilities.ts index docs/health.md && git commit -m "agents: the ring and chat follow a real voice session; mock cycle removed"`

### Task 12: The AI Face follows Lifey

**Files:**
- Create: `src/apps/ai-face/sources/main-agent.ts`
- Modify: `src/apps/ai-face/sources/index.ts` (`sourceFor` returns it for `'main-agent'`), `src/shared/schemas/app.ai-face.ts` (`source: z.enum(['demo', 'fixed', 'main-agent'])`, meta description updated), `src/apps/ai-face/AiFaceApp.tsx` (tap target)
- Modify: `src/shared/schemas.snapshot.json` via `npm run snapshot:schemas`
- Test: `src/apps/ai-face/sources/sources.test.ts` (extend), `src/apps/ai-face/AiFaceApp.test.tsx` (extend)

**Interfaces:**
- Produces: `activityFor(status: VoiceStatus, error: VoiceError | null): AvatarActivity`; `createMainAgentSource(voice: Pick<typeof useVoice, 'getState' | 'subscribe'>): AvatarStateSource`.

- [x] **Step 1: Write the failing tests:**
  - `activityFor`: `('off', null) → 'idle'`, `('connecting', null) → 'starting'`, `('listening', null) → 'listening'`, `('thinking', null) → 'thinking'`, `('speaking', null) → 'answering'`; any status with error `'brain'`, `'unreachable'`, `'mic_blocked'`, `'not_configured'` or `'no_agent'` → `'error'`.
  - The source's `initial` reflects the store at creation with expression `'neutral'`; a store change calls the subscriber with the new activity; the returned unsubscribe stops calls.
  - `aiFaceAppSchema.parse({ source: 'main-agent' }).source === 'main-agent'`; `parse({})` is still `'demo'`.
  - `AiFaceApp` with `source: 'main-agent'` on a voice-capable device: a tap on the face calls `toggle('main')`. With `source: 'demo'` there is no tap target. On a device that is not voice capable there is none either.
- [x] **Step 2: Run** `npx vitest run src/apps/ai-face`. Expected: FAIL.
- [x] **Step 3: Implement.** The tap target is a transparent button the app owns, laid over the `AvatarFrame` iframe, present only for `main-agent` on a capable device (accessible name `Talk to Lifey`).
- [x] **Step 4:** `npm run snapshot:schemas` (expected: a minor change, written without asking for a version bump), `npm run analyze -- --write`, `npm run report`, `./scripts/gates.sh`. Expected: green.
- [x] **Step 5: Commit** `git add src/apps/ai-face src/shared docs && git commit -m "ai-face: main-agent source follows the live voice session"`

### Task 13: Talk to Lifey from quick settings

**Files:**
- Modify: `src/core/components/QuickSettings.tsx`
- Test: `src/core/components/QuickSettings.test.tsx` (create if absent, jsdom)

- [x] **Step 1: Write the failing tests:** on a voice-capable device the open sheet has a button named `Talk to Lifey`; pressing it calls `toggle('main')` and `hideSettings()`; while a session is live the same control reads `Stop listening`; on a device that is not voice capable the control is absent.
- [x] **Step 2: Run** the test. Expected: FAIL.
- [x] **Step 3: Implement** inside the sheet's existing rows and tokens (`--sheet-ink`, `--fill*`; the sheet stays dark in both palettes). Run the `unslop` skill before and after.
- [ ] **Step 4:** `./scripts/gates.sh`. Expected: green. In the dev kiosk: on the Weather app, open quick settings with a bottom-arc swipe, press the control, say "ten minute timer"; the Timer starts. Screenshot.
- [x] **Step 5: Commit** `git add src/core/components && git commit -m "quick settings: talk to Lifey from any screen"`

---

## Phase D: tune and ship

### Task 14: Teach Lifey she is being spoken

**Files:**
- Modify: `docs/drafts/live-voice/measure_brain.py` (a `--style` option)
- Create: `docs/drafts/live-voice/results/<stamp>-style.json`

- [ ] **Step 1:** Extend `measure_brain.py` to score each Lifey reply: words in the first sentence, number of sentences, whether it contains markdown. Run three variants, five questions each, keyed session `superclock-voice-style-<variant>`:
  - `system`: the current system line (`stack.SPOKEN_STYLE`).
  - `prefix`: the same text prepended to the user message in brackets.
  - `both`.
- [ ] **Step 2:** Report a table: median first-sentence time, share of replies whose first sentence is four words or fewer, median sentence count, markdown count. Pick the variant that reaches at least four of five short openers and at most three sentences median; set it in `stack.py` and `clock_agent.py`.
- [ ] **Step 3:** If no variant reaches that, **stop and ask Nick**: the remaining option is a voice instruction inside Lifey's own workspace under `~/.openclaw/`, which is his agent's identity and is not edited without his yes. Show him the table and the exact text proposed.
- [ ] **Step 4: Commit** the script, the results and any change to the agent.

### Task 15: fastclock

**Files:**
- Create: `scripts/setup-voice-pi.sh`
- Modify: `.claude/rules/pi-deployment.md` (a short "Voice" section: the env keys, the policy file, the setup script), `AGENTS.md` (one line under Architecture pointing at the spec and `voice-agent/README.md`; `scripts/lib/rules-scoped.test.ts` must stay green)

- [ ] **Step 1: Write `scripts/setup-voice-pi.sh`** (run as root on the Pi, idempotent, prints what it did): writes `/etc/chromium/policies/managed/superclock-voice.json` with `{"AudioCaptureAllowedUrls":["http://localhost:3000"]}`; prints `aplay -L | head` and whether `/etc/asound.conf`'s default PCM is the Fusion HAT card `sndrpigooglevoi`; prints `/sys/class/fusion_hat/fusion_hat/speaker`; exits non-zero with a plain message if the HAT card is absent. It changes nothing but the policy file.
- [ ] **Step 2: STOP. Ask Nick** before touching fastclock. Say what will happen: a deploy of this branch with `DEPLOY_ANYWAY=1`, a Chromium restart, the policy file, three lines added to `/etc/default/superclock`, test sounds from the clock for a few minutes.
- [ ] **Step 3:** On the Mac, restart LiveKit bound to the LAN with real keys (Task 16's config file, run by hand for now), and the agent against it. From the Pi: `curl -s -m 5 http://Mikalais-Mac-Studio.local:7880` answers (LiveKit replies `OK`). If the name does not resolve from the Pi, use the Mac's address and write down that it is from DHCP.
- [ ] **Step 4:** `curl -s http://localhost:3000/api/device/capabilities` on the Pi reports id `superclock-fast` (spec section 5.2). Add `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` to `/etc/default/superclock` (do not echo the secret into the transcript). Run the setup script. Deploy: `DEPLOY_ANYWAY=1 bash scripts/deploy.sh nickv2026@100.78.29.28`; health must report this branch's commit. `curl -s localhost:3000/api/voice/token` on the Pi answers 200 with a `ws://` url.
- [ ] **Step 5: Run the acceptance list** from spec section 8, items 1 to 8, in order, with Nick at the clock for the spoken parts. Record each as pass, fail or not run, with the numbers from the agent's turn log for items 2 and 3. Item 4 (echo): if the clock answers itself, set `VOICE_ACTIVATION=hold` in `/etc/default/superclock`, restart the server, rerun items 1 to 3 and 5 in hold mode, and write the failure down.
- [ ] **Step 6:** If no sound comes from the HAT: check `/etc/asound.conf` default and Chromium's device with a one-line test page; fix the ALSA default only, and record what was changed with a backup path.
- [ ] **Step 7: Commit** the script and the docs. Append the acceptance table to `docs/agent-log.md`.

### Task 16: Services on the Mac Studio

**Files:**
- Create: `voice-agent/services/livekit.yaml.example`, `voice-agent/services/com.weeeha.superclock-livekit.plist`, `...-whisper.plist`, `...-voice-agent.plist`, `voice-agent/services/install-services.sh`

- [ ] **Step 1:** `livekit.yaml.example`: `port: 7880`, `rtc: { tcp_port: 7881, udp_port: 7882, use_external_ip: false }`, `keys: { REPLACE_KEY: REPLACE_SECRET }`. `install-services.sh`: refuses to run if its own path contains `.claude/worktrees` (print why); creates `~/.config/superclock-voice/livekit.yaml` with a generated key pair if absent (`openssl rand -hex 16` and `-hex 32`) and prints the key, not the secret, plus where the secret is; copies the three plists to `~/Library/LaunchAgents` with the main-clone path filled in; `launchctl bootstrap`s them; logs to `~/Library/Logs/superclock-voice/`. An `--uninstall` flag reverses it.
- [ ] **Step 2: STOP. Ask Nick.** This runs only after the branch is merged to `main` and the main clone is pulled, because the services point at `~/ClaudeCode Projects/SuperClock/voice-agent`. Three always-on processes on the Mac Studio (LiveKit, whisper with large-v3-turbo loaded, the agent with Kokoro and Silero loaded): state their resident memory from `ps` during Task 15 so he can decide.
- [ ] **Step 3:** After his yes and the merge: run the installer from the main clone, confirm the three services are up (`launchctl print gui/$(id -u)/com.weeeha.superclock-voice-agent | grep state`), reboot-proof check is `launchctl kickstart -k` on each, then one conversation from fastclock.
- [ ] **Step 4:** Update `~/.claude/inventory.md` (LiveKit server, the voice agent, their ports and LaunchAgent names) and the memory file `live_voice_prior_work.md`. Commit the service files.

### Task 17: Close out

- [ ] **Step 1:** `./scripts/gates.sh` green; `cd voice-agent && uv run pytest -q` green.
- [ ] **Step 2:** With voice off for ten minutes in the dev kiosk, the page holds no LiveKit connection and no voice timer: in the console, `performance.getEntriesByType('resource').filter(e => e.name.includes('7880')).length` is unchanged over the ten minutes and `useVoice.getState().status === 'off'`.
- [ ] **Step 3:** Append the final agent-log entry: what was built, every measured number, each acceptance item's result, what is not verified (Safari is not relevant to the kiosk; say which clocks were not touched), and the open decisions from spec section 11 with their current state.
- [ ] **Step 4:** Tell Nick, with the preview he can open: the dev kiosk URL and the screenshots from Tasks 10, 11 and 13.
