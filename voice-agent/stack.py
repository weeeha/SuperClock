"""Local voice stack for the clock. Every model runs on Nick's machines; no paid calls.

    ears   whisper-server on the Mac      (large-v3-turbo, OpenAI-style path, :8891)
    voice  Kokoro-82M inside this process (one dedicated thread, see kokoro_tts.py)
    brain  OpenClaw on the Mac            (Lifey or another agent, :18789, Gemma on ArtPC behind it)

Ported from the Interview Simulator spike's local_stack.py: the persona, the
CV reading and the Qwen voice are gone; the silence policy and the sentence
splitter are kept as they were measured.
"""

from __future__ import annotations

import os
import re

import httpx
from livekit.agents import APIConnectOptions, AgentSession, SessionConnectOptions, tokenize, tts
from livekit.agents.voice.turn import TurnHandlingOptions
from livekit.plugins import openai, silero

from brain import OPENCLAW_URL, gateway_token, model_id, session_key

STT_URL = os.getenv("STT_URL", "http://127.0.0.1:8891/v1")
# Any name except "whisper-1": that one makes the plugin ask for verbose_json.
STT_MODEL = os.getenv("STT_MODEL", "whisper-large-v3-turbo")
KOKORO_VOICE = os.getenv("KOKORO_VOICE", "af_heart")
MIN_SENTENCE_LEN = int(os.getenv("MIN_SENTENCE_LEN", "5"))

SPOKEN_STYLE = (
    "This is a spoken conversation through a small desk clock. "
    "Answer in short spoken sentences, two or three at most. "
    "Start with a very short first sentence. No markdown, no lists, no emoji."
)


def silence_policy() -> TurnHandlingOptions:
    """How long the agent waits in silence before it takes its turn.

    `min_delay` is counted from the end of detected speech and adds its full
    length to every reply gap; 0.5 s is what the spike measured with.
    """
    return {
        "turn_detection": "vad",
        "endpointing": {
            "min_delay": float(os.getenv("ENDPOINT_MIN_DELAY", "0.5")),
            "max_delay": float(os.getenv("ENDPOINT_MAX_DELAY", "3.0")),
        },
        # VAD interruption, never "adaptive": left on auto, LiveKit Agents tries
        # LiveKit's hosted interruption model, and nothing of the clock's leaves the house.
        "interruption": {"mode": "vad"},
    }


# ---------------------------------------------------------------- what reaches the voice

_EMOJI = re.compile(
    "[\U0001f000-\U0001faff\U00002600-\U000027bf\U00002b00-\U00002bff\U0000fe00-\U0000fe0f\U0000200d\U000020e3]+"
)
_MD = [
    (re.compile(r"```.*?```", re.S), " "),
    (re.compile(r"`([^`]*)`"), r"\1"),
    (re.compile(r"!?\[([^\]]*)\]\([^)]*\)"), r"\1"),
    (re.compile(r"(\*\*|__)(.+?)\1"), r"\2"),
    (re.compile(r"(?<!\w)[*_](\S(?:.*?\S)?)[*_](?!\w)"), r"\1"),
    (re.compile(r"^\s{0,3}#{1,6}\s*", re.M), ""),
    (re.compile(r"^\s*(?:[-*+]|\d+[.)])\s+", re.M), ""),
    (re.compile(r"^\s*>\s?", re.M), ""),
]


def speakable(text: str) -> str:
    """Text with markdown emphasis, headings, list markers, code ticks and emoji removed."""
    for pattern, repl in _MD:
        text = pattern.sub(repl, text)
    text = _EMOJI.sub("", text)
    return " ".join(text.split())


async def speakable_transform(chunks):
    """A LiveKit tts text transform that runs `speakable` on each chunk, keeping its edge spaces."""
    async for chunk in chunks:
        lead = chunk[: len(chunk) - len(chunk.lstrip())]
        trail = chunk[len(chunk.rstrip()) :]
        core = speakable(chunk)
        yield f"{lead}{core}{trail}" if core else lead or trail


# LiveKit's own filters see the stream with context (an emphasis split across
# chunks); `speakable_transform` catches what is left within a chunk.
TTS_TEXT_TRANSFORMS = ["filter_markdown", "filter_emoji", speakable_transform]


# ---------------------------------------------------------------- the parts

_ENGINE = None


def kokoro_engine():
    """The one Kokoro engine of this process: the voice and the pre-rendered clips share its thread."""
    global _ENGINE
    if _ENGINE is None:
        from kokoro_tts import KokoroTTS

        _ENGINE = KokoroTTS(voice=KOKORO_VOICE)
    return _ENGINE


def build_voice() -> tts.TTS:
    # LiveKit's default splitter glues any sentence under 20 characters onto the
    # next one, so "Okay." would wait for the whole following sentence. Letting
    # short sentences through on their own is what makes a short opener audible early.
    return tts.StreamAdapter(
        tts=kokoro_engine(),
        sentence_tokenizer=tokenize.blingfire.SentenceTokenizer(
            min_sentence_len=MIN_SENTENCE_LEN, retain_format=True
        ),
    )


def build_brain(agent_id: str, device_id: str) -> openai.LLM:
    # No temperature: the OpenClaw agent's own settings apply.
    return openai.LLM(
        model=model_id(agent_id),
        base_url=OPENCLAW_URL,
        api_key=gateway_token(),
        user=session_key(device_id, agent_id),
        timeout=httpx.Timeout(60.0, connect=5.0),
    )


def build_ears() -> openai.STT:
    return openai.STT(model=STT_MODEL, base_url=STT_URL, api_key="local", language="en")


# The brain is never retried: with a session key a retry hands Lifey the same
# turn twice. Its per-read timeout is long because OpenClaw holds the stream
# open, silent, while ArtPC wakes (33 to 60 s measured); the agent's own
# BRAIN_SILENCE_S limit (clock_agent.py) is the one that speaks up.
BRAIN_CONN = APIConnectOptions(max_retry=0, timeout=60.0)


def build_session(agent_id: str, device_id: str, *, with_brain: bool = True) -> AgentSession:
    # Without a brain (no such OpenClaw agent, or no gateway token) the session
    # still hears and still runs commands: on_user_turn_completed comes first.
    return AgentSession(
        vad=silero.VAD.load(),
        stt=build_ears(),
        llm=build_brain(agent_id, device_id) if with_brain else None,
        tts=build_voice(),
        turn_handling=silence_policy(),
        tts_text_transforms=TTS_TEXT_TRANSFORMS,
        user_away_timeout=None,
        conn_options=SessionConnectOptions(llm_conn_options=BRAIN_CONN),
    )
