"""FastAPI application that serves as-of profiles, draft rules and next-action predictions from the DuckDB file."""

import hashlib
import threading
import time
from collections import OrderedDict, deque
from collections.abc import Callable
from dataclasses import asdict
from datetime import UTC, date, datetime
from functools import lru_cache
from pathlib import Path
from typing import Annotated

import anthropic
import duckdb
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, HTMLResponse, Response
from fastapi.staticfiles import StaticFiles

from planner.api.models import (
    ActionIn,
    BanTendencyOut,
    BriefOut,
    BriefRequestIn,
    ChampionOut,
    DraftNextOut,
    DraftRequestIn,
    EvaluationOut,
    GameIn,
    GameOutlookOut,
    HealthOut,
    MetaOut,
    PlanOut,
    PlanRequestIn,
    PredictionOut,
    PresetOut,
    ReasonItemOut,
    RecommendationOut,
    ReplayGameOut,
    RoleOutlookOut,
    SeriesDetailOut,
    SeriesSummaryOut,
    StepOut,
    TeamEarlyGameOut,
    TeamMacroOut,
    TeamOut,
    TeamPoolOut,
    TeamTendenciesOut,
)
from planner.brief import (
    BriefClient,
    BriefFailed,
    BriefRefused,
    UnsupportedNumbers,
    api_key,
    brief_available,
    build_facts,
    map_tempo_facts,
    write_brief,
)
from planner.config import default_ui_dir
from planner.early_game import team_early_game
from planner.evaluation import read_report, report_path
from planner.macro import team_macro
from planner.next_action import Priors, TeamContext, load_priors, predict
from planner.profiles import (
    ProfileQuery,
    ban_tendencies,
    patch_key,
    role_player_champions,
    role_players,
    team_role_pool,
)
from planner.rules import PRESETS, GameDraft, IllegalAction, PlayedAction, apply, legal_champions, step_at
from planner.simulator import SeriesState, plan_for
from planner.tendencies import team_tendencies

ANTHROPIC_API_URL = "https://api.anthropic.com"
# A plan keeps a CPU busy for one to three seconds, so only a few run at once; the others wait and then give up.
MAX_PARALLEL_PLANS = 2
PLAN_WAIT_SECONDS = 20.0
# Each prep brief is a paid model request (up to two attempts, each retried at most twice by the client).
BRIEFS_PER_MINUTE = 5
BRIEF_CACHE_SIZE = 32
SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
}
# The web UI loads its scripts and fonts from itself and champion images and names from Riot's Data Dragon.
CONTENT_SECURITY_POLICY = (
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: https://ddragon.leagueoflegends.com; font-src 'self' data:; "
    "connect-src 'self' https://ddragon.leagueoflegends.com; object-src 'none'; base-uri 'self'; "
    "frame-ancestors 'none'"
)
# The interactive API docs load their assets from a CDN, so they keep to the headers above without the policy.
DOCS_PATHS = ("/docs", "/redoc", "/openapi.json")
BRIEF_UNAVAILABLE = "Set ANTHROPIC_API_KEY before starting the server to write a prep brief."
PRESET_LABELS = {
    "hard": "Hard Fearless",
    "hard-final-reset": "Hard Fearless, last game resets",
    "soft": "Soft Fearless",
    "off": "Standard draft",
}
DB_OUTDATED = "database is out of date (no kills table); run `uv run planner setup` again"
DB_MISSING = "database not found; run `uv run planner setup` first"
NO_EVALUATION = "no evaluation yet; run `uv run planner evaluate`"
PREDICTIONS_SHOWN = 20
UI_NOT_BUILT = (
    "<!doctype html><html><body><p>The web UI is not built yet. "
    "Run <code>npm ci</code> and <code>npm run build</code> in <code>frontend/</code>, "
    "then restart <code>planner serve</code>.</p></body></html>"
)

