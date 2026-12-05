"""Prep brief (spec F-10): a short written note narrated from numbers the app computed.

The language model only narrates. It receives a facts document whose numbers are already formatted
the way a coach reads them (percentages, m:ss times), and every number in its answer must appear in
that document. An answer that quotes any other number is rejected, so the brief can never state a
figure the app did not compute (spec §3, §7.3).
"""

from __future__ import annotations

import json
import os
import re
import time
from dataclasses import dataclass
from typing import Any, Protocol

DEFAULT_MODEL = "claude-opus-5-5"
MODEL_ENV = "PLANNER_BRIEF_MODEL"
KEY_ENV = "ANTHROPIC_API_KEY"
MAX_TOKENS = 4000
# Games and roles are numbered 1 to 5, so these may appear as ordinals ("game 3") without being facts.
FREE_NUMBERS = frozenset(str(n) for n in range(1, 6))
ROLE_NAMES = {"top": "Top", "jungle": "Jungle", "mid": "Mid", "bot": "Bot", "support": "Support"}

SYSTEM_PROMPT = """You write a short pre-series prep brief for a League of Legends coaching staff.

You receive a JSON facts document computed by a planning tool: both teams' most comfortable champions by role, the champions most banned against each team, and the tool's simulated plan for the remaining games of a Fearless Draft series with its ranked recommendations.

Write about 180 words of plain text, no headings, no bullet symbols, in three short paragraphs:
1. what the opponent relies on and which of their roles runs thin as the series goes on;
2. what our side should ban, take early or save, and why, in the order the tool ranked them;
3. one sentence on what to watch for in the next game.

Every number you write must be copied exactly as it appears in the facts document, including its % sign or m:ss form. Do not compute, round, add or compare numbers yourself, and do not introduce any number that is not in the document. You may refer to game numbers and role numbers from 1 to 5. Never spell numbers above five as words. If a point needs a number the document does not have, make it without a number."""


class BriefClient(Protocol):
    """The part of the Anthropic client the brief uses; tests pass a fake."""

    @property
    def beta(self) -> Any: ...


class BriefUnavailable(RuntimeError):
    """No API key is configured, so the feature is hidden."""


class BriefRefused(RuntimeError):
    """The model declined to write the brief."""


class BriefFailed(RuntimeError):
    """The model's answer was cut off, empty or not in the expected shape."""


class UnsupportedNumbers(ValueError):
    """The answer quoted numbers that are not in the facts document."""

    def __init__(self, numbers: list[str]) -> None:
        super().__init__(f"the brief quoted numbers the app did not compute: {', '.join(numbers)}")
        self.numbers = numbers


@dataclass(frozen=True)
class Brief:
    text: str
    model: str
    seconds: float


def api_key() -> str:
    return os.environ.get(KEY_ENV, "").strip()


def brief_available() -> bool:
    return bool(api_key())


def brief_model() -> str:
    return os.environ.get(MODEL_ENV, "").strip() or DEFAULT_MODEL


# One quantity as a reader sees it: an optional sign, then a clock time (13:05), a score, range or fraction
# (3-1, 50–19, 2/3), a number in scientific notation, a number with thousands separators or decimals, or an
# integer; then an optional percent sign or word, or an ordinal suffix. Digits glued to letters ("Cloud9",
# "Bo5") are names, not quantities.
_QUANTITY = re.compile(
    r"(?<![A-Za-z0-9_.])(?P<sign>[+\-−])?"
    r"(?P<number>\d+(?::\d{2})+|\d+(?:[-–/]\d+)+|\d*\.?\d+[eE][+\-]?\d+|\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d*\.\d+|\d+)"
    r"(?P<unit>\s?%|\s?percent\b|st\b|nd\b|rd\b|th\b)?"
    r"(?![A-Za-z0-9])"
)
# Spelled-out quantities above five, and fraction characters, cannot be checked against the facts, so they are refused.
_NUMBER_WORDS = re.compile(
    r"\b(six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|"
    r"twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|dozens?|"
    r"sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|twentieth|hundredth)\b",
    re.IGNORECASE,
)
_FRACTION_CHARACTERS = re.compile(r"[¼½¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]")


@dataclass(frozen=True)
class Quantity:
    sign: str  # "", "+" or "-"
    kind: str  # "plain", "percent", "ordinal", "time" or "compound"
    value: str  # normalised digits, so "62", "62.0" and "062" compare equal
    text: str  # as written, for messages


