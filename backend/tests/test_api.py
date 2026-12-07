import pytest
from fastapi.testclient import TestClient
from killfactory import add_kills
from objectivefactory import add_champion_games, add_objectives
from tendencyfactory import write_drafts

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
    player = body["players"]["jungle"][0]
    assert player.keys() == {"player_id", "name", "games", "champions"}
    # The jungler is the only player in the role, so the player's own champions are the role's.
    assert [c["champion_id"] for c in player["champions"]] == [c["champion_id"] for c in body["roles"]["jungle"]]
    assert {"champion_id", "champion_name", "games", "wins", "win_rate_smoothed", "comfort"} <= set(player["champions"][0])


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
    paths = (
        "/api/teams",
        "/api/teams/alpha/pool",
        "/api/teams/alpha/bans",
        "/api/teams/alpha/macro",
        "/api/teams/alpha/tendencies",
        "/api/teams/alpha/early-game",
        "/api/champions",
        "/api/series",
        "/api/series/1001",
    )
    for path in paths:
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


def _game(blue="alpha", red="bravo", first="alpha", actions=()):
    return {
        "blue_team_id": blue,
        "red_team_id": red,
        "first_team_id": first,
        "actions": [{"action": a, "team_id": t, "champion_id": c} for a, t, c in actions],
    }


def _request(previous=(), current=None, preset="hard", best_of=3):
    return {
        "as_of": AFTER_ALL_GAMES,
        "preset": preset,
        "best_of": best_of,
        "team_a": "alpha",
        "team_b": "bravo",
        "previous": list(previous),
        "current": current or _game(),
    }


def _alpha_game_one():
    picks = [("pick", "alpha", c) for c in ("c1", "c4", "c5", "c8", "c9")]
    picks += [("pick", "bravo", c) for c in ("c2", "c3", "c6", "c7", "c10")]
    return _game(actions=picks)


def _six_bans():
    teams = ["alpha", "bravo"] * 3
    return [("ban", team, f"c{20 + i}") for i, team in enumerate(teams)]


def test_presets_listed(client):
    response = client.get("/api/rules/presets")
    assert response.status_code == 200
    by_name = {p["name"]: p for p in response.json()}
    assert by_name["hard"] == {"name": "hard", "fearless": "hard", "final_game_reset": False}
    assert by_name["hard-final-reset"]["final_game_reset"] is True
    assert by_name["off"]["fearless"] == "off"


def test_next_returns_step_legal_and_predictions(client):
    response = client.post("/api/draft/next", json=_request())
    assert response.status_code == 200
    body = response.json()
    assert body["step"] == {"seq": 1, "action": "ban", "team_id": "alpha"}
    assert len(body["legal"]) == 60
    predictions = body["predictions"]
    assert len(predictions) == 20
    assert set(predictions[0]) == {"champion_id", "name", "probability"}
    assert predictions[0]["name"] == f"Champion {predictions[0]['champion_id']}"
    probabilities = [p["probability"] for p in predictions]
    assert probabilities == sorted(probabilities, reverse=True)
    assert 0 < sum(probabilities) <= 1.0 + 1e-9


def test_next_after_complete_draft_has_no_step(client):
    picks_and_bans = [
        ("ban", "alpha", "c21"), ("ban", "bravo", "c22"), ("ban", "alpha", "c23"),
        ("ban", "bravo", "c24"), ("ban", "alpha", "c25"), ("ban", "bravo", "c26"),
        ("pick", "alpha", "c31"), ("pick", "bravo", "c32"), ("pick", "bravo", "c33"),
        ("pick", "alpha", "c34"), ("pick", "alpha", "c35"), ("pick", "bravo", "c36"),
        ("ban", "bravo", "c27"), ("ban", "alpha", "c28"), ("ban", "bravo", "c29"), ("ban", "alpha", "c30"),
        ("pick", "bravo", "c37"), ("pick", "alpha", "c38"), ("pick", "alpha", "c39"), ("pick", "bravo", "c40"),
    ]
    response = client.post("/api/draft/next", json=_request(current=_game(actions=picks_and_bans)))
    assert response.status_code == 200
    assert response.json() == {"step": None, "legal": [], "predictions": []}


