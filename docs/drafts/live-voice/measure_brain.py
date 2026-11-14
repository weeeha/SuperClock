"""Throwaway spike, 2026-11-14: how much later does the real Lifey start talking than the bare model?

Sends the same short spoken-style questions to two OpenAI-style endpoints, streaming:

  bare   llama-server on ArtPC (the brain the LiveKit spike measured at a 2.01 s reply gap)
  lifey  the OpenClaw gateway on this Mac, agent `main`, which runs on that same model

and records, per question, the time to the first word and to the end of the first
sentence. A voice that does not stream cannot start before the first sentence ends,
so that second number is the one a person at the clock would feel.

    python3 docs/drafts/live-voice/measure_brain.py
    python3 docs/drafts/live-voice/measure_brain.py --style   # plan Task 14: how to tell Lifey she is spoken

Reads the gateway token from ~/.openclaw/openclaw.json and never prints it.
All Lifey turns share one OpenClaw session, `superclock-voice-spike`.
"""

from __future__ import annotations

import http.client
import json
import os
import re
import statistics
import sys
import time
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse

SPOKEN = (
    "This is a voice conversation on a desk clock. Reply in one or two short spoken "
    "sentences. No markdown, no lists, no emoji."
)

QUESTIONS = [
    "Hey, how is it going?",
    "What is a good way to start a slow morning?",
    "Give me one idea for dinner tonight.",
    "Remind me why sleep matters, in a sentence.",
    "What should I focus on this afternoon?",
]

SENTENCE_END = re.compile(r"[.!?](\s|$)")


def gateway_token() -> str:
    cfg = json.loads((Path.home() / ".openclaw/openclaw.json").read_text())
    return (cfg.get("gateway", {}).get("auth") or {}).get("token") or ""


TARGETS = {
    "bare": {
        "url": os.getenv("LLM_URL", "http://192.168.100.2:8080/v1"),
        "model": "gemma",
        "headers": {},
        "extra": {"temperature": 0.7, "max_tokens": 200},
        "system": "You are Lifey, a warm personal assistant. " + SPOKEN,
    },
    "lifey": {
        "url": "http://127.0.0.1:18789/v1",
        "model": "openclaw/main",
        "headers": {"Authorization": f"Bearer {gateway_token()}"},
        "extra": {"user": "superclock-voice-spike"},
        "system": SPOKEN,
    },
}


TARGETS_ALL = dict(TARGETS)

# ArtPC's llama-server has one slot, so alternating targets evicts the other's cached
# prompt on every call. ONLY=lifey (or ONLY=bare) runs one target back to back, which
# is the warm case: nothing else used the model between two turns of a conversation.
if os.getenv("ONLY"):
    TARGETS = {os.environ["ONLY"]: TARGETS[os.environ["ONLY"]]}


def ask(target: dict, question: str, timeout: float = 180.0, messages: list[dict] | None = None) -> dict:
    u = urlparse(target["url"])
    body = json.dumps(
        {
            "model": target["model"],
            "stream": True,
            "messages": messages
            or [
                {"role": "system", "content": target["system"]},
                {"role": "user", "content": question},
            ],
            **target["extra"],
        }
    )
    conn = http.client.HTTPConnection(u.hostname, u.port, timeout=timeout)
    t0 = time.perf_counter()
    conn.request(
        "POST",
        u.path.rstrip("/") + "/chat/completions",
        body=body,
        headers={"Content-Type": "application/json", **target["headers"]},
    )
    resp = conn.getresponse()
    if resp.status != 200:
        return {"error": f"HTTP {resp.status}: {resp.read(300).decode(errors='replace')}"}
    text = ""
    first_word = first_sentence = None
    tool_calls = 0
    error = None
    for raw in resp:
        line = raw.decode(errors="replace").strip()
        if not line.startswith("data:"):
            continue
        payload = line[5:].strip()
        if payload == "[DONE]":
            break
        try:
            chunk = json.loads(payload)
        except json.JSONDecodeError:
            continue
        if "error" in chunk:
            error = json.dumps(chunk["error"])[:300]
            continue
        for choice in chunk.get("choices", []):
            delta = choice.get("delta") or {}
            if delta.get("tool_calls"):
                tool_calls += 1
            piece = delta.get("content") or ""
            if not piece:
                continue
            now = time.perf_counter() - t0
            text += piece
            if first_word is None and text.strip():
                first_word = now
            if first_sentence is None and SENTENCE_END.search(text.strip()):
                first_sentence = now
    total = time.perf_counter() - t0
    conn.close()
    out = {
        "first_word_s": first_word,
        "first_sentence_s": first_sentence if first_sentence is not None else (total if text.strip() else None),
        "total_s": total,
        "chars": len(text),
        "tool_call_chunks": tool_calls,
        "reply": text.strip()[:240],
        "full": text.strip(),
    }
    if error:
        out["error"] = error
    return out


