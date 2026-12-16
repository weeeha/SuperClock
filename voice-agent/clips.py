"""Short lines rendered once at start-up and played without the brain.

ACK_LINES fill the gap when Lifey is slow to start (spec section 5.1, "The
acknowledgment"); BRAIN_DOWN_LINE is spoken when OpenClaw fails.
"""

from __future__ import annotations

from collections.abc import Iterable

from livekit import rtc

ACK_LINES = ("Mm.", "Okay.", "One sec.")
BRAIN_DOWN_LINE = "I can't reach my model right now."

SAMPLE_RATE = 24000
FRAME_MS = 20
SAMPLES_PER_FRAME = SAMPLE_RATE * FRAME_MS // 1000


def pcm_to_frames(pcm: bytes, sample_rate: int = SAMPLE_RATE) -> list[rtc.AudioFrame]:
    """16-bit mono PCM cut into 20 ms frames; the last one is padded with silence."""
    per = sample_rate * FRAME_MS // 1000
    step = per * 2
    frames = []
    for off in range(0, len(pcm), step):
        chunk = pcm[off : off + step]
        if len(chunk) < step:
            chunk = chunk + b"\x00" * (step - len(chunk))
        frames.append(rtc.AudioFrame(chunk, sample_rate, 1, per))
    return frames


async def prerender(voice, lines: Iterable[str]) -> dict[str, list[rtc.AudioFrame]]:
    """Each line through Kokoro once, as frames ready for `session.say(audio=...)`."""
    out: dict[str, list[rtc.AudioFrame]] = {}
    for line in lines:
        out[line] = pcm_to_frames(await voice.render_async(line))
    return out


async def play(frames: list[rtc.AudioFrame]):
    """The frames as the async iterable `session.say(audio=...)` takes."""
    for f in frames:
        yield f