def test_next_rejects_repeat_pick_under_hard_fearless(client):
    actions = _six_bans() + [("pick", "alpha", "c1")]
    response = client.post("/api/draft/next", json=_request([_alpha_game_one()], _game(actions=actions)))
    assert response.status_code == 422
    assert "c1 cannot be picked at step 7 by alpha" in response.json()["detail"]
    allowed = client.post("/api/draft/next", json=_request([_alpha_game_one()], _game(actions=actions), preset="off"))
    assert allowed.status_code == 200


def test_next_rejects_action_by_the_wrong_team(client):
    response = client.post("/api/draft/next", json=_request(current=_game(actions=[("ban", "bravo", "c20")])))
    assert response.status_code == 422
    assert "step 1" in response.json()["detail"]


def test_unknown_champion_is_422(client):
    current = _game(actions=[("ban", "alpha", "typo-champion")])
    response = client.post("/api/draft/next", json=_request(current=current))
    assert response.status_code == 422
    assert "typo-champion" in response.json()["detail"]
    previous = _game(actions=[("pick", "alpha", "ghost")])
    response = client.post("/api/draft/next", json=_request(previous=[previous]))
    assert response.status_code == 422
    assert "ghost" in response.json()["detail"]


def test_unknown_team_is_422(client):
    body = _request()
    body["team_b"] = "nobody"
    response = client.post("/api/draft/next", json=body)
    assert response.status_code == 422
    assert "nobody" in response.json()["detail"]


def test_unknown_preset_is_422(client):
    response = client.post("/api/draft/next", json=_request(preset="nope"))
    assert response.status_code == 422
    assert "nope" in response.json()["detail"]


def test_evaluation_404_then_200(tiny_db):
    from datetime import UTC, datetime

    import duckdb

    from planner.evaluation import evaluate, report_path, write_report

    client = TestClient(create_app(tiny_db))
    missing = client.get("/api/model/evaluation")
    assert missing.status_code == 404
    assert missing.json()["detail"] == "no evaluation yet; run `uv run planner evaluate`"
    con = duckdb.connect(str(tiny_db), read_only=True)
    try:
        report = evaluate(
            con, cutoff=datetime(2025, 3, 15, tzinfo=UTC), validation_start=datetime(2025, 1, 1, tzinfo=UTC)
        )
    finally:
        con.close()
    write_report(report, report_path(tiny_db))
    found = client.get("/api/model/evaluation")
    assert found.status_code == 200
    body = found.json()
    assert body["cutoff"] == report.cutoff
    assert set(body["model"]) == {"all", "pick", "ban"}
    assert body["baseline"]["all"]["steps"] == report.baseline["all"].steps


def test_meta_lists_leagues_and_patches(client):
    response = client.get("/api/meta")
    assert response.status_code == 200
    body = response.json()
    assert body["leagues"] == ["LCS"]
    assert body["patches"] == ["15.6", "15.4"]
    assert body["first_game"] and body["last_game"]
    assert body["first_game"] <= body["last_game"]


def test_root_without_build_explains_how_to_build(tiny_db, tmp_path):
    client = TestClient(create_app(tiny_db, ui_dir=tmp_path / "none"))
    response = client.get("/")
    assert response.status_code == 200
    assert "npm run build" in response.text


