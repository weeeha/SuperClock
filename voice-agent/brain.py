"""Lifey (or any OpenClaw agent) as the brain, through OpenClaw's OpenAI-style endpoint.

The gateway token is read from ~/.openclaw/openclaw.json when the agent starts.
It is never logged, never printed and never sent anywhere but the loopback gateway.

OpenClaw keeps the conversation itself when a call carries a session key (the
OpenAI `user` field): measured on 2026-11-14 at about 1.1 s per reply, against
2.0 to 2.4 s when the caller resends the history. So each call sends only what
Lifey has not seen yet (`trim_for_brain`).
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path

import httpx

OPENCLAW_URL = os.getenv("OPENCLAW_URL", "http://127.0.0.1:18789/v1")
OPENCLAW_CONFIG = Path.home() / ".openclaw/openclaw.json"


class BrainNotConfigured(RuntimeError):
    pass


def gateway_token(config_path: Path = OPENCLAW_CONFIG) -> str:
    try:
        token = json.loads(Path(config_path).read_text())["gateway"]["auth"]["token"]
    except (OSError, ValueError, KeyError, TypeError):
        token = None
    if not isinstance(token, str) or not token:
        raise BrainNotConfigured(f"no gateway.auth.token in {config_path}")
    return token


def model_id(agent_id: str) -> str:
    return f"openclaw/{agent_id}"


def session_key(device_id: str, agent_id: str) -> str:
    return f"superclock:{device_id}:{agent_id}"


async def agent_available(
    agent_id: str, *, base_url: str, token: str, client: httpx.AsyncClient | None = None
) -> bool:
    """True when OpenClaw lists openclaw/<agent_id>. False on any failure."""
    own = client is None
    c = client or httpx.AsyncClient()
    try:
        r = await c.get(f"{base_url}/models", headers={"authorization": f"Bearer {token}"}, timeout=5.0)
        if r.status_code != 200:
            return False
        ids = {m.get("id") for m in r.json().get("data", [])}
        return model_id(agent_id) in ids
    except Exception:
        return False
    finally:
        if own:
            await c.aclose()


@dataclass(frozen=True)
class Turn:
    id: str
    role: str  # "user" or "assistant"
    text: str


def trim_for_brain(turns: list[Turn], router_ids: set[str]) -> list[Turn]:
    """Everything after the last reply that came from the brain (router replies don't count)."""
    for i in range(len(turns) - 1, -1, -1):
        t = turns[i]
        if t.role == "assistant" and t.id not in router_ids:
            return turns[i + 1 :]
    return list(turns)
