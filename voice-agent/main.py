"""SuperClock voice agent.

    uv run main.py console   # this Mac's mic and speakers, no LiveKit server, commands are logged
    uv run main.py dev       # joins rooms on LIVEKIT_URL (needs LIVEKIT_API_KEY / LIVEKIT_API_SECRET)

The agent joins every new room on the server (automatic dispatch). The kiosk's
participant attributes, set in its join token, say which OpenClaw agent to be
(`superclock.agent`) and which clock is talking (`superclock.device`).
"""

from __future__ import annotations

import logging

from livekit.agents import AgentServer, AgentStateChangedEvent, JobContext, cli

import clips
from brain import OPENCLAW_URL, BrainNotConfigured, agent_available, gateway_token
from clock_agent import ClockAgent, LoggingLink, RoomLink
from router import load_manifest
from stack import build_session, kokoro_engine

log = logging.getLogger("superclock.voice")
ERROR_ATTR = "superclock.voice.error"



def clock_load(server: AgentServer) -> float:
    """The worker's load as LiveKit sees it: its own jobs, not the whole Mac's CPU.

    The default reports system CPU, which on the Mac Studio sits near 0.96
    with everything else it runs, and the server then refused to dispatch
    ("no servers available") the moment a session started. One clock talks
    to this agent; a quarter per active job leaves room for four.
    """
    return min(len(server.active_jobs) * 0.25, 1.0)


server = AgentServer(load_fnc=clock_load)


@server.rtc_session()
async def entrypoint(ctx: JobContext) -> None:
    manifest = load_manifest()

    if ctx.is_fake_job():
        agent_id, device_id, link = "main", "console", LoggingLink()

        async def set_error(value: str) -> None:
            log.info("%s=%s (console)", ERROR_ATTR, value)
    else:
        await ctx.connect()
        try:
            participant = await ctx.wait_for_participant()
        except RuntimeError:
            log.info("the clock left before the agent arrived")
            return
        agent_id = participant.attributes.get("superclock.agent", "main")
        device_id = participant.attributes.get("superclock.device", "unknown")
        link = RoomLink(ctx.room, participant.identity)

        async def set_error(value: str) -> None:
            await ctx.room.local_participant.set_attributes({ERROR_ATTR: value})

    try:
        available = await agent_available(agent_id, base_url=OPENCLAW_URL, token=gateway_token())
        missing = "no_agent"
    except BrainNotConfigured as e:
        log.warning("%s", e)
        available, missing = False, "brain"
    log.info("session agent=%s device=%s brain=%s", agent_id, device_id, "yes" if available else missing)
    if not available:
        # Commands still work; the brain node says nothing.
        await set_error(missing)

    rendered = await clips.prerender(kokoro_engine(), [clips.BRAIN_DOWN_LINE])
    if available:
        session = build_session(agent_id, device_id)
    else:
        session = build_session(agent_id, device_id, with_brain=False)
    agent = ClockAgent(link, manifest, brain_enabled=available, clips=rendered, set_error=set_error)

    @session.on("agent_state_changed")
    def _on_state(ev: AgentStateChangedEvent) -> None:
        if ev.new_state == "speaking":
            agent.note_speaking()

    # Do not greet: the user speaks first.
    await session.start(agent=agent, room=ctx.room)


if __name__ == "__main__":
    cli.run_app(server)