def test_built_ui_is_served_with_spa_fallback(tiny_db, tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<html>planner ui</html>", encoding="utf-8")
    (tmp_path / "assets" / "app.js").write_text("console.log('ui');", encoding="utf-8")
    client = TestClient(create_app(tiny_db, ui_dir=tmp_path))
    assert "planner ui" in client.get("/").text
    assert "planner ui" in client.get("/scout").text
    assert client.get("/assets/app.js").text == "console.log('ui');"
    (tmp_path / "favicon.svg").write_text("<svg>icon</svg>", encoding="utf-8")
    assert client.get("/favicon.svg").text == "<svg>icon</svg>"
    (tmp_path / "teams").mkdir()
    (tmp_path / "teams" / "t1.png").write_bytes(b"png")
    logo = client.get("/teams/t1.png")
    assert logo.content == b"png"
    assert logo.headers["content-type"] == "image/png"
    (tmp_path.parent / "outside.txt").write_text("secret", encoding="utf-8")
    assert "planner ui" in client.get("/teams/..%2F..%2Foutside.txt").text
    assert "planner ui" in client.get("/assets/../index.html").text
    assert "planner ui" in client.get("/missing.png").text
    assert client.get("/api/health").json() == {"status": "ok", "database": True}
    unknown = client.get("/api/does-not-exist")
    assert unknown.status_code == 404
    assert unknown.headers["content-type"].startswith("application/json")


def _plan_request(previous=(), winners=(), current=None, preset="hard", best_of=3, **extra):
    return {
        "as_of": AFTER_ALL_GAMES,
        "preset": preset,
        "best_of": best_of,
        "us": "alpha",
        "them": "bravo",
        "previous": list(previous),
        "winners": list(winners),
        "current": current,
        "playouts": 8,
        **extra,
    }


def test_plan_for_new_bo3_returns_three_games(client):
    response = client.post("/api/plan", json=_plan_request())
    assert response.status_code == 200
    body = response.json()
    assert [g["game_number"] for g in body["games"]] == [1, 2, 3]
    assert [g["p_played"] for g in body["games"]] == [1, 1, 0.5]
    assert {r["side"] for r in body["games"][0]["rows"]} == {"us", "them"}
    assert body["playouts"] == 8
    assert body["seconds"] >= 0
    for item in body["recommendations"]:
        assert item["kind"] in ("ban", "take", "save")
        assert item["name"]
        assert item["gain"] > 0
        assert isinstance(item["reasons"], list)
        assert len(item["reason_items"]) == len(item["reasons"])
        assert {i["kind"] for i in item["reason_items"]} <= {"comfort", "exhausted"}


def test_plan_rejects_unknown_ids(client):
    unknown_team = client.post("/api/plan", json=_plan_request(current=_game(actions=[("ban", "zulu", "c1")])))
    assert unknown_team.status_code == 422
    assert "zulu" in unknown_team.json()["detail"]
    unknown_champion = client.post("/api/plan", json=_plan_request(current=_game(actions=[("ban", "alpha", "nope")])))
    assert unknown_champion.status_code == 422
    assert "nope" in unknown_champion.json()["detail"]
    assert client.post("/api/plan", json=_plan_request(us="nobody")).status_code == 422
    assert client.post("/api/plan", json=_plan_request(preset="nope")).status_code == 422
    assert client.post("/api/plan", json=_plan_request(best_of=4)).status_code == 422


def test_plan_rejects_mismatched_winners(client):
    response = client.post("/api/plan", json=_plan_request(previous=[_alpha_game_one()], winners=[]))
    assert response.status_code == 422
    assert "winner" in response.json()["detail"]


def test_plan_after_game_one_locks_its_picks(client):
    request = _plan_request(previous=[_alpha_game_one()], winners=["alpha"])
    response = client.post("/api/plan", json=request)
    assert response.status_code == 200
    body = response.json()
    assert [g["game_number"] for g in body["games"]] == [2, 3]
    locked = {"c1", "c4", "c5", "c8", "c9", "c2", "c3", "c6", "c7", "c10"}
    offered = {r["champion_id"] for r in body["recommendations"] if r["kind"] in ("take", "save")}
    assert not offered & locked


def test_champions_sorted_by_name(client):
    response = client.get("/api/champions")
    assert response.status_code == 200
    champions = response.json()
    assert len(champions) == 60
    assert set(champions[0]) == {"champion_id", "name"}
    names = [c["name"] for c in champions]
    assert names == sorted(names)
    assert names.index("Champion c10") < names.index("Champion c2")


def test_series_list_newest_first_and_team_filter(client):
    from datetime import datetime

    response = client.get("/api/series")
    assert response.status_code == 200
    series = response.json()
    assert [s["series_id"] for s in series] == ["1002", "1001"]
    first = series[0]
    assert first["league"] == "LCS"
    assert first["event"] == "LCS - Split 1 2025"
    assert first["best_of"] == 3
    assert first["team_a"] == "alpha" and first["team_a_name"] == "Alpha"
    assert first["team_b"] == "bravo" and first["team_b_name"] == "Bravo"
    assert (first["wins_a"], first["wins_b"]) == (1, 1)
    first_start = datetime.fromisoformat(series[0]["started_at"])
    second_start = datetime.fromisoformat(series[1]["started_at"])
    assert first_start.tzinfo is not None and second_start.tzinfo is not None
    assert first_start > second_start
    assert [s["series_id"] for s in client.get("/api/series", params={"team": "alpha"}).json()] == ["1002", "1001"]
    assert [s["series_id"] for s in client.get("/api/series", params={"team": "bravo"}).json()] == ["1002", "1001"]
    assert client.get("/api/series", params={"team": "nobody"}).json() == []
    assert [s["series_id"] for s in client.get("/api/series", params={"limit": 1}).json()] == ["1002"]
    assert client.get("/api/series", params={"limit": 0}).status_code == 422
    assert client.get("/api/series", params={"limit": 501}).status_code == 422


def test_series_list_skips_unreplayable(client, tiny_db, tmp_path):
    import shutil

    import duckdb

    assert [s["series_id"] for s in client.get("/api/series").json()] == ["1002", "1001"]
    assert client.get("/api/series/1003").status_code == 404

    copy = tmp_path / "copy.duckdb"
    shutil.copy(tiny_db, copy)
    con = duckdb.connect(str(copy))
    try:
        con.execute(
            "INSERT INTO series VALUES ('1004', 'LCS', 'LCS - Split 1 2025', 'Regular Season', "
            "'2025-05-02T09:00:00Z', 'best-of-3')"
        )
        con.execute("UPDATE games SET valid = false WHERE game_id = 'g4'")
        con.execute("DELETE FROM draft_actions WHERE game_id = 'g2' AND seq = 20")
    finally:
        con.close()
    edited = TestClient(create_app(copy))
    assert edited.get("/api/series").json() == []
    for series_id in ("1001", "1002", "1003", "1004"):
        assert edited.get(f"/api/series/{series_id}").status_code == 404


def test_series_detail_has_ordered_actions_and_winners(client):
    response = client.get("/api/series/1002")
    assert response.status_code == 200
    body = response.json()
    assert body["summary"]["series_id"] == "1002"
    assert body["summary"]["best_of"] == 3
    assert (body["summary"]["wins_a"], body["summary"]["wins_b"]) == (1, 1)
    games = body["games"]
    assert [g["game_number"] for g in games] == [1, 2]
    assert games[0]["blue_team_id"] == "alpha" and games[0]["red_team_id"] == "bravo"
    assert games[0]["first_team_id"] == "alpha" and games[0]["winner_team_id"] == "alpha"
    assert [a["champion_id"] for a in games[0]["actions"]] == [f"c{i}" for i in range(1, 21)]
    assert games[0]["actions"][0] == {"action": "ban", "team_id": "alpha", "champion_id": "c1"}
    assert "".join(a["action"][0] for a in games[0]["actions"]) == "bbbbbbppppppbbbbpppp"
    assert games[1]["first_team_id"] == "bravo" and games[1]["winner_team_id"] == "bravo"
    assert [a["champion_id"] for a in games[1]["actions"]] == [f"c{i}" for i in range(41, 61)]
    assert games[1]["actions"][0] == {"action": "ban", "team_id": "bravo", "champion_id": "c41"}


def test_series_detail_as_of_is_series_start(client, tiny_db, tmp_path):
    import shutil
    from datetime import UTC, datetime

    import duckdb

    body = client.get("/api/series/1001").json()
    as_of = datetime.fromisoformat(body["as_of"])
    assert as_of.tzinfo is not None
    assert as_of == datetime(2025, 3, 1, 9, 0, tzinfo=UTC)

    copy = tmp_path / "copy.duckdb"
    shutil.copy(tiny_db, copy)
    con = duckdb.connect(str(copy))
    try:
        con.execute("UPDATE series SET scheduled_start = '2025-04-01T12:00:00Z' WHERE series_id = '1002'")
    finally:
        con.close()
    edited = TestClient(create_app(copy))
    later_sched = datetime.fromisoformat(edited.get("/api/series/1002").json()["as_of"])
    assert later_sched.tzinfo is not None
    assert later_sched == datetime(2025, 4, 1, 10, 0, tzinfo=UTC)


def test_series_detail_unknown_is_404(client):
    response = client.get("/api/series/does-not-exist")
    assert response.status_code == 404
    assert "does-not-exist" in response.json()["detail"]


def test_macro_returns_early_objectives_and_sides(tiny_db):
    add_objectives(tiny_db)
    add_champion_games(tiny_db, "c70", "alpha", ["g1", "g2", "g4"])
    client = TestClient(create_app(tiny_db))
    response = client.get("/api/teams/alpha/macro", params={"as_of": AFTER_ALL_GAMES})
    assert response.status_code == 200
    body = response.json()
    assert body["team_id"] == "alpha"
    assert body["games"] == 4
    assert body["first_grubs"] == {"taken": 1, "games": 2, "rate": 0.5}
    assert body["first_tower"]["games"] == 3
    assert body["first_tower_time_s"] == 550.0
    assert body["first_drake_time_s"] == 575.0
    assert body["blue"] == {"games": 4, "wins": 2, "win_rate": 0.5}
    assert body["red"] == {"games": 0, "wins": 0, "win_rate": None}
    # the fixture has Alpha pick c7 in three games already
    assert [c["champion_id"] for c in body["champions"]] == ["c7", "c70"]
    assert body["champions"][0].keys() == {
        "champion_id", "champion_name", "games", "first_grubs", "first_drake", "first_herald",
    }


def test_macro_applies_the_scout_filters(tiny_db):
    add_objectives(tiny_db)
    client = TestClient(create_app(tiny_db))
    since = client.get("/api/teams/alpha/macro", params={"as_of": AFTER_ALL_GAMES, "since": "2025-04-01T00:00:00Z"})
    assert since.json()["games"] == 2
    patch = client.get("/api/teams/alpha/macro", params={"as_of": AFTER_ALL_GAMES, "patch": "15.6"})
    assert patch.json()["games"] == 2
    league = client.get("/api/teams/alpha/macro", params={"as_of": AFTER_ALL_GAMES, "league": ["LEC"]})
    assert league.json()["games"] == 0


def test_macro_without_games_has_null_rates(client):
    response = client.get("/api/teams/alpha/macro", params={"as_of": BEFORE_ALL_GAMES})
    assert response.status_code == 200
    body = response.json()
    assert body["games"] == 0
    assert body["first_drake"] == {"taken": 0, "games": 0, "rate": None}
    assert body["first_tower_time_s"] is None
    assert body["blue"] == {"games": 0, "wins": 0, "win_rate": None}
    assert body["champions"] == []


def test_macro_unknown_team_is_404(client):
    assert client.get("/api/teams/nobody/macro").status_code == 404


def test_early_game_returns_points_first_blood_and_jungler_openings(tiny_db):
    add_kills(tiny_db)
    client = TestClient(create_app(tiny_db))
    response = client.get("/api/teams/alpha/early-game", params={"as_of": AFTER_ALL_GAMES})
    assert response.status_code == 200
    body = response.json()
    assert body.keys() == {
        "team_id", "games", "points", "first_blood", "first_blood_time_s", "first_gank", "first_gank_games",
        "no_early_gank", "first_gank_time_s", "kill_regions", "points_total",
    }
    assert (body["team_id"], body["games"]) == ("alpha", 4)
    assert len(body["points"]) == 7
    assert body["points_total"] == 7
    assert body["points"][0] == {"u": 0.1, "v": 0.5, "kind": "kill", "game_time_s": 150.0, "region": "top"}
    assert body["points"][1]["kind"] == "death"
    assert body["first_blood"] == {"taken": 2, "games": 3, "rate": 2 / 3}
    assert body["first_blood_time_s"] == 225.0
    assert body["first_gank"] == [
        {"region": "top", "count": 1},
        {"region": "mid", "count": 1},
        {"region": "bot", "count": 0},
        {"region": "jungle", "count": 0},
        {"region": "base", "count": 0},
    ]
    assert (body["first_gank_games"], body["no_early_gank"], body["first_gank_time_s"]) == (2, 2, 315.0)
    assert {r["region"]: r["count"] for r in body["kill_regions"]} == {
        "top": 1, "mid": 3, "bot": 0, "jungle": 0, "base": 1,
    }


def test_early_game_applies_the_scout_filters(tiny_db):
    add_kills(tiny_db)
    client = TestClient(create_app(tiny_db))
    since = client.get(
        "/api/teams/alpha/early-game", params={"as_of": AFTER_ALL_GAMES, "since": "2025-04-01T00:00:00Z"}
    )
    assert since.json()["games"] == 2
    patch = client.get("/api/teams/alpha/early-game", params={"as_of": AFTER_ALL_GAMES, "patch": "15.6"})
    assert patch.json()["games"] == 2
    league = client.get("/api/teams/alpha/early-game", params={"as_of": AFTER_ALL_GAMES, "league": ["LEC"]})
    assert league.json()["games"] == 0
    before = client.get("/api/teams/alpha/early-game", params={"as_of": "2025-03-15T00:00:00Z"})
    assert before.json()["games"] == 2


def test_early_game_without_kills_has_empty_points_and_null_times(client):
    response = client.get("/api/teams/alpha/early-game", params={"as_of": AFTER_ALL_GAMES})
    assert response.status_code == 200
    body = response.json()
    assert body["games"] == 4
    assert body["points"] == []
    assert body["first_blood"] == {"taken": 0, "games": 0, "rate": None}
    assert body["first_blood_time_s"] is None
    assert body["first_gank_time_s"] is None
    assert body["no_early_gank"] == 4


def test_early_game_without_a_kills_table_asks_for_a_new_setup(tiny_db):
    import duckdb

    con = duckdb.connect(str(tiny_db))
    try:
        con.execute("DROP TABLE kills")
    finally:
        con.close()
    response = TestClient(create_app(tiny_db)).get("/api/teams/alpha/early-game", params={"as_of": AFTER_ALL_GAMES})
    assert response.status_code == 503
    assert "planner setup" in response.json()["detail"]


def test_early_game_unknown_team_is_404(client):
    assert client.get("/api/teams/nobody/early-game").status_code == 404


def test_tendencies_return_the_four_lists(tiny_db):
    write_drafts(tiny_db)
    client = TestClient(create_app(tiny_db))
    response = client.get("/api/teams/alpha/tendencies", params={"as_of": AFTER_ALL_GAMES})
    assert response.status_code == 200
    body = response.json()
    assert body.keys() == {
        "team_id", "games", "first_picks_drafting_first", "first_picks_drafting_second", "last_picks",
        "flex_picks", "pocket_picks",
    }
    assert (body["team_id"], body["games"]) == ("alpha", 4)
    assert body["first_picks_drafting_first"][0] == {
        "champion_id": "c1", "champion_name": "Champion c1", "games": 2, "of": 3,
    }
    assert body["first_picks_drafting_second"] == [
        {"champion_id": "c3", "champion_name": "Champion c3", "games": 1, "of": 1}
    ]
    assert body["last_picks"][0] == {"champion_id": "c5", "champion_name": "Champion c5", "games": 3, "of": 4}
    assert body["flex_picks"] == [
        {
            "champion_id": "c7",
            "champion_name": "Champion c7",
            "roles": [{"role": "mid", "games": 2}, {"role": "top", "games": 1}],
        }
    ]
    assert body["pocket_picks"] == [
        {
            "player_id": "alpha-bot",
            "player_name": "Alpha-Bot",
            "role": "bot",
            "champion_id": "c9",
            "champion_name": "Champion c9",
            "games": 2,
            "wins": 2,
        }
    ]


def test_tendencies_apply_the_scout_filters(tiny_db):
    write_drafts(tiny_db)
    client = TestClient(create_app(tiny_db))
    since = client.get(
        "/api/teams/alpha/tendencies", params={"as_of": AFTER_ALL_GAMES, "since": "2025-04-01T00:00:00Z"}
    )
    assert since.json()["games"] == 2
    patch = client.get("/api/teams/alpha/tendencies", params={"as_of": AFTER_ALL_GAMES, "patch": "15.6"})
    assert patch.json()["games"] == 2
    league = client.get("/api/teams/alpha/tendencies", params={"as_of": AFTER_ALL_GAMES, "league": ["LEC"]})
    assert league.json()["games"] == 0


def test_tendencies_without_games_are_empty_lists(client):
    response = client.get("/api/teams/alpha/tendencies", params={"as_of": BEFORE_ALL_GAMES})
    assert response.status_code == 200
    assert response.json() == {
        "team_id": "alpha",
        "games": 0,
        "first_picks_drafting_first": [],
        "first_picks_drafting_second": [],
        "last_picks": [],
        "flex_picks": [],
        "pocket_picks": [],
    }


def test_tendencies_unknown_team_is_404(client):
    assert client.get("/api/teams/nobody/tendencies").status_code == 404


def test_plan_rejects_a_team_against_itself(client):
    response = client.post("/api/plan", json=_plan_request(them="alpha"))
    assert response.status_code == 422
    assert "different teams" in response.text


def test_plan_rejects_more_earlier_games_than_a_series_has(client):
    game = {"blue_team_id": "alpha", "red_team_id": "bravo", "first_team_id": "alpha", "actions": []}
    response = client.post("/api/plan", json=_plan_request(previous=[game] * 5, winners=["alpha"] * 5))
    assert response.status_code == 422


def test_plan_rejects_a_draft_longer_than_twenty_steps(client):
    actions = [{"action": "ban", "team_id": "alpha", "champion_id": "c1"}] * 21
    game = {"blue_team_id": "alpha", "red_team_id": "bravo", "first_team_id": "alpha", "actions": actions}
    assert client.post("/api/plan", json=_plan_request(current=game)).status_code == 422


def test_draft_next_rejects_a_team_against_itself(client):
    game = {"blue_team_id": "alpha", "red_team_id": "alpha", "first_team_id": "alpha", "actions": []}
    body = {"as_of": AFTER_ALL_GAMES, "preset": "hard", "best_of": 3, "team_a": "alpha", "team_b": "alpha", "current": game}
    assert client.post("/api/draft/next", json=body).status_code == 422


def test_plan_gives_up_with_503_while_every_slot_is_busy(tiny_db, monkeypatch):
    import threading

    from planner.api import app as api_app

    started, release = threading.Event(), threading.Event()
    real_plan_for = api_app.plan_for

    def slow_plan_for(*args, **kwargs):
        started.set()
        release.wait(timeout=10)
        return real_plan_for(*args, **kwargs)

    monkeypatch.setattr(api_app, "plan_for", slow_plan_for)
    busy = TestClient(create_app(tiny_db, max_parallel_plans=1, plan_wait_seconds=0.05))
    first: dict = {}
    worker = threading.Thread(target=lambda: first.update(response=busy.post("/api/plan", json=_plan_request())))
    worker.start()
    assert started.wait(timeout=10)
    second = busy.post("/api/plan", json=_plan_request())
    release.set()
    worker.join(timeout=10)
    assert second.status_code == 503
    assert second.headers["retry-after"] == "1"
    assert "busy" in second.json()["detail"]
    assert first["response"].status_code == 200
    # The slot is free again afterwards.
    assert busy.post("/api/plan", json=_plan_request()).status_code == 200


def test_responses_carry_security_headers_and_docs_keep_their_cdn_assets(client):
    health = client.get("/api/health")
    assert health.headers["x-content-type-options"] == "nosniff"
    assert health.headers["x-frame-options"] == "DENY"
    assert health.headers["referrer-policy"] == "no-referrer"
    policy = health.headers["content-security-policy"]
    assert "script-src 'self'" in policy
    assert "frame-ancestors 'none'" in policy
    docs = client.get("/docs")
    assert docs.headers["x-content-type-options"] == "nosniff"
    assert "content-security-policy" not in docs.headers


def test_built_ui_serves_files_in_the_build_and_nothing_outside_it(tiny_db, tmp_path):
    ui = tmp_path / "ui"
    ui.mkdir()
    (ui / "index.html").write_text("<html>planner ui</html>", encoding="utf-8")
    (ui / "favicon.svg").write_text("<svg/>", encoding="utf-8")
    (ui / "sub").mkdir()
    (ui / "sub" / "inner.txt").write_text("inner", encoding="utf-8")
    (tmp_path / "secret.txt").write_text("secret", encoding="utf-8")
    client = TestClient(create_app(tiny_db, ui_dir=ui))
    assert client.get("/favicon.svg").text == "<svg/>"
    assert client.get("/sub/inner.txt").text == "inner"
    assert "secret" not in client.get("/sub/../../secret.txt").text
    assert "secret" not in client.get("/sub/%2e%2e/%2e%2e/secret.txt").text
    assert "secret" not in client.get("/../secret.txt").text
    assert "secret" not in client.get("/%2e%2e/secret.txt").text
