import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from planner.api.app import create_app
from planner.brief import (
    BriefFailed,
    UnsupportedNumbers,
    build_facts,
    chance,
    map_tempo_facts,
    minutes,
    percent,
    quantities_in,
    unsupported_numbers,
    write_brief,
)

AFTER_ALL_GAMES = "2025-06-01T00:00:00Z"


class FakeClient:
    """Stands in for anthropic.Anthropic: returns the queued answers and records each request."""

    def __init__(self, *answers: str | None, stop_reason: str = "end_turn") -> None:
        self.answers = list(answers)
        self.requests: list[dict] = []
        self.stop_reason = stop_reason
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self.create))

    def create(self, **request):
        self.requests.append(request)
        text = self.answers.pop(0)
        return SimpleNamespace(
            content=[SimpleNamespace(type="text", text=text)], stop_reason=self.stop_reason, model=request["model"]
        )


def plan_answer():
    rows = [{"side": side, "role": role, "avail": 0.6} for side in ("us", "them") for role in ("top", "mid")]
    return {
        "games": [{"game_number": 2, "p_played": 1.0, "rows": rows}, {"game_number": 4, "p_played": 0.75, "rows": rows}],
        "recommendations": [
            {"kind": "ban", "champion_id": "c1", "name": "Taliyah", "from_game": None, "gain": 0.0381,
             "reasons": ["Their mid comfort in game 4: −38%"]},
            {"kind": "save", "champion_id": "c2", "name": "Gnar", "from_game": 3, "gain": 0.021, "reasons": []},
        ],
        "playouts": 8,
        "seconds": 0.1,
    }


def facts():
    team = {
        "name": "Cloud9 Kia",
        "side": "us",
        "roles": {"mid": [{"champion_name": "Azir", "comfort": 0.412, "games": 12}], "top": []},
        "banned_against": [
            {"champion_name": "Rumble", "ban_rate_against_team": 0.3},
            {"champion_name": "Ahri", "ban_rate_against_team": 0.0},
        ],
        "map_tempo": {"first_tower_at": minutes(785)},
    }
    return build_facts(series={"format": "Best of 5"}, teams=[team], plan=plan_answer())


def test_quantities_keep_sign_kind_and_normalised_value():
    found = {(q.sign, q.kind, q.value) for q in quantities_in("62% of 1,234 games, +0.0380 gain, at 13:05, −38%, 3-1, 07")}
    assert found == {
        ("", "percent", "62"), ("", "plain", "1234"), ("+", "plain", "0.038"), ("", "time", "13:05"),
        ("-", "percent", "38"), ("", "compound", "3-1"), ("", "plain", "7"),
    }
    assert quantities_in("Cloud9 played Bo5") == []


FACTS = {"reason": "−38%", "gain": "+0.038", "team": "Cloud9 Kia", "games": 12, "first_grubs": "49% (70 of 142 games)",
         "first_tower_time": "16:00"}


@pytest.mark.parametrize(
    "answer",
    ["rises +38%", ".75% chance", "won 3-1", "2/3 of games", "seventy-six percent", "sixth place", "½ the games",
     "win rate 4.00%", "9 games", "12% chance", "1e3 games", "at 1:23:45", "90% of games"],
)
def test_invented_quantities_are_refused(answer):
    assert unsupported_numbers(answer, FACTS)


@pytest.mark.parametrize(
    "answer",
    ["drops 38%", "drops −38%", "12 games", "game 3 and the 5th role", "70 of 142 games, first tower at 16:00",
     "gain +0.038", "Cloud9 Kia"],
)
def test_quantities_from_the_facts_pass(answer):
    assert unsupported_numbers(answer, FACTS) == []


def test_field_names_are_not_facts():
    assert unsupported_numbers("in 2 of 9 games", {"team9": "x"}) == ["9"]


def test_formatting_helpers():
    assert percent(0.412) == "41%"
    assert percent(None) is None
    assert minutes(785) == "13:05"
    assert chance(0.375) == "37.5%"
    assert chance(0.75) == "75%"


def test_map_tempo_is_projected_to_quotable_text():
    rate = {"taken": 70, "games": 142, "rate": 0.4929}
    empty = {"taken": 0, "games": 0, "rate": None}
    macro = {"games": 142, "first_grubs": rate, "first_drake": rate, "first_herald": empty, "first_tower": rate,
             "first_tower_time_s": 959.78, "first_drake_time_s": None,
             "blue": {"games": 69, "wins": 50, "win_rate": 0.7246}, "red": {"games": 0, "wins": 0, "win_rate": None},
             "champions": []}
    projected = map_tempo_facts(macro)
    assert projected["takes_first_void_grub"] == "49% (70 of 142 games)"
    assert projected["takes_rift_herald"] is None
    assert projected["first_tower_time"] == "16:00"
    assert projected["blue_side"] == "72% win rate (50 wins in 69 games)"
    assert "0.4929" not in json.dumps(projected)
    assert map_tempo_facts({**macro, "games": 0}) is None


def test_facts_hold_only_formatted_computed_values():
    document = facts()
    text = json.dumps(document)
    assert document["teams"][0]["comfort_picks_by_role"] == {"Mid": [{"champion": "Azir", "comfort": "41%", "games": 12}]}
    assert document["teams"][0]["most_banned_against"] == [{"champion": "Rumble", "ban_rate": "30%"}]
    assert document["plan"]["recommendations"][0] == {
        "rank": 1, "action": "Ban Taliyah", "gain": "+0.038", "reasons": ["Their mid comfort in game 4: −38%"],
    }
    assert document["plan"]["recommendations"][1]["action"] == "Save Gnar for game 3 or later"
    assert document["plan"]["games"][1]["chance_played"] == "75%"
    assert [b["champion"] for b in document["teams"][0]["most_banned_against"]] == ["Rumble"]
    assert "13:05" in text
    # Raw ratios never reach the model, only the formatted values a coach reads.
    assert "0.412" not in text and "0.0381" not in text


