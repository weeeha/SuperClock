"""Spoken clock commands, matched before anything reaches Lifey.

The design (docs/superpowers/specs/2026-11-14-live-voice-design.md, section 3)
keeps commands away from the brain: asked for a timer, Lifey looped on her own
cron tool for 179 s. So each finished user turn is checked here first. A match
runs on the clock; anything else is conversation.

The command names, RPC ids, spoken confirmations and spoken app names live in
src/shared/voice-commands.json, which the kiosk's handlers are tested against too.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

MANIFEST_PATH = Path(__file__).resolve().parent.parent / "src/shared/voice-commands.json"
TODO_TITLE_MAX = 80


@dataclass(frozen=True)
class Command:
    name: str
    params: dict = field(default_factory=dict)


@lru_cache(maxsize=1)
def _manifest_text() -> str:
    return MANIFEST_PATH.read_text()


def load_manifest() -> dict:
    return json.loads(_manifest_text())


# ---------------------------------------------------------------- normalising

_PUNCT = re.compile(r"[^\w\s'\-]")


def normalise(text: str) -> str:
    """Lowercase, punctuation gone (apostrophes and hyphens kept), one space, no 'please'."""
    t = text.lower().replace("’", "'").replace("‘", "'")
    t = _PUNCT.sub(" ", t)
    t = " ".join(t.split())
    t = re.sub(r"^please\s+", "", t)
    t = re.sub(r"\s+please$", "", t)
    return "" if t == "please" else t


# ---------------------------------------------------------------- numbers

_UNITS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
}
_TEENS = {
    "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15,
    "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19,
}
_TENS = {
    "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90,
}
_WORDS = {v: k for k, v in {**_UNITS, **_TEENS, **_TENS}.items()}


def _first_number(tokens: list[str]) -> tuple[int, int] | None:
    """(value, index of the token after it) for the first number in the tokens."""
    for i, tok in enumerate(tokens):
        if tok.isdigit():
            return int(tok), i + 1
        if tok in _TENS:
            nxt = tokens[i + 1] if i + 1 < len(tokens) else ""
            if nxt in _UNITS:
                return _TENS[tok] + _UNITS[nxt], i + 2
            return _TENS[tok], i + 1
        if tok in _UNITS:
            return _UNITS[tok], i + 1
        if tok in _TEENS:
            return _TEENS[tok], i + 1
    return None


def parse_minutes(text: str) -> int | None:
    """Whole minutes said in the text, or None. Fractions of a minute are refused."""
    t = " " + normalise(text).replace("-", " ") + " "
    if re.search(r"\b(?:an|one|a) hour and a half\b", t):
        return 90
    if "and a half" in t:
        return None
    if re.search(r"\bhalf (?:an )?hour\b", t):
        return 30
    tokens = t.split()
    found = _first_number(tokens)
    if found is not None:
        n, after = found
        unit = tokens[after] if after < len(tokens) else ""
        return n * 60 if unit in ("hour", "hours") else n
    if re.search(r"\b(?:an|a) hour\b", t):
        return 60
    if re.search(r"\ba minute\b", t):
        return 1
    return None


def spoken_minutes(n: int) -> str:
    if n < 20 or n % 10 == 0:
        words = _WORDS.get(n, str(n))
    elif n < 100:
        words = f"{_WORDS[n - n % 10]} {_WORDS[n % 10]}"
    else:
        words = str(n)
    unit = "minute" if n == 1 else "minutes"
    return f"{words} {unit}".capitalize()


# ---------------------------------------------------------------- phantoms

# What whisper writes for silence or a cough. Nothing happens for these.
_PHANTOMS = {"thank you", "thanks for watching", "thank you for watching", "you", ""}


def is_phantom(text: str) -> bool:
    return normalise(text) in _PHANTOMS


# ---------------------------------------------------------------- matching

_FILLER = r"(?:(?:ok|okay|thanks|thank you|alright|all right|great)\s+)*"
_END = re.compile(
    rf"^{_FILLER}(?:that's all|that is all|that's it|stop listening|goodbye|good bye|bye|bye bye|we're done|i'm done)$"
)
_TIMER = re.compile(r"\btimer\b")
_CANCEL = re.compile(r"\b(?:cancel|stop|reset|clear|end)\b")
_TODO = re.compile(r"^add (.+?) to (?:my|the) (?:todo |to do |to-do )?list$")
_HOME = re.compile(
    r"^(?:go home|home|go back home|back to the clock|(?:show|open|go to|switch to|go back to)(?: me)?(?: the)? clock)$"
)
_OPEN = re.compile(r"^(?:show me|show|open|go to|switch to|bring up|pull up)\s+(?:the\s+|my\s+)?(.+?)(?:\s+app)?$")


def _app_names(manifest: dict) -> list[tuple[str, str]]:
    """(spoken name, app id), longest spoken name first."""
    pairs = [(name, app) for app, names in manifest["apps"].items() for name in names]
    return sorted(pairs, key=lambda p: len(p[0]), reverse=True)


def match(text: str) -> Command | None:
    t = normalise(text)
    if not t:
        return None
    if _END.match(t):
        return Command("end_session", {})
    if _TIMER.search(t):
        if _CANCEL.search(t):
            return Command("cancel_timer", {})
        minutes = parse_minutes(t)
        if minutes is None:
            return Command("unparsed_timer", {})
        return Command("start_timer", {"minutes": minutes})
    todo = _TODO.match(t)
    if todo:
        return Command("add_todo", {"title": todo.group(1).strip()[:TODO_TITLE_MAX].strip()})
    if _HOME.match(t):
        return Command("go_home", {})
    opened = _OPEN.match(t)
    if opened:
        rest = opened.group(1)
        for name, app in _app_names(load_manifest()):
            if rest == name:
                return Command("open_app", {"app": app})
    return None


# ---------------------------------------------------------------- what is said back


def _spoken_app_name(manifest: dict, app: str | None) -> str | None:
    names = manifest["apps"].get(app or "")
    return names[0] if names else None


def confirmation(manifest: dict, command: Command, result: dict) -> str:
    """The sentence for the clock's answer, from the manifest. Unknown answers get the fallback."""
    fallback = manifest["fallback"]
    spec = next((c for c in manifest["commands"] if c["name"] == command.name), None)
    if spec is None:
        return fallback
    key = "ok" if result.get("ok") else result.get("reason")
    phrase = spec["say"].get(key) if isinstance(key, str) else None
    if phrase is None:
        return fallback
    try:
        if "{duration}" in phrase:
            phrase = phrase.replace("{duration}", spoken_minutes(int(result["minutes"])))
        if "{app_name}" in phrase:
            name = _spoken_app_name(manifest, result.get("app") or command.params.get("app"))
            if name is None:
                return fallback
            phrase = phrase.replace("{app_name}", name)
        if "{title}" in phrase:
            phrase = phrase.replace("{title}", str(result["title"]))
    except (KeyError, TypeError, ValueError):
        return fallback
    return phrase