LEAGUES_SQL = """
SELECT DISTINCT s.league FROM games AS g JOIN series AS s USING (series_id)
WHERE g.valid AND s.league IS NOT NULL AND s.league <> ''
"""
PATCHES_SQL = "SELECT DISTINCT patch FROM games WHERE valid AND patch IS NOT NULL AND patch <> ''"
GAME_SPAN_SQL = "SELECT min(started_at), max(started_at) FROM games WHERE valid"

TEAMS_SQL = """
SELECT t.team_id, t.name, latest.league, counts.games, counts.last_played
FROM teams AS t
JOIN (
    SELECT team_id, count(*) AS games, max(started_at) AS last_played
    FROM (
        SELECT blue_team_id AS team_id, started_at FROM games WHERE valid
        UNION ALL
        SELECT red_team_id AS team_id, started_at FROM games WHERE valid
    )
    GROUP BY team_id
) AS counts USING (team_id)
LEFT JOIN (
    SELECT team_id, arg_max(league, started_at) AS league
    FROM (
        SELECT g.blue_team_id AS team_id, g.started_at, s.league
        FROM games AS g JOIN series AS s USING (series_id) WHERE g.valid
        UNION ALL
        SELECT g.red_team_id AS team_id, g.started_at, s.league
        FROM games AS g JOIN series AS s USING (series_id) WHERE g.valid
    )
    GROUP BY team_id
) AS latest USING (team_id)
ORDER BY t.name, t.team_id
"""

CHAMPIONS_SQL = """
SELECT champion_id, name
FROM champions
ORDER BY coalesce(NULLIF(name, ''), champion_id), champion_id
"""

SERIES_SQL = """
WITH action_counts AS (
    SELECT game_id, count(*) AS actions
    FROM draft_actions
    GROUP BY game_id
),
series_teams AS (
    SELECT
        s.series_id,
        NULLIF(s.league, '') AS league,
        NULLIF(s.event, '') AS event,
        s.format,
        coalesce(min(g.started_at), s.scheduled_start) AS started_at,
        least(s.scheduled_start, min(g.started_at)) AS as_of,
        arg_min(g.blue_team_id, g.game_number) AS team_a,
        arg_min(g.red_team_id, g.game_number) AS team_b,
        bool_or(
            CAST($team AS VARCHAR) IS NOT NULL
            AND CAST($team AS VARCHAR) IN (g.blue_team_id, g.red_team_id)
        ) AS has_team
    FROM series AS s
    JOIN games AS g USING (series_id)
    LEFT JOIN action_counts AS ac USING (game_id)
    WHERE CAST($series_id AS VARCHAR) IS NULL OR s.series_id = CAST($series_id AS VARCHAR)
    GROUP BY s.series_id, s.league, s.event, s.format, s.scheduled_start
    HAVING count(*) >= 1
       AND bool_and(coalesce(g.valid, false) AND coalesce(ac.actions, 0) = 20)
)
SELECT
    st.series_id,
    st.league,
    st.event,
    st.started_at,
    st.as_of,
    st.format,
    st.team_a,
    coalesce(NULLIF(ta.name, ''), st.team_a) AS team_a_name,
    st.team_b,
    coalesce(NULLIF(tb.name, ''), st.team_b) AS team_b_name,
    count(*) FILTER (WHERE g.winner_team_id = st.team_a) AS wins_a,
    count(*) FILTER (WHERE g.winner_team_id = st.team_b) AS wins_b
FROM series_teams AS st
JOIN games AS g USING (series_id)
LEFT JOIN teams AS ta ON ta.team_id = st.team_a
LEFT JOIN teams AS tb ON tb.team_id = st.team_b
WHERE CAST($team AS VARCHAR) IS NULL OR st.has_team
GROUP BY ALL
ORDER BY st.started_at DESC, st.series_id DESC
LIMIT $limit
"""

SERIES_GAMES_SQL = """
SELECT game_id, game_number, blue_team_id, red_team_id, first_team_id, winner_team_id
FROM games
WHERE series_id = $series_id
ORDER BY game_number, game_id
"""

SERIES_ACTIONS_SQL = """
SELECT g.game_id, d.action, d.team_id, d.champion_id
FROM games AS g
JOIN draft_actions AS d USING (game_id)
WHERE g.series_id = $series_id
ORDER BY g.game_number, d.seq
"""


