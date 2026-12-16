"""The clock's voice agent: commands run on the clock, everything else goes to Lifey.

Each finished user turn goes through `handle_turn` first. A command is sent to
the kiosk over LiveKit RPC and confirmed in a fixed phrase; the brain is not
called. A phantom (whisper's "Thank you." from silence) is dropped. Anything
else is conversation, answered by the OpenClaw agent the kiosk asked for.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import random
import time
from collections.abc import AsyncIterable, Awaitable, Callable
from typing import Protocol

from livekit import rtc
from livekit.agents import Agent, FlushSentinel, StopResponse, llm
from livekit.agents.voice import ModelSettings

from brain import Turn, trim_for_brain
from clips import ACK_LINES, BRAIN_DOWN_LINE, play
from router import confirmation, is_phantom, match
from stack import SPOKEN_STYLE

log = logging.getLogger("superclock.voice")

ACK_AFTER_MS = int(os.getenv("ACK_AFTER_MS", "700"))
BRAIN_SILENCE_S = float(os.getenv("BRAIN_SILENCE_S", "20"))
RPC_TIMEOUT_S = 5.0


# ---------------------------------------------------------------- the link to the clock


class ClockLink(Protocol):
    async def call(self, rpc: str, params: dict) -> dict: ...


class LoggingLink:
    """Console mode: no clock, every command says yes and is logged."""

    async def call(self, rpc: str, params: dict) -> dict:
        log.info("command %s %s (console, not sent)", rpc, json.dumps(params))
        return {"ok": True, **params}


class RoomLink:
    """LiveKit RPC to the kiosk participant. Any failure is an answer, never a raise."""

    def __init__(self, room: rtc.Room, identity: str) -> None:
        self._room, self._identity = room, identity

    async def call(self, rpc: str, params: dict) -> dict:
        try:
            raw = await self._room.local_participant.perform_rpc(
                destination_identity=self._identity,
                method=rpc,
                payload=json.dumps(params),
                response_timeout=RPC_TIMEOUT_S,
            )
            answer = json.loads(raw)
            if isinstance(answer, dict) and isinstance(answer.get("ok"), bool):
                return answer
        except Exception as e:  # noqa: BLE001 - the clock's answer is data, any failure is "link"
            log.warning("command %s failed on the link: %s", rpc, type(e).__name__)
        return {"ok": False, "reason": "link"}


# ---------------------------------------------------------------- one turn


def routed(text: str) -> bool:
    """True when the turn belongs to the clock (a command or a phantom), never to the brain."""
    return is_phantom(text) or match(text) is not None


async def handle_turn(text: str, link: ClockLink, manifest: dict) -> str | None:
    """The sentence to speak for a clock turn, "" to say nothing, None when it is Lifey's."""
    if is_phantom(text):
        return ""
    command = match(text)
    if command is None:
        return None
    spec = next((c for c in manifest["commands"] if c["name"] == command.name), None)
    if spec is None:
        return manifest["fallback"]
    if spec["rpc"] is None:
        return confirmation(manifest, command, {"ok": True})
    try:
        result = await link.call(spec["rpc"], command.params)
    except Exception as e:  # noqa: BLE001
        log.warning("command %s raised: %s", spec["rpc"], type(e).__name__)
        result = {"ok": False, "reason": "link"}
    return confirmation(manifest, command, result)


def _latest_user_text(chat_ctx: llm.ChatContext) -> str:
    for item in reversed(chat_ctx.items):
        if getattr(item, "type", None) == "message" and item.role == "user":
            return item.text_content or ""
    return ""


def brain_context(chat_ctx: llm.ChatContext, router_ids: set[str], instructions: str) -> llm.ChatContext:
    """The instructions plus what the brain has not seen yet. OpenClaw keeps the rest itself."""
    turns = [
        Turn(item.id, item.role, item.text_content or "")
        for item in chat_ctx.items
        if getattr(item, "type", None) == "message" and item.role in ("user", "assistant")
    ]
    out = llm.ChatContext.empty()
    out.add_message(role="system", content=instructions)
    unseen = trim_for_brain(turns, router_ids)
    last_user = max((i for i, t in enumerate(unseen) if t.role == "user"), default=-1)
    for i, t in enumerate(unseen):
        # The style rides on the newest user line as well as the system line:
        # measured 2026-11-14 (plan Task 14), Lifey keeps to it only with both.
        text = f"[{instructions}] {t.text}" if i == last_user else t.text
        out.add_message(role=t.role, content=text, id=t.id)
    return out


def _has_text(chunk: object) -> bool:
    if isinstance(chunk, str):
        return bool(chunk.strip())
    delta = getattr(chunk, "delta", None)
    return bool(delta is not None and (delta.content or "").strip())


# ---------------------------------------------------------------- the agent


