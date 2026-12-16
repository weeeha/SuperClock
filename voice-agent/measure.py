"""Measure the voice agent through a real LiveKit room, standing in for the clock.

    uv run measure.py                        # token from the dev kiosk at localhost:5180
    uv run measure.py --token-url http://localhost:3000/api/voice/token

What it does, in the clock's place: takes a join token from the kiosk's own
/api/voice/token route, joins the room as the clock, answers the clock.* RPCs
the agent calls (recording each one), and speaks scripted lines into the room
in real time (Kokoro, a different voice from the agent's), with silence in
between. It times the agent's audio coming back:

    first sound    end of a line -> first agent audio (the acknowledgment counts)
    answer         end of a Lifey line -> the first agent audio that is not the acknowledgment
    command        end of a command line -> the clock.* RPC arriving, and -> first agent audio

It replaces the spike's console-mode fake mic: the path measured here is the
one the kiosk uses (LiveKit, whisper, the router, RPC, Kokoro, OpenClaw).
A run above load 50 is reported but not called valid.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import statistics
import time
from datetime import datetime
from pathlib import Path

import httpx
import numpy as np
from livekit import rtc

from clips import pcm_to_frames
from kokoro_tts import KokoroTTS

RESULTS = Path(__file__).resolve().parent.parent / "docs/drafts/live-voice/results"
LIFEY_LINES = [
    "What is a good way to start a slow morning?",
    "Give me one idea for dinner tonight.",
    "What should I focus on this afternoon?",
]
COMMAND_LINES = ["Ten minute timer.", "Show the weather."]
SPEAKER_VOICE = os.getenv("MEASURE_VOICE", "am_michael")
TURN_LIMIT_S = 40.0          # longest we wait for the agent to finish one turn
QUIET_S = 1.2                # agent silence that ends its turn
LOUD = 300                   # int16 RMS above which a frame is speech
ACK_MAX_S = 1.2              # an agent audio burst shorter than this is the acknowledgment


class Clock:
    """The clock's side of the room: RPC answers, agent audio timing, state, transcripts."""

    def __init__(self, room: rtc.Room) -> None:
        self.room = room
        self.rpc_calls: list[tuple[float, str, dict]] = []
        self.bursts: list[list[float]] = []   # [start, end] of each run of agent speech
        self.states: list[tuple[float, str]] = []
        self.transcripts: list[tuple[str, str]] = []
        self._loud_until = 0.0
        self.timer_running = False

    def answer(self, method: str, params: dict) -> dict:
        if method == "clock.start_timer":
            m = params.get("minutes")
            if not isinstance(m, int) or not 1 <= m <= 60:
                return {"ok": False, "reason": "out_of_range"}
            if self.timer_running:
                return {"ok": False, "reason": "timer_running"}
            self.timer_running = True
            return {"ok": True, "minutes": m}
        if method == "clock.cancel_timer":
            was, self.timer_running = self.timer_running, False
            return {"ok": True} if was else {"ok": False, "reason": "no_timer"}
        if method == "clock.open_app":
            return {"ok": True, "app": params.get("app")}
        return {"ok": True}

    def register_rpc(self) -> None:
        """After connect: the Python SDK has no local participant before that."""
        for method in ["clock.start_timer", "clock.cancel_timer", "clock.open_app",
                       "clock.add_todo", "clock.go_home", "clock.end_session"]:
            async def handler(data: rtc.RpcInvocationData, method=method) -> str:
                params = json.loads(data.payload or "{}")
                self.rpc_calls.append((time.perf_counter(), method, params))
                return json.dumps(self.answer(method, params))
            self.room.local_participant.register_rpc_method(method, handler)

    def register(self) -> None:
        def on_text(reader: rtc.TextStreamReader, identity: str) -> None:
            async def read() -> None:
                text = ""
                async for chunk in reader:
                    text += chunk
                self.transcripts.append((identity, text))
            asyncio.ensure_future(read())

        self.room.register_text_stream_handler("lk.transcription", on_text)

        @self.room.on("participant_attributes_changed")
        def _attrs(changed: dict, p: rtc.Participant) -> None:
            if "lk.agent.state" in changed:
                self.states.append((time.perf_counter(), changed["lk.agent.state"]))

        @self.room.on("track_subscribed")
        def _track(track: rtc.Track, *_: object) -> None:
            if track.kind == rtc.TrackKind.KIND_AUDIO:
                asyncio.ensure_future(self._listen(track))

    async def _listen(self, track: rtc.Track) -> None:
        async for ev in rtc.AudioStream(track):
            samples = np.frombuffer(ev.frame.data, dtype=np.int16)
            now = time.perf_counter()
            if samples.size and float(np.sqrt(np.mean(samples.astype(np.float64) ** 2))) > LOUD:
                if self.bursts and now - self.bursts[-1][1] < 0.3:
                    self.bursts[-1][1] = now
                else:
                    self.bursts.append([now, now])

    def bursts_after(self, t: float) -> list[list[float]]:
        return [b for b in self.bursts if b[0] > t]