def _anthropic_client() -> BriefClient:
    # The facts may only go to Anthropic's own API, whose retention opt-out covers this project, so an inherited
    # ANTHROPIC_BASE_URL (a proxy or gateway) is deliberately ignored.
    return anthropic.Anthropic(api_key=api_key(), base_url=ANTHROPIC_API_URL, timeout=90.0, max_retries=2)


def create_app(
    db_path: Path,
    ui_dir: Path | None = None,
    brief_client: Callable[[], BriefClient] = _anthropic_client,
    max_parallel_plans: int = MAX_PARALLEL_PLANS,
    plan_wait_seconds: float = PLAN_WAIT_SECONDS,
    briefs_per_minute: int = BRIEFS_PER_MINUTE,
) -> FastAPI:
    db_path = Path(db_path)
    ui_dir = Path(ui_dir) if ui_dir is not None else default_ui_dir()
    app = FastAPI(title="Fearless Series Planner API")
    plan_slots = threading.BoundedSemaphore(max_parallel_plans)
    brief_times: deque[float] = deque()
    brief_cache: OrderedDict[str, BriefOut] = OrderedDict()
    brief_lock = threading.Lock()

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next) -> Response:
        response = await call_next(request)
        for name, value in SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
        if not request.url.path.startswith(DOCS_PATHS):
            response.headers.setdefault("Content-Security-Policy", CONTENT_SECURITY_POLICY)
        return response

    def connect() -> duckdb.DuckDBPyConnection:
        if not db_path.is_file():
            raise HTTPException(status_code=503, detail=DB_MISSING)
        return duckdb.connect(str(db_path), read_only=True)

    def mtime() -> int:
        return db_path.stat().st_mtime_ns

    @lru_cache(maxsize=256)
    def cached_pool(_mtime: int, team_id: str, q: ProfileQuery) -> dict | None:
        con = connect()
        try:
            if not _team_exists(con, team_id):
                return None
            roles = team_role_pool(con, team_id, q)
            players = role_players(con, team_id, q)
            own = role_player_champions(con, team_id, q)
        finally:
            con.close()
        return {
            "team_id": team_id,
            "as_of": q.as_of,
            "roles": {role: [asdict(c) for c in items] for role, items in roles.items()},
            "players": {
                role: [
                    {
                        "player_id": pid,
                        "name": name,
                        "games": games,
                        "champions": [asdict(c) for c in own[role].get(pid, [])],
                    }
                    for pid, name, games in items
                ]
                for role, items in players.items()
            },
        }

    @lru_cache(maxsize=256)
    def cached_bans(_mtime: int, team_id: str, q: ProfileQuery) -> list[dict] | None:
        con = connect()
        try:
            if not _team_exists(con, team_id):
                return None
            return [asdict(b) for b in ban_tendencies(con, team_id, q)]
        finally:
            con.close()

    @lru_cache(maxsize=256)
    def cached_macro(_mtime: int, team_id: str, q: ProfileQuery) -> dict | None:
        con = connect()
        try:
            macro = team_macro(con, team_id, q)
        finally:
            con.close()
        return None if macro is None else asdict(macro)

    @lru_cache(maxsize=256)
    def cached_early_game(_mtime: int, team_id: str, q: ProfileQuery) -> dict | None:
        con = connect()
        try:
            early_game = team_early_game(con, team_id, q)
        finally:
            con.close()
        return None if early_game is None else asdict(early_game)

    @lru_cache(maxsize=256)
    def cached_tendencies(_mtime: int, team_id: str, q: ProfileQuery) -> dict | None:
        con = connect()
        try:
            tendencies = team_tendencies(con, team_id, q)
        finally:
            con.close()
        return None if tendencies is None else asdict(tendencies)

    @lru_cache(maxsize=8)
    def cached_priors(_mtime: int, as_of_day: date) -> Priors:
        con = connect()
        try:
            return load_priors(con, datetime(as_of_day.year, as_of_day.month, as_of_day.day, tzinfo=UTC))
        finally:
            con.close()

    def build_query(
        as_of: datetime | None, since: datetime | None, league: list[str] | None, patch: list[str] | None
    ) -> ProfileQuery:
        return ProfileQuery(
            as_of=as_of or datetime.now(UTC), since=since, leagues=tuple(league or ()), patches=tuple(patch or ())
        )

    as_of_param = Annotated[datetime | None, Query()]
    since_param = Annotated[datetime | None, Query()]
    league_param = Annotated[list[str] | None, Query()]
    patch_param = Annotated[list[str] | None, Query()]

    @app.get("/api/health")
    def health() -> HealthOut:
        return HealthOut(status="ok", database=db_path.is_file(), brief=brief_available())

    @app.get("/api/teams")
    def teams() -> list[TeamOut]:
        con = connect()
        try:
            rows = con.execute(TEAMS_SQL).fetchall()
        finally:
            con.close()
        return [
            TeamOut(team_id=r[0], name=r[1] or r[0], league=r[2], games=r[3], last_played=r[4]) for r in rows
        ]

    @app.get("/api/meta")
    def meta() -> MetaOut:
        con = connect()
        try:
            leagues = sorted(r[0] for r in con.execute(LEAGUES_SQL).fetchall())
            patches = [r[0] for r in con.execute(PATCHES_SQL).fetchall()]
            first_game, last_game = con.execute(GAME_SPAN_SQL).fetchone()
        finally:
            con.close()
        patches.sort(key=patch_key, reverse=True)
        return MetaOut(leagues=leagues, patches=patches, first_game=first_game, last_game=last_game)

    @app.get("/api/teams/{team_id}/pool")
    def pool(
        team_id: str,
        as_of: as_of_param = None,
        since: since_param = None,
        league: league_param = None,
        patch: patch_param = None,
    ) -> TeamPoolOut:
        if not db_path.is_file():
            raise HTTPException(status_code=503, detail=DB_MISSING)
        result = cached_pool(mtime(), team_id, build_query(as_of, since, league, patch))
        if result is None:
            raise HTTPException(status_code=404, detail=f"unknown team {team_id}")
        return TeamPoolOut(**result)

    @app.get("/api/teams/{team_id}/bans")
    def bans(
        team_id: str,
        as_of: as_of_param = None,
        since: since_param = None,
        league: league_param = None,
        patch: patch_param = None,
    ) -> list[BanTendencyOut]:
        if not db_path.is_file():
            raise HTTPException(status_code=503, detail=DB_MISSING)
        result = cached_bans(mtime(), team_id, build_query(as_of, since, league, patch))
        if result is None:
            raise HTTPException(status_code=404, detail=f"unknown team {team_id}")
        return [BanTendencyOut(**item) for item in result]

    @app.get("/api/teams/{team_id}/macro")
    def macro(
        team_id: str,
        as_of: as_of_param = None,
        since: since_param = None,
        league: league_param = None,
        patch: patch_param = None,
    ) -> TeamMacroOut:
        if not db_path.is_file():
            raise HTTPException(status_code=503, detail=DB_MISSING)
        result = cached_macro(mtime(), team_id, build_query(as_of, since, league, patch))
        if result is None:
            raise HTTPException(status_code=404, detail=f"unknown team {team_id}")
        return TeamMacroOut(**result)

    @app.get("/api/teams/{team_id}/early-game")
    def early_game(
        team_id: str,
        as_of: as_of_param = None,
        since: since_param = None,
        league: league_param = None,
        patch: patch_param = None,
    ) -> TeamEarlyGameOut:
        if not db_path.is_file():
            raise HTTPException(status_code=503, detail=DB_MISSING)
        try:
            result = cached_early_game(mtime(), team_id, build_query(as_of, since, league, patch))
        except duckdb.CatalogException as error:
            # a database built before the kills table existed
            raise HTTPException(status_code=503, detail=DB_OUTDATED) from error
        if result is None:
            raise HTTPException(status_code=404, detail=f"unknown team {team_id}")
        return TeamEarlyGameOut(**result)

    @app.get("/api/teams/{team_id}/tendencies")
    def tendencies(
        team_id: str,
        as_of: as_of_param = None,
        since: since_param = None,
        league: league_param = None,
        patch: patch_param = None,
    ) -> TeamTendenciesOut:
        if not db_path.is_file():
            raise HTTPException(status_code=503, detail=DB_MISSING)
        result = cached_tendencies(mtime(), team_id, build_query(as_of, since, league, patch))
        if result is None:
            raise HTTPException(status_code=404, detail=f"unknown team {team_id}")
        return TeamTendenciesOut(**result)

    @app.get("/api/rules/presets")
    def presets() -> list[PresetOut]:
        return [
            PresetOut(name=p.name, fearless=p.fearless, final_game_reset=p.final_game_reset)
            for p in PRESETS.values()
        ]

    @app.post("/api/draft/next")
    def draft_next(request: DraftRequestIn) -> DraftNextOut:
        if not db_path.is_file():
            raise HTTPException(status_code=503, detail=DB_MISSING)
        preset = PRESETS.get(request.preset)
        if preset is None:
            raise HTTPException(status_code=422, detail=f"unknown preset {request.preset}")
        as_of = request.as_of or datetime.now(UTC)
        if as_of.tzinfo is None:
            as_of = as_of.replace(tzinfo=UTC)
        previous = [_to_draft(g, number) for number, g in enumerate(request.previous, start=1)]
        current = _to_draft(request.current, len(previous) + 1)
        priors = cached_priors(mtime(), as_of.astimezone(UTC).date())
        con = connect()
        try:
            names = dict(con.execute("SELECT champion_id, name FROM champions").fetchall())
            known_teams = {row[0] for row in con.execute("SELECT team_id FROM teams").fetchall()}
            _require_known(request, previous, current, names, known_teams)
            game = _replay(preset, request.best_of, previous, current)
            upcoming = step_at(game, len(game.actions))
            if upcoming is None:
                return DraftNextOut(step=None, legal=[], predictions=[])
            step, acting_id = upcoming
            opponent_id = game.red_team_id if acting_id == game.blue_team_id else game.blue_team_id
            query = ProfileQuery(as_of=as_of)
            acting = _team_context(con, acting_id, query)
            opponent = _team_context(con, opponent_id, query)
        finally:
            con.close()
        legal = sorted(legal_champions(preset, request.best_of, previous, game, names))
        ranked = predict(game, previous, request.best_of, preset, acting, opponent, priors, names)
        return DraftNextOut(
            step=StepOut(seq=step.seq, action=step.action, team_id=acting_id),
            legal=legal,
            predictions=[
                PredictionOut(champion_id=c, name=names[c], probability=p) for c, p in ranked[:PREDICTIONS_SHOWN]
            ],
        )

    @app.post("/api/plan")
    def series_plan(request: PlanRequestIn) -> PlanOut:
        if not db_path.is_file():
            raise HTTPException(status_code=503, detail=DB_MISSING)
        preset = PRESETS.get(request.preset)
        if preset is None:
            raise HTTPException(status_code=422, detail=f"unknown preset {request.preset}")
        as_of = request.as_of or datetime.now(UTC)
        if as_of.tzinfo is None:
            as_of = as_of.replace(tzinfo=UTC)
        as_of = as_of.astimezone(UTC)
        previous = tuple(_to_draft(g, number) for number, g in enumerate(request.previous, start=1))
        current = _to_draft(request.current, len(previous) + 1) if request.current else None
        con = connect()
        try:
            names = dict(con.execute("SELECT champion_id, name FROM champions").fetchall())
            known_teams = {row[0] for row in con.execute("SELECT team_id FROM teams").fetchall()}
            _require_known_plan(request, previous, current, names, known_teams)
            try:
                state = SeriesState(
                    request.best_of, preset, request.us, request.them, previous, tuple(request.winners), current
                )
                if not plan_slots.acquire(timeout=plan_wait_seconds):
                    raise HTTPException(
                        status_code=503,
                        detail="the server is busy planning other series; try again shortly",
                        headers={"Retry-After": str(max(1, int(plan_wait_seconds)))},
                    )
                try:
                    result = plan_for(con, state, as_of, db_path, request.playouts)
                finally:
                    plan_slots.release()
            except ValueError as error:
                raise HTTPException(status_code=422, detail=str(error)) from error
        finally:
            con.close()
        return PlanOut(
            games=[
                GameOutlookOut(
                    game_number=g.game_number,
                    p_played=g.p_played,
                    rows=[RoleOutlookOut(side=r.side, role=r.role, avail=r.avail) for r in g.rows],
                )
                for g in result.games
            ],
            recommendations=[
                RecommendationOut(
                    kind=r.candidate.kind,
                    champion_id=r.candidate.champion_id,
                    name=names.get(r.candidate.champion_id, r.candidate.champion_id),
                    from_game=r.from_game,
                    gain=r.gain,
                    reasons=list(r.reasons),
                    reason_items=[ReasonItemOut(**i) for i in r.reason_items],
                )
                for r in result.recommendations
            ],
            playouts=result.playouts,
            seconds=result.seconds,
        )

    @app.post("/api/brief")
    def prep_brief(request: BriefRequestIn) -> BriefOut:
        if not brief_available():
            raise HTTPException(status_code=503, detail=BRIEF_UNAVAILABLE)
        # The same request against the same database answers from memory, so repeated clicks cost nothing.
        cache_key = hashlib.sha256(f"{mtime()}:{request.model_dump_json()}".encode()).hexdigest()
        with brief_lock:
            if cache_key in brief_cache:
                brief_cache.move_to_end(cache_key)
                return brief_cache[cache_key]
            now = time.monotonic()
            while brief_times and now - brief_times[0] > 60:
                brief_times.popleft()
            if len(brief_times) >= briefs_per_minute:
                raise HTTPException(
                    status_code=429,
                    detail="too many prep briefs requested; try again in a minute",
                    headers={"Retry-After": "60"},
                )
            brief_times.append(now)
        plan = series_plan(request)
        as_of = request.as_of or datetime.now(UTC)
        as_of = (as_of.replace(tzinfo=UTC) if as_of.tzinfo is None else as_of).astimezone(UTC)
        query = ProfileQuery(
            as_of=as_of, since=request.since, leagues=tuple(request.leagues), patches=tuple(request.patches)
        )
        con = connect()
        try:
            team_names = dict(con.execute("SELECT team_id, name FROM teams").fetchall())
        finally:
            con.close()
        teams = []
        for side, team_id in (("us", request.us), ("them", request.them)):
            pool = cached_pool(mtime(), team_id, query) or {"roles": {}}
            bans = sorted(cached_bans(mtime(), team_id, query) or [], key=lambda b: -b["ban_rate_against_team"])
            teams.append(
                {
                    "name": team_names.get(team_id, team_id),
                    "side": side,
                    "roles": pool["roles"],
                    "banned_against": bans,
                    "map_tempo": map_tempo_facts(cached_macro(mtime(), team_id, query)),
                }
            )
        facts = build_facts(
            series={
                "our_team": teams[0]["name"],
                "opponent": teams[1]["name"],
                "format": f"Best of {request.best_of}",
                "rules": PRESET_LABELS.get(request.preset, request.preset),
                "games_already_played": len(request.previous),
            },
            teams=teams,
            plan=plan.model_dump(),
        )
        try:
            brief = write_brief(facts, brief_client())
        except (UnsupportedNumbers, BriefRefused, BriefFailed) as error:
            raise HTTPException(status_code=502, detail=str(error)) from error
        except anthropic.APIStatusError as error:
            raise HTTPException(
                status_code=502, detail=f"the language model service answered {error.status_code}"
            ) from error
        except anthropic.APIConnectionError as error:
            raise HTTPException(status_code=502, detail="the language model service could not be reached") from error
        except anthropic.APIError as error:
            raise HTTPException(status_code=502, detail="the language model service gave an unreadable answer") from error
        written = BriefOut(text=brief.text, model=brief.model, seconds=brief.seconds)
        with brief_lock:
            brief_cache[cache_key] = written
            while len(brief_cache) > BRIEF_CACHE_SIZE:
                brief_cache.popitem(last=False)
        return written

    @app.get("/api/model/evaluation")
    def evaluation() -> EvaluationOut:
        report = read_report(report_path(db_path))
        if report is None:
            raise HTTPException(status_code=404, detail=NO_EVALUATION)
        return EvaluationOut(**asdict(report))

    @app.get("/api/champions")
    def champions() -> list[ChampionOut]:
        con = connect()
        try:
            rows = con.execute(CHAMPIONS_SQL).fetchall()
        finally:
            con.close()
        return [ChampionOut(champion_id=r[0], name=r[1] or r[0]) for r in rows]

    @app.get("/api/series")
    def series_list(
        team: Annotated[str | None, Query()] = None,
        limit: Annotated[int, Query(ge=1, le=500)] = 50,
    ) -> list[SeriesSummaryOut]:
        con = connect()
        try:
            rows = con.execute(SERIES_SQL, {"team": team or None, "series_id": None, "limit": limit}).fetchall()
        finally:
            con.close()
        return [_summary_row(r)[0] for r in rows]

    @app.get("/api/series/{series_id}")
    def series_detail(series_id: str) -> SeriesDetailOut:
        con = connect()
        try:
            row = con.execute(SERIES_SQL, {"team": None, "series_id": series_id, "limit": 1}).fetchone()
            if row is None:
                raise HTTPException(status_code=404, detail=f"unknown series {series_id}")
            game_rows = con.execute(SERIES_GAMES_SQL, {"series_id": series_id}).fetchall()
            action_rows = con.execute(SERIES_ACTIONS_SQL, {"series_id": series_id}).fetchall()
        finally:
            con.close()
        summary, as_of = _summary_row(row)
        actions_by_game: dict[str, list[ActionIn]] = {g[0]: [] for g in game_rows}
        for game_id, action, team_id, champion_id in action_rows:
            actions_by_game[game_id].append(ActionIn(action=action, team_id=team_id, champion_id=champion_id))
        games = [
            ReplayGameOut(
                game_number=game_number,
                blue_team_id=blue_team_id,
                red_team_id=red_team_id,
                first_team_id=first_team_id or actions_by_game[game_id][0].team_id,
                winner_team_id=winner_team_id,
                actions=actions_by_game[game_id],
            )
            for game_id, game_number, blue_team_id, red_team_id, first_team_id, winner_team_id in game_rows
        ]
        return SeriesDetailOut(summary=summary, as_of=as_of, games=games)

    index_file = ui_dir / "index.html"
    if index_file.is_file():
        if (ui_dir / "assets").is_dir():
            app.mount("/assets", StaticFiles(directory=ui_dir / "assets"), name="assets")

        ui_root = ui_dir.resolve()

        @app.get("/{path:path}", include_in_schema=False)
        def ui(path: str) -> FileResponse:
            if path == "api" or path.startswith("api/"):
                raise HTTPException(status_code=404, detail="Not Found")
            # Files at the top of the build (favicon, web manifest) are served as they are; every other path is a page.
            candidate = (ui_root / path).resolve()
            if path and candidate.is_file() and candidate.parent == ui_root:
                return FileResponse(candidate)
            return FileResponse(index_file)

    else:

        @app.get("/", include_in_schema=False)
        def ui_not_built() -> HTMLResponse:
            return HTMLResponse(UI_NOT_BUILT)

    return app