def _normalise_number(token: str) -> str:
    token = token.replace(",", "")
    if "e" in token.lower():
        return repr(float(token))
    integer, _, fraction = token.partition(".")
    integer = integer.lstrip("0") or "0"
    fraction = fraction.rstrip("0")
    return f"{integer}.{fraction}" if fraction else integer


def quantities_in(text: str) -> list[Quantity]:
    """Every quantity in a text, with its sign and kind, so "+38%" and "−38%" or "4%" and "4" never match."""
    found = []
    for match in _QUANTITY.finditer(text):
        number, unit = match["number"], (match["unit"] or "").strip().lower()
        sign = {"+": "+", "-": "-", "−": "-"}.get(match["sign"] or "", "")
        if ":" in number:
            kind, value = "time", number
        elif re.search(r"[-–/]", number):
            kind, value = "compound", re.sub(r"[-–]", "-", number)
        elif unit in ("%", "percent"):
            kind, value = "percent", _normalise_number(number)
        elif unit:
            kind, value = "ordinal", _normalise_number(number)
        else:
            kind, value = "plain", _normalise_number(number)
        found.append(Quantity(sign, kind, value, match.group(0).strip()))
    return found


def _fact_strings(facts: Any) -> list[str]:
    """The values of the facts document as text; keys are field names, not facts."""
    if isinstance(facts, dict):
        return [text for value in facts.values() for text in _fact_strings(value)]
    if isinstance(facts, list):
        return [text for value in facts for text in _fact_strings(value)]
    if isinstance(facts, bool) or facts is None:
        return []
    return [str(facts)]


def unsupported_numbers(answer: str, facts: Any) -> list[str]:
    """Quantities in the answer that the facts do not contain, in the order they appear."""
    allowed: dict[tuple[str, str], set[str]] = {}
    for text in _fact_strings(facts):
        for q in quantities_in(text):
            kind = "plain" if q.kind == "ordinal" else q.kind
            allowed.setdefault((kind, q.value), set()).add(q.sign)
    bad: list[str] = []
    for q in quantities_in(answer):
        if q.kind in ("plain", "ordinal") and not q.sign and q.value in FREE_NUMBERS:
            continue
        signs = allowed.get(("plain" if q.kind == "ordinal" else q.kind, q.value))
        # An unsigned quantity may restate a signed fact ("drops 38%"); a signed one must keep the fact's sign.
        if signs is None or (q.sign and q.sign not in signs and not (q.sign == "+" and "" in signs)):
            bad.append(q.text)
    bad += [m.group(0) for m in _NUMBER_WORDS.finditer(answer)]
    bad += _FRACTION_CHARACTERS.findall(answer)
    return list(dict.fromkeys(bad))


def percent(value: float | None) -> str | None:
    return None if value is None else f"{round(value * 100)}%"


def chance(value: float) -> str:
    """A play probability the way the Plan page shows it: 75% or 37.5%."""
    scaled = round(value * 100, 1)
    return f"{int(scaled)}%" if scaled.is_integer() else f"{scaled}%"


def minutes(seconds: float | None) -> str | None:
    if seconds is None:
        return None
    whole = round(seconds)
    return f"{whole // 60}:{whole % 60:02d}"


