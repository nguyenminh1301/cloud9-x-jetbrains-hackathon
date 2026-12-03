import pytest
from fastapi.testclient import TestClient

from planner.api.app import create_app
from planner.profiles import ROLES

AFTER_ALL_GAMES = "2025-06-01T00:00:00Z"
BEFORE_ALL_GAMES = "2025-01-01T00:00:00Z"


@pytest.fixture
def client(tiny_db):
    return TestClient(create_app(tiny_db))


def test_health_reports_database(client, tmp_path):
    assert client.get("/api/health").json() == {"status": "ok", "database": True}
    missing = TestClient(create_app(tmp_path / "nope.duckdb"))
    assert missing.get("/api/health").json() == {"status": "ok", "database": False}


def test_teams_lists_fixture_teams(client):
    response = client.get("/api/teams")
    assert response.status_code == 200
    teams = response.json()
    assert [t["name"] for t in teams] == ["Alpha", "Bravo"]
    assert {t["league"] for t in teams} == {"LCS"}
    assert all(t["games"] >= 1 and t["last_played"] for t in teams)


def test_pool_returns_five_roles_with_comfort(client):
    response = client.get("/api/teams/alpha/pool", params={"as_of": AFTER_ALL_GAMES})
    assert response.status_code == 200
    body = response.json()
    assert body["team_id"] == "alpha"
    assert list(body["roles"]) == list(ROLES)
    assert all(body["roles"][role] for role in ROLES)
    first = body["roles"]["jungle"][0]
    assert 0 <= first["comfort"] <= 1
    assert {"champion_id", "champion_name", "games", "wins", "n_eff", "win_rate_smoothed", "last_played"} <= set(first)
    assert body["players"]["jungle"][0].keys() == {"player_id", "name", "games"}


def test_pool_for_team_without_history_is_empty(client):
    response = client.get("/api/teams/alpha/pool", params={"as_of": BEFORE_ALL_GAMES})
    assert response.status_code == 200
    body = response.json()
    assert body["roles"] == {role: [] for role in ROLES}
    assert body["players"] == {role: [] for role in ROLES}
    bans = client.get("/api/teams/alpha/bans", params={"as_of": BEFORE_ALL_GAMES})
    assert bans.status_code == 200
    assert bans.json() == []


def test_bans_return_tendencies(client):
    response = client.get("/api/teams/alpha/bans", params={"as_of": AFTER_ALL_GAMES})
    assert response.status_code == 200
    assert response.json()
    assert {"champion_id", "ban_rate_by_team", "ban_rate_against_team", "phase1_share_by_team"} <= set(response.json()[0])


def test_unknown_team_is_404(client):
    assert client.get("/api/teams/nobody/pool").status_code == 404
    assert client.get("/api/teams/nobody/bans").status_code == 404


def test_missing_database_is_503(tmp_path):
    client = TestClient(create_app(tmp_path / "nope.duckdb"))
    for path in ("/api/teams", "/api/teams/alpha/pool", "/api/teams/alpha/bans"):
        response = client.get(path)
        assert response.status_code == 503
        assert response.json()["detail"] == "database not found; run `uv run planner setup` first"


def test_league_filter_repeats(client):
    response = client.get(
        "/api/teams/alpha/pool", params=[("league", "LCK"), ("league", "LEC"), ("as_of", AFTER_ALL_GAMES)]
    )
    assert response.status_code == 200
    assert response.json()["roles"] == {role: [] for role in ROLES}
    kept = client.get("/api/teams/alpha/pool", params=[("league", "LCS"), ("as_of", AFTER_ALL_GAMES)])
    assert kept.json()["roles"]["jungle"]