def _to_draft(game: GameIn, number: int) -> GameDraft:
    return GameDraft(
        number,
        game.blue_team_id,
        game.red_team_id,
        game.first_team_id,
        tuple(PlayedAction(a.action, a.team_id, a.champion_id) for a in game.actions),
    )


def _require_known(
    request: DraftRequestIn,
    previous: list[GameDraft],
    current: GameDraft,
    champions: dict[str, str],
    teams: set[str],
) -> None:
    team_ids = [request.team_a, request.team_b]
    for game in (*previous, current):
        team_ids += [game.blue_team_id, game.red_team_id, game.first_team_id]
        team_ids += [a.team_id for a in game.actions]
    for team_id in team_ids:
        if team_id not in teams:
            raise HTTPException(status_code=422, detail=f"unknown team {team_id}")
    for game in (*previous, current):
        for action in game.actions:
            if action.champion_id not in champions:
                raise HTTPException(status_code=422, detail=f"unknown champion {action.champion_id}")


def _require_known_plan(
    request: PlanRequestIn,
    previous: tuple[GameDraft, ...],
    current: GameDraft | None,
    champions: dict[str, str],
    teams: set[str],
) -> None:
    games = (*previous, *((current,) if current else ()))
    team_ids = [request.us, request.them, *request.winners]
    for game in games:
        team_ids += [game.blue_team_id, game.red_team_id, game.first_team_id]
        team_ids += [a.team_id for a in game.actions]
    for team_id in team_ids:
        if team_id not in teams:
            raise HTTPException(status_code=422, detail=f"unknown team {team_id}")
    for game in games:
        for action in game.actions:
            if action.champion_id not in champions:
                raise HTTPException(status_code=422, detail=f"unknown champion {action.champion_id}")