def test_faithful_brief_passes():
    client = FakeClient("Ban Taliyah first (+0.038): their mid comfort in game 4 drops −38%. Azir sits at 41% over 12 games.")
    brief = write_brief(facts(), client, model="test-model")
    assert brief.text.startswith("Ban Taliyah")
    assert brief.model == "test-model"
    assert len(client.requests) == 1
    request = client.requests[0]
    assert request["fallbacks"] == "default"
    assert "Facts document" in request["messages"][0]["content"]


def test_invented_number_is_rejected_after_one_retry():
    client = FakeClient("They win 70% of games.", "They still win 70% of games.")
    with pytest.raises(UnsupportedNumbers) as error:
        write_brief(facts(), client, model="test-model")
    assert error.value.numbers == ["70%"]
    assert len(client.requests) == 2
    assert "70" in client.requests[1]["messages"][-1]["content"]


def test_retry_can_recover():
    client = FakeClient("They win 70% of games.", "Ban Taliyah first.")
    assert write_brief(facts(), client, model="test-model").text == "Ban Taliyah first."


def test_game_numbers_up_to_five_are_free():
    assert unsupported_numbers("Save it for game 5 or the 3rd role.", {}) == []
    assert unsupported_numbers("Six games: 6.", {}) == ["6", "Six"]


@pytest.mark.parametrize("answer, stop_reason", [("Their mid pool will", "max_tokens"), ("   ", "end_turn")])
def test_cut_off_or_empty_answers_fail(answer, stop_reason):
    with pytest.raises(BriefFailed):
        write_brief(facts(), FakeClient(answer, stop_reason=stop_reason), model="test-model")


@pytest.fixture
def brief_request():
    def game():
        return {"blue_team_id": "alpha", "red_team_id": "bravo", "first_team_id": "bravo", "actions": []}

    return {"as_of": AFTER_ALL_GAMES, "preset": "hard", "best_of": 3, "us": "alpha", "them": "bravo",
            "previous": [], "winners": [], "current": game(), "playouts": 8}


def test_brief_route_needs_a_key(tiny_db, monkeypatch, brief_request):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    client = TestClient(create_app(tiny_db, brief_client=lambda: FakeClient("never used")))
    assert client.get("/api/health").json()["brief"] is False
    response = client.post("/api/brief", json=brief_request)
    assert response.status_code == 503
    assert "ANTHROPIC_API_KEY" in response.json()["detail"]


def test_brief_route_writes_a_checked_brief(tiny_db, monkeypatch, brief_request):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")
    fake = FakeClient("Plan around the opponent's thin pool.")
    client = TestClient(create_app(tiny_db, brief_client=lambda: fake))
    assert client.get("/api/health").json()["brief"] is True
    response = client.post("/api/brief", json=brief_request)
    assert response.status_code == 200
    assert response.json()["text"] == "Plan around the opponent's thin pool."
    sent = fake.requests[0]["messages"][0]["content"]
    assert '"rules": "Hard Fearless"' in sent
    assert '"games_already_played": 0' in sent


def test_brief_route_rejects_invented_numbers(tiny_db, monkeypatch, brief_request):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")
    fake = FakeClient("They win 97% of games.", "They win 97% of games.")
    client = TestClient(create_app(tiny_db, brief_client=lambda: fake))
    response = client.post("/api/brief", json=brief_request)
    assert response.status_code == 502
    assert "97" in response.json()["detail"]


def test_brief_client_ignores_an_inherited_base_url(monkeypatch):
    from planner.api.app import ANTHROPIC_API_URL, _anthropic_client

    monkeypatch.setenv("ANTHROPIC_API_KEY", "  test-key  ")
    monkeypatch.setenv("ANTHROPIC_BASE_URL", "http://gateway.invalid")
    client = _anthropic_client()
    assert str(client.base_url).rstrip("/") == ANTHROPIC_API_URL
    assert client.api_key == "test-key"


def test_brief_route_answers_a_repeated_request_from_memory(tiny_db, monkeypatch, brief_request):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")
    fake = FakeClient("Plan around the opponent's thin pool.")
    client = TestClient(create_app(tiny_db, brief_client=lambda: fake))
    first = client.post("/api/brief", json=brief_request)
    second = client.post("/api/brief", json=brief_request)
    assert first.status_code == second.status_code == 200
    assert second.json() == first.json()
    assert len(fake.requests) == 1


def test_brief_route_limits_new_briefs_per_minute(tiny_db, monkeypatch, brief_request):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")
    fake = FakeClient("Plan around the opponent's thin pool.", "Plan around the opponent's thin pool.")
    client = TestClient(create_app(tiny_db, brief_client=lambda: fake, briefs_per_minute=2))
    for best_of in (1, 3):
        assert client.post("/api/brief", json={**brief_request, "best_of": best_of}).status_code == 200
    limited = client.post("/api/brief", json={**brief_request, "best_of": 5})
    assert limited.status_code == 429
    assert limited.headers["retry-after"] == "60"
    assert len(fake.requests) == 2
    # A request that is already written is still answered.
    assert client.post("/api/brief", json={**brief_request, "best_of": 1}).status_code == 200