def build_facts(
    *,
    series: dict[str, Any],
    teams: list[dict[str, Any]],
    plan: dict[str, Any],
) -> dict[str, Any]:
    """The facts document: only computed values, formatted as the brief should quote them.

    ``teams`` holds, per team: ``name``, ``side`` ("us" or "them"), ``roles`` (role -> pool entries with
    ``champion_name``, ``comfort`` and ``games``), ``banned_against`` (entries with ``champion_name`` and
    ``ban_rate_against_team``) and an optional ``map_tempo`` mapping already formatted for reading.
    ``plan`` is the ``POST /api/plan`` answer with champion names resolved.
    """
    team_facts = []
    for team in teams:
        entry: dict[str, Any] = {
            "team": team["name"],
            "side": "our team" if team["side"] == "us" else "opponent",
            "comfort_picks_by_role": {
                ROLE_NAMES[role]: [
                    {"champion": c["champion_name"], "comfort": percent(c["comfort"]), "games": c["games"]}
                    for c in pool[:3]
                ]
                for role, pool in team["roles"].items()
                if pool
            },
            "most_banned_against": [
                {"champion": b["champion_name"], "ban_rate": percent(b["ban_rate_against_team"])}
                for b in [b for b in team["banned_against"] if b["ban_rate_against_team"] > 0][:5]
            ],
        }
        if team.get("map_tempo"):
            entry["map_tempo"] = team["map_tempo"]
        team_facts.append(entry)

    games = []
    for game in plan["games"]:
        left: dict[str, dict[str, str | None]] = {"our team": {}, "opponent": {}}
        for row in game["rows"]:
            left["our team" if row["side"] == "us" else "opponent"][ROLE_NAMES[row["role"]]] = percent(row["avail"])
        games.append(
            {"game": game["game_number"], "chance_played": chance(game["p_played"]), "comfort_left": left}
        )
    recommendations = [
        {
            "rank": rank,
            "action": _action(r),
            "gain": f"{r['gain']:+.3f}",
            "reasons": r["reasons"],
        }
        for rank, r in enumerate(plan["recommendations"], start=1)
    ]
    return {
        "series": series,
        "teams": team_facts,
        "plan": {
            "games": games,
            "recommendations": recommendations,
            "gain_meaning": "change in expected comfort difference over the remaining games",
        },
    }


def _action(r: dict[str, Any]) -> str:
    if r["kind"] == "ban":
        return f"Ban {r['name']}"
    if r["kind"] == "take":
        return f"Take {r['name']} now"
    return f"Save {r['name']} for game {r['from_game']} or later"


def map_tempo_facts(macro: dict[str, Any] | None) -> dict[str, Any] | None:
    """A team's map tempo (``planner.macro.TeamMacro`` as a dict) as quotable text; None without games."""
    if not macro or macro["games"] == 0:
        return None

    def rate(r: dict[str, Any]) -> str | None:
        return None if r["rate"] is None else f"{percent(r['rate'])} ({r['taken']} of {r['games']} games)"

    def side(s: dict[str, Any]) -> str | None:
        if s["win_rate"] is None:
            return None
        return f"{percent(s['win_rate'])} win rate ({s['wins']} wins in {s['games']} games)"

    return {
        "games": macro["games"],
        "takes_first_void_grub": rate(macro["first_grubs"]),
        "takes_first_drake": rate(macro["first_drake"]),
        "takes_rift_herald": rate(macro["first_herald"]),
        "destroys_first_tower": rate(macro["first_tower"]),
        "first_tower_time": minutes(macro["first_tower_time_s"]),
        "own_first_drake_time": minutes(macro["first_drake_time_s"]),
        "blue_side": side(macro["blue"]),
        "red_side": side(macro["red"]),
    }


def _text(response: Any) -> str:
    try:
        text = "".join(block.text for block in response.content if block.type == "text").strip()
    except (AttributeError, TypeError) as error:
        raise BriefFailed("the language model answered in an unexpected shape") from error
    if response.stop_reason != "end_turn" or not text:
        raise BriefFailed(f"the language model stopped early ({response.stop_reason}) without a complete brief")
    return text


def write_brief(facts: dict[str, Any], client: BriefClient, model: str | None = None) -> Brief:
    """Ask the model for a brief; retry once if it quotes numbers outside the facts, then give up."""
    model = model or brief_model()
    facts_text = json.dumps(facts, ensure_ascii=False, indent=1)
    messages: list[Any] = [{"role": "user", "content": f"Facts document:\n{facts_text}"}]
    started = time.perf_counter()
    for attempt in range(2):
        response = client.beta.messages.create(
            model=model,
            max_tokens=MAX_TOKENS,
            system=SYSTEM_PROMPT,
            messages=messages,
            output_config={"effort": "medium"},
            # If the model declines, the API retries on a fallback model chosen for the refusal category.
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        )
        if response.stop_reason == "refusal":
            raise BriefRefused("the model declined to write the brief")
        text = _text(response)
        bad = unsupported_numbers(text, facts)
        if not bad:
            return Brief(text=text, model=response.model, seconds=time.perf_counter() - started)
        if attempt == 0:
            messages.append({"role": "assistant", "content": response.content})
            messages.append(
                {
                    "role": "user",
                    "content": "These numbers are not in the facts document: "
                    f"{', '.join(bad)}. Rewrite the brief using only numbers copied from the document.",
                }
            )
    raise UnsupportedNumbers(bad)