def _replay(preset, best_of: int, previous: list[GameDraft], current: GameDraft) -> GameDraft:
    """Rebuild the current game step by step so every action is checked against the rules."""
    if current.first_team_id not in (current.blue_team_id, current.red_team_id):
        raise HTTPException(status_code=422, detail=f"first team {current.first_team_id} is not playing the game")
    game = GameDraft(current.game_number, current.blue_team_id, current.red_team_id, current.first_team_id)
    try:
        for index, played in enumerate(current.actions):
            expected = step_at(game, index)
            if expected is not None and (expected[0].action, expected[1]) != (played.action, played.team_id):
                raise IllegalAction(
                    f"step {expected[0].seq} must be a {expected[0].action} by {expected[1]}, "
                    f"not a {played.action} by {played.team_id}"
                )
            game = apply(preset, best_of, previous, game, played.champion_id)
    except IllegalAction as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return game


def _team_context(con: duckdb.DuckDBPyConnection, team_id: str, query: ProfileQuery) -> TeamContext:
    row = con.execute(
        """
        SELECT arg_max(s.league, g.started_at)
        FROM games AS g JOIN series AS s USING (series_id)
        WHERE g.valid AND $team_id IN (g.blue_team_id, g.red_team_id)
          AND g.started_at < CAST($as_of AS TIMESTAMPTZ)
        """,
        {"team_id": team_id, "as_of": query.as_of.isoformat()},
    ).fetchone()
    league = row[0] if row and row[0] else ""
    return TeamContext(team_id, league, team_role_pool(con, team_id, query), ban_tendencies(con, team_id, query))


def _team_exists(con: duckdb.DuckDBPyConnection, team_id: str) -> bool:
    return con.execute("SELECT 1 FROM teams WHERE team_id = $team_id", {"team_id": team_id}).fetchone() is not None


def _utc(moment: datetime) -> datetime:
    return moment.replace(tzinfo=UTC) if moment.tzinfo is None else moment.astimezone(UTC)


def _best_of(series_format: str | None) -> int:
    try:
        return max(1, int(str(series_format).rsplit("-", 1)[-1]))
    except ValueError:
        return 1


def _summary_row(row: tuple) -> tuple[SeriesSummaryOut, datetime]:
    summary = SeriesSummaryOut(
        series_id=row[0],
        league=row[1],
        event=row[2],
        started_at=_utc(row[3]),
        best_of=_best_of(row[5]),
        team_a=row[6],
        team_a_name=row[7],
        team_b=row[8],
        team_b_name=row[9],
        wins_a=row[10],
        wins_b=row[11],
    )
    return summary, _utc(row[4])
