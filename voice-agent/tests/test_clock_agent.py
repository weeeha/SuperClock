import pytest
from livekit.agents import llm

from clock_agent import LoggingLink, brain_context, handle_turn, routed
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


# Not in the plan's list: preemptive generation (on by default in LiveKit
# Agents 1.8.12) runs the brain on the preflight transcript before
# on_user_turn_completed, so the brain node checks the router itself.
@pytest.mark.parametrize("text", ["Ten minute timer.", "Thank you.", "go home", "timer for a bit"])
def test_router_turns_are_kept_from_the_brain(text):
    assert routed(text)


def test_conversation_is_not_routed():
    assert not routed("What should I cook tonight?")


def test_the_brain_sees_instructions_and_only_what_it_has_not_seen():
    ctx = llm.ChatContext.empty()
    ctx.add_message(role="system", content="old system line")
    ctx.add_message(role="user", content="hi", id="1")
    ctx.add_message(role="assistant", content="hello", id="2")
    ctx.add_message(role="user", content="ten minute timer", id="3")
    ctx.add_message(role="assistant", content="Ten minutes, starting now.", id="4")
    ctx.add_message(role="user", content="what should I cook?", id="5")
    out = brain_context(ctx, router_ids={"4"}, instructions="spoken style")
    msgs = [(m.role, m.text_content) for m in out.items]
    assert msgs == [
        ("system", "spoken style"),
        ("user", "ten minute timer"),
        ("assistant", "Ten minutes, starting now."),
        ("user", "[spoken style] what should I cook?"),
    ]


def test_the_style_rides_on_the_newest_user_line_only():
    # Plan Task 14 (2026-11-14, docs/drafts/live-voice/results/*-style.json): Lifey
    # follows the style only when it is both the system line and a bracketed
    # prefix on the message; the system line alone gave 0 of 5 short openers.
    ctx = llm.ChatContext.empty()
    ctx.add_message(role="user", content="hi", id="1")
    out = brain_context(ctx, router_ids=set(), instructions="be brief")
    assert [m.text_content for m in out.items] == ["be brief", "[be brief] hi"]


# ---- the brain node, driven with a fake brain in place of OpenClaw

import asyncio

import clock_agent
from livekit.agents import Agent, FlushSentinel
from clips import ACK_LINES


def _ctx(user_text):
    ctx = llm.ChatContext.empty()
    ctx.add_message(role="user", content=user_text, id="u1")
    return ctx


def _agent(monkeypatch, brain, *, ack_ms=0, silence_s=1.0):
    monkeypatch.setattr(clock_agent, "ACK_AFTER_MS", ack_ms)
    monkeypatch.setattr(clock_agent, "BRAIN_SILENCE_S", silence_s)
    calls = {"brain": 0, "down": []}

    async def fake_llm_node(agent, ctx, tools, settings):
        calls["brain"] += 1
        assert tools == []
        async for chunk in brain():
            yield chunk

    monkeypatch.setattr(Agent.default, "llm_node", staticmethod(fake_llm_node))
    a = clock_agent.ClockAgent(LoggingLink(), M)

    async def down(why):
        calls["down"].append(why)

    monkeypatch.setattr(a, "_brain_down", down)
    return a, calls


async def _collect(gen):
    return [c async for c in gen]


async def test_a_command_never_calls_the_brain_even_preemptively(monkeypatch):
    async def brain():
        yield "should not be said"
    a, calls = _agent(monkeypatch, brain)
    assert await _collect(a.llm_node(_ctx("ten minute timer"), [], None)) == []
    assert calls["brain"] == 0


async def test_a_quick_brain_is_passed_through_without_an_acknowledgment(monkeypatch):
    async def brain():
        yield "Toast."
        yield " With jam."
    a, calls = _agent(monkeypatch, brain, ack_ms=500)
    assert await _collect(a.llm_node(_ctx("breakfast?"), [], None)) == ["Toast.", " With jam."]
    assert calls["down"] == []


async def test_a_slow_brain_gets_an_acknowledgment_first(monkeypatch):
    async def brain():
        await asyncio.sleep(0.15)
        yield "Toast."
    a, calls = _agent(monkeypatch, brain, ack_ms=30)
    out = await _collect(a.llm_node(_ctx("breakfast?"), [], None))
    assert out[0] in ACK_LINES and isinstance(out[1], FlushSentinel) and out[2:] == ["Toast."]


async def test_a_silent_brain_is_reported_down(monkeypatch):
    async def brain():
        await asyncio.sleep(5)
        yield "too late"
    a, calls = _agent(monkeypatch, brain, silence_s=0.1)
    assert await _collect(a.llm_node(_ctx("breakfast?"), [], None)) == []
    assert calls["down"] == ["TimeoutError"]


async def test_a_failing_brain_is_reported_down(monkeypatch):
    async def brain():
        raise ConnectionError("gateway down")
        yield ""
    a, calls = _agent(monkeypatch, brain)
    assert await _collect(a.llm_node(_ctx("breakfast?"), [], None)) == []
    assert calls["down"] == ["ConnectionError"]


async def test_acknowledgments_never_reach_the_transcript():
    async def text():
        for t in ["Mm.", "Toast."]:
            yield t
    assert await _collect(clock_agent._without_acks(text())) == ["Toast."]
