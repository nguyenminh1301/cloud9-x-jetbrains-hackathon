"""FastAPI application that serves as-of team pools and ban tendencies from the DuckDB file."""

from dataclasses import asdict
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path
from typing import Annotated

import duckdb
from fastapi import FastAPI, HTTPException, Query

from planner.api.models import BanTendencyOut, HealthOut, TeamOut, TeamPoolOut
from planner.profiles import ProfileQuery, ban_tendencies, role_players, team_role_pool

DB_MISSING = "database not found; run `uv run planner setup` first"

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


def create_app(db_path: Path) -> FastAPI:
    db_path = Path(db_path)
    app = FastAPI(title="Fearless Series Planner API")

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
        finally:
            con.close()
        return {
            "team_id": team_id,
            "as_of": q.as_of,
            "roles": {role: [asdict(c) for c in items] for role, items in roles.items()},
            "players": {
                role: [{"player_id": pid, "name": name, "games": games} for pid, name, games in items]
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

    def build_query(
        as_of: datetime | None, since: datetime | None, league: list[str], patch: list[str]
    ) -> ProfileQuery:
        return ProfileQuery(
            as_of=as_of or datetime.now(UTC), since=since, leagues=tuple(league), patches=tuple(patch)
        )

    AsOf = Annotated[datetime | None, Query()]
    Since = Annotated[datetime | None, Query()]
    League = Annotated[list[str], Query()]
    Patch = Annotated[list[str], Query()]

    @app.get("/api/health")
    def health() -> HealthOut:
        return HealthOut(status="ok", database=db_path.is_file())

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

    @app.get("/api/teams/{team_id}/pool")
    def pool(
        team_id: str, as_of: AsOf = None, since: Since = None, league: League = [], patch: Patch = []
    ) -> TeamPoolOut:
        if not db_path.is_file():
            raise HTTPException(status_code=503, detail=DB_MISSING)
        result = cached_pool(mtime(), team_id, build_query(as_of, since, league, patch))
        if result is None:
            raise HTTPException(status_code=404, detail=f"unknown team {team_id}")
        return TeamPoolOut(**result)

    @app.get("/api/teams/{team_id}/bans")
    def bans(
        team_id: str, as_of: AsOf = None, since: Since = None, league: League = [], patch: Patch = []
    ) -> list[BanTendencyOut]:
        if not db_path.is_file():
            raise HTTPException(status_code=503, detail=DB_MISSING)
        result = cached_bans(mtime(), team_id, build_query(as_of, since, league, patch))
        if result is None:
            raise HTTPException(status_code=404, detail=f"unknown team {team_id}")
        return [BanTendencyOut(**item) for item in result]

    return app


def _team_exists(con: duckdb.DuckDBPyConnection, team_id: str) -> bool:
    return con.execute("SELECT 1 FROM teams WHERE team_id = $team_id", {"team_id": team_id}).fetchone() is not None