def median(rows: list[dict], key: str) -> float | None:
    vals = [r[key] for r in rows if r.get(key) is not None]
    return round(statistics.median(vals), 2) if vals else None


def main() -> None:
    load = os.getloadavg()[0]
    print(f"Mac load {load:.1f}; {len(QUESTIONS)} questions per target\n", flush=True)
    results: dict[str, list[dict]] = {name: [] for name in TARGETS}
    for question in QUESTIONS:
        for name, target in TARGETS.items():
            row = ask(target, question)
            row["question"] = question
            results[name].append(row)
            if "error" in row and row.get("first_word_s") is None:
                print(f"{name:5}  FAILED  {row['error']}", flush=True)
                continue
            print(
                f"{name:5}  first word {row['first_word_s']:.2f} s  first sentence "
                f"{row['first_sentence_s']:.2f} s  whole reply {row['total_s']:.2f} s  | {row['reply'][:70]}",
                flush=True,
            )
    summary = {
        name: {
            "answered": sum(1 for r in rows if r.get("first_word_s") is not None),
            "median_first_word_s": median(rows, "first_word_s"),
            "median_first_sentence_s": median(rows, "first_sentence_s"),
            "median_total_s": median(rows, "total_s"),
        }
        for name, rows in results.items()
    }
    print("\n" + json.dumps(summary, indent=2))
    out_dir = Path(__file__).parent / "results"
    out_dir.mkdir(exist_ok=True)
    out = out_dir / f"{datetime.now():%Y-%m-%d-%H%M%S}-brain.json"
    out.write_text(
        json.dumps({"load_start": load, "load_end": os.getloadavg()[0], "summary": summary, "turns": results}, indent=2)
    )
    print(f"\nwrote {out}")


# ---- plan Task 14: three ways to tell Lifey she is being spoken

# Same text as voice-agent/stack.py SPOKEN_STYLE.
VOICE_STYLE = (
    "This is a spoken conversation through a small desk clock. "
    "Answer in short spoken sentences, two or three at most. "
    "Start with a very short first sentence. No markdown, no lists, no emoji."
)
MARKDOWN = re.compile(r"\*\*|__|^\s*[-*+]\s|^\s*\d+[.)]\s|^#|`", re.M)


def score(text: str) -> dict:
    sentences = [x for x in re.split(r"(?<=[.!?])\s+", text.strip()) if x.strip()]
    first = sentences[0] if sentences else ""
    return {
        "first_sentence_words": len(first.split()),
        "sentences": len(sentences),
        "markdown": bool(MARKDOWN.search(text)),
    }


def style_main() -> None:
    load = os.getloadavg()[0]
    lifey = dict(TARGETS_ALL["lifey"])
    stamp = datetime.now().strftime("%H%M%S")
    variants = {
        "system": lambda q: [{"role": "system", "content": VOICE_STYLE}, {"role": "user", "content": q}],
        "prefix": lambda q: [{"role": "user", "content": f"[{VOICE_STYLE}] {q}"}],
        "both": lambda q: [{"role": "system", "content": VOICE_STYLE}, {"role": "user", "content": f"[{VOICE_STYLE}] {q}"}],
    }
    print(f"Mac load {load:.1f}; {len(QUESTIONS)} questions per variant\n", flush=True)
    results: dict[str, list[dict]] = {}
    for name, build in variants.items():
        target = {**lifey, "extra": {"user": f"superclock-voice-style-{name}-{stamp}"}}
        rows = []
        for q in QUESTIONS:
            row = ask(target, q, messages=build(q))
            row.update(score(row.get("full", "")), question=q)
            rows.append(row)
            print(f"{name:6} {row.get('first_sentence_s') or 0:5.2f} s  words1={row['first_sentence_words']:2} "
                  f"sent={row['sentences']:2} md={row['markdown']!s:5} | {row.get('reply', row.get('error', ''))[:80]}", flush=True)
        results[name] = rows
    summary = {}
    for name, rows in results.items():
        ok = [r for r in rows if r.get("full")]
        summary[name] = {
            "answered": len(ok),
            "median_first_sentence_s": median(ok, "first_sentence_s"),
            "short_opener_share": f"{sum(1 for r in ok if r['first_sentence_words'] <= 4)}/{len(rows)}",
            "median_sentences": statistics.median([r["sentences"] for r in ok]) if ok else None,
            "markdown_replies": sum(1 for r in ok if r["markdown"]),
        }
    print("\n" + json.dumps(summary, indent=2))
    out = Path(__file__).parent / "results" / f"{datetime.now():%Y-%m-%d-%H%M%S}-style.json"
    for rows in results.values():
        for r in rows:
            r.pop("full", None)
    out.write_text(json.dumps({"load_start": load, "load_end": os.getloadavg()[0], "summary": summary, "turns": results}, indent=2))
    print(f"\nwrote {out}")


if __name__ == "__main__":
    if "--style" in sys.argv:
        sys.exit(style_main())
    sys.exit(main())