class ClockAgent(Agent):
    def __init__(
        self,
        link: ClockLink,
        manifest: dict,
        *,
        brain_enabled: bool = True,
        clips: dict[str, list[rtc.AudioFrame]] | None = None,
        set_error: Callable[[str], Awaitable[None]] | None = None,
    ) -> None:
        super().__init__(instructions=SPOKEN_STYLE)
        self._link = link
        self._manifest = manifest
        self._brain_enabled = brain_enabled
        self._clips = clips or {}
        self._set_error = set_error
        self._router_ids: set[str] = set()
        self._error = ""
        self._turn_kind = ""
        self._turn_text = ""
        self._turn_ended_at = 0.0

    # -- turns

    async def on_user_turn_completed(self, turn_ctx: llm.ChatContext, new_message: llm.ChatMessage) -> None:
        text = new_message.text_content or ""
        self._turn_ended_at = time.perf_counter()
        self._turn_text = text
        spoken = await handle_turn(text, self._link, self._manifest)
        if spoken is None:
            self._turn_kind = "lifey" if self._brain_enabled else "no_brain"
            return
        if spoken == "":
            self._turn_kind = "phantom"
            log.info("turn kind=phantom text=%r", text)
            raise StopResponse()  # the user message is not added to the context
        self._turn_kind = "command"
        # StopResponse keeps the user line out of the context, so both lines go in
        # here: Lifey reads them on her next turn and knows what the clock did.
        ctx = self.chat_ctx.copy()
        ctx.insert(new_message)
        reply = ctx.add_message(role="assistant", content=spoken)
        self._router_ids.add(reply.id)
        await self.update_chat_ctx(ctx)
        self.session.say(spoken, add_to_chat_ctx=False)
        raise StopResponse()

    def note_speaking(self) -> None:
        """Called when the agent starts speaking: one log line per turn."""
        if not self._turn_kind:
            return
        ms = (time.perf_counter() - self._turn_ended_at) * 1000
        log.info("turn kind=%s text=%r ms_to_first_audio=%.0f", self._turn_kind, self._turn_text, ms)
        self._turn_kind = ""

    # -- the brain

    async def llm_node(
        self, chat_ctx: llm.ChatContext, tools: list[llm.Tool], model_settings: ModelSettings
    ) -> AsyncIterable[llm.ChatChunk | str | FlushSentinel]:
        # Preemptive generation calls this before on_user_turn_completed has seen
        # the turn, so a command is refused here as well.
        if not self._brain_enabled or routed(_latest_user_text(chat_ctx)):
            return
        ctx = brain_context(chat_ctx, self._router_ids, self.instructions)
        # Lifey is never offered clock tools (spec section 3): an empty list.
        stream = Agent.default.llm_node(self, ctx, [], model_settings)
        it = stream.__aiter__()
        started = time.monotonic()
        deadline = started + BRAIN_SILENCE_S
        ack_at = started + ACK_AFTER_MS / 1000
        acked = ACK_AFTER_MS <= 0
        pending: asyncio.Future | None = None
        held: list = []
        try:
            # Wait for the first chunk that carries text, without ever cancelling
            # the stream's own read (a cancelled read would end the stream).
            while True:
                if pending is None:
                    pending = asyncio.ensure_future(it.__anext__())
                now = time.monotonic()
                if now >= deadline:
                    raise TimeoutError
                wait = deadline - now if acked else min(deadline, ack_at) - now
                done, _ = await asyncio.wait({pending}, timeout=max(wait, 0))
                if not done:
                    if not acked and time.monotonic() >= ack_at:
                        # Audio before Lifey's first word. A separate session.say would
                        # queue behind this reply, so the line is part of it, as its own segment.
                        acked = True
                        yield random.choice(ACK_LINES)
                        yield FlushSentinel()
                    continue
                chunk = pending.result()
                pending = None
                held.append(chunk)
                if _has_text(chunk):
                    break
        except StopAsyncIteration:
            await self._brain_down("nothing")
            return
        except Exception as e:  # noqa: BLE001 - TimeoutError or the gateway's error; CancelledError passes
            if pending is not None:
                pending.cancel()
                await asyncio.gather(pending, return_exceptions=True)
                pending = None
            try:
                await stream.aclose()
            except Exception:  # noqa: BLE001
                pass
            await self._brain_down(type(e).__name__)
            return
        finally:
            if pending is not None and not pending.done():
                pending.cancel()
        for chunk in held:
            yield chunk
        try:
            async for chunk in it:
                yield chunk
        except Exception as e:  # noqa: BLE001
            log.warning("brain stream broke mid-reply: %s", type(e).__name__)
            return
        await self._mark_error("")

    def transcription_node(self, text: AsyncIterable[str], model_settings: ModelSettings):
        """The acknowledgment is heard, not shown: it never reaches the transcript."""
        return Agent.default.transcription_node(self, _without_acks(text), model_settings)

    async def _brain_down(self, why: str) -> None:
        log.warning("brain failed (%s)", why)
        await self._mark_error("brain")
        frames = self._clips.get(BRAIN_DOWN_LINE)
        if frames:
            self.session.say(BRAIN_DOWN_LINE, audio=play(frames), add_to_chat_ctx=False)
        else:
            self.session.say(BRAIN_DOWN_LINE, add_to_chat_ctx=False)

    async def _mark_error(self, value: str) -> None:
        if value == self._error or self._set_error is None:
            self._error = value
            return
        self._error = value
        try:
            await self._set_error(value)
        except Exception as e:  # noqa: BLE001
            log.warning("could not set the error attribute: %s", type(e).__name__)


async def _without_acks(text: AsyncIterable[str]) -> AsyncIterable[str]:
    async for chunk in text:
        if str(chunk).strip() in ACK_LINES:
            continue
        yield chunk