async def speak(source: rtc.AudioSource, frames: list[rtc.AudioFrame]) -> float:
    """Feed frames at real time; returns the moment the last one went out."""
    start = time.perf_counter()
    for i, f in enumerate(frames):
        await source.capture_frame(f)
        ahead = start + (i + 1) * 0.02 - time.perf_counter()
        if ahead > 0:
            await asyncio.sleep(ahead)
    return time.perf_counter()


async def silence(source: rtc.AudioSource, seconds: float) -> None:
    frames = pcm_to_frames(b"\x00\x00" * int(24000 * seconds))
    await speak(source, frames)


async def wait_turn(clock: Clock, after: float, source: rtc.AudioSource) -> None:
    """Keep feeding silence until the agent has spoken and gone quiet, or the limit."""
    deadline = after + TURN_LIMIT_S
    while time.perf_counter() < deadline:
        await silence(source, 0.2)
        bursts = clock.bursts_after(after)
        if bursts and time.perf_counter() - bursts[-1][1] > QUIET_S:
            # the acknowledgment alone is not the end of a Lifey turn
            if any(b[1] - b[0] >= ACK_MAX_S for b in bursts) or clock.rpc_calls and clock.rpc_calls[-1][0] > after:
                return


async def run(token_url: str, agent: str) -> dict:
    load = os.getloadavg()[0]
    print(f"load average {load:.1f}" + ("  (above 50: this run is not valid)" if load > 50 else ""))
    tok = httpx.get(token_url, params={"agent": agent}, timeout=5).json()
    print(f"room {tok['room']} as {tok['identity']}")

    voice = KokoroTTS(voice=SPEAKER_VOICE)
    lines = [(t, "lifey") for t in LIFEY_LINES] + [(t, "command") for t in COMMAND_LINES]
    rendered = {t: pcm_to_frames(await voice.render_async(t)) for t, _ in lines}

    room = rtc.Room()
    clock = Clock(room)
    clock.register()
    await room.connect(tok["url"], tok["token"])
    clock.register_rpc()
    source = rtc.AudioSource(24000, 1)
    track = rtc.LocalAudioTrack.create_audio_track("mic", source)
    await room.local_participant.publish_track(
        track, rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_MICROPHONE)
    )

    # wait for the agent to say it is listening
    t0 = time.perf_counter()
    def agent_ready() -> bool:
        # an agent from a warm process arrives already listening: no change event
        now = [p.attributes.get("lk.agent.state") for p in room.remote_participants.values()]
        return any(s in ("listening", "idle") for s in now) or any(s in ("listening", "idle") for _, s in clock.states)

    while not agent_ready() and time.perf_counter() - t0 < 20:
        await silence(source, 0.2)
    joined_s = time.perf_counter() - t0
    print(f"agent listening after {joined_s:.1f} s")
    await silence(source, 1.0)

    turns = []
    for text, kind in lines:
        rpc_before = len(clock.rpc_calls)
        end = await speak(source, rendered[text])
        await wait_turn(clock, end, source)
        bursts = clock.bursts_after(end)
        first = bursts[0][0] - end if bursts else None
        real = [b for b in bursts if b[1] - b[0] >= ACK_MAX_S]
        answer = real[0][0] - end if real else None
        rpc = clock.rpc_calls[rpc_before:]
        turn = {
            "text": text, "kind": kind,
            "first_sound_s": round(first, 2) if first is not None else None,
            "answer_s": round(answer, 2) if answer is not None else None,
            "rpc": [{"method": m, "params": p, "after_s": round(t - end, 2)} for t, m, p in rpc],
            "acked": bool(bursts and bursts[0][1] - bursts[0][0] < ACK_MAX_S and len(bursts) > 1),
        }
        turns.append(turn)
        print(json.dumps(turn))
        await silence(source, 1.5)

    await room.disconnect()

    def med(xs):
        xs = [x for x in xs if x is not None]
        return round(statistics.median(xs), 2) if xs else None

    lifey = [t for t in turns if t["kind"] == "lifey"]
    cmds = [t for t in turns if t["kind"] == "command"]
    summary = {
        "first_sound_median_s": med([t["first_sound_s"] for t in turns]),
        "lifey_answer_median_s": med([t["answer_s"] for t in lifey]),
        "command_rpc_median_s": med([t["rpc"][0]["after_s"] if t["rpc"] else None for t in cmds]),
        "command_spoken_median_s": med([t["first_sound_s"] for t in cmds]),
    }
    return {
        "at": datetime.now().isoformat(timespec="seconds"),
        "load": round(load, 1), "valid": load <= 50, "agent": agent,
        "speaker_voice": SPEAKER_VOICE, "agent_listening_after_s": round(joined_s, 1),
        "summary": summary, "turns": turns,
        "transcripts": clock.transcripts,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--token-url", default="http://localhost:5180/api/voice/token")
    ap.add_argument("--agent", default="main")
    args = ap.parse_args()
    result = asyncio.run(run(args.token_url, args.agent))
    RESULTS.mkdir(parents=True, exist_ok=True)
    out = RESULTS / f"{datetime.now():%Y-%m-%d-%H%M%S}-gap.json"
    out.write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result["summary"], indent=2))
    print(f"written {out}")


if __name__ == "__main__":
    main()
