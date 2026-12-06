"""Build the planner database from a GRID data clone in one pass.

The database is written to ``<db>.building`` and renamed onto the real path only after every step
succeeded, so a failed or interrupted build never leaves a half-written database behind.
"""

from __future__ import annotations

import multiprocessing
import os
import time
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, field
from importlib.resources import files
from pathlib import Path

import duckdb

from planner.ingest.feeds import PlayerGameSignals, SessionResult, read_feed
from planner.ingest.meta import load_meta
from planner.ingest.roles import RosterSlot, assign_roles, detect_game_roles


@dataclass(frozen=True)
class BuildReport:
    series: int
    games: int
    valid_games: int
    draft_actions: int
    objectives: int
    kills: int
    games_checked_for_kill_count: int
    games_with_kill_count_mismatch: int
    valid_games_with_20_actions: int
    in_series_repeats: int
    first_drafter_red: int
    team_games_detected: int
    team_games_total: int
    role_source_counts: dict[str, int] = field(default_factory=dict)
    seconds: float = 0.0


def _sql(package: str, name: str) -> str:
    return files(package).joinpath(name).read_text(encoding="utf-8")


def _remove(*paths: Path) -> None:
    for path in paths:
        path.unlink(missing_ok=True)


def _feed_files(data_dir: Path) -> list[Path]:
    return sorted((data_dir / "lol").glob("events_*_grid.jsonl.zst"))


def _read_all(paths: list[Path], workers: int | None) -> list[list[SessionResult]]:
    if workers == 1:
        return [read_feed(path) for path in paths]
    # Spawned workers on every platform: forking a process that already runs DuckDB threads can deadlock.
    with ProcessPoolExecutor(max_workers=workers, mp_context=multiprocessing.get_context("spawn")) as pool:
        return list(pool.map(read_feed, paths, chunksize=4))


def build_database(data_dir: Path, db_path: Path, *, workers: int | None = None) -> BuildReport:
    started = time.perf_counter()
    db_path = Path(db_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    building = db_path.with_name(db_path.name + ".building")
    building_wal = building.with_name(building.name + ".wal")
    _remove(building, building_wal)
    try:
        con = duckdb.connect(str(building))
        try:
            con.execute(_sql("planner.ingest", "schema.sql"))
            load_meta(con, Path(data_dir))
            sessions = _read_all(_feed_files(Path(data_dir)), workers)
            detected, total = _store_feeds(con, sessions)
            _write_notes(con)
            report = _report(con, detected, total, time.perf_counter() - started)
            con.execute("CHECKPOINT")
        finally:
            con.close()
        os.replace(building, db_path)
        _remove(building_wal)
    except BaseException:
        _remove(building, building_wal)
        raise
    return report


def _store_feeds(con: duckdb.DuckDBPyConnection, feeds: list[list[SessionResult]]) -> tuple[int, int]:
    """Insert per-session feed data that matches ``games.session``; return (detected, total) team-games."""
    game_session = dict(con.execute("SELECT game_id, session FROM games").fetchall())
    game_series = dict(con.execute("SELECT game_id, series_id FROM games").fetchall())
    # Kills and box scores describe played games only; objectives keep the wider rule above.
    valid_games = {game_id for (game_id,) in con.execute("SELECT game_id FROM games WHERE valid").fetchall()}
    formats: dict[str, str] = {}
    drafts, objectives, kills = [], [], []
    box_kills: dict[str, int] = {}
    signals: dict[tuple[str, str], PlayerGameSignals] = {}
    map_size: dict[str, float] = {}
    for sessions in feeds:
        for session in sessions:
            for game_id in session.game_ids:
                if game_session.get(game_id) == session.session:
                    map_size[game_id] = session.map_size
                    if session.format:
                        formats.setdefault(game_series[game_id], session.format)
            keep = {g for g in session.game_ids if game_session.get(g) == session.session}
            drafts += [
                (a.game_id, a.seq, a.action, a.team_id, a.champion_id)
                for a in session.draft_actions
                if a.game_id in keep
            ]
            objectives += [
                (o.game_id, o.team_id, o.player_id, o.kind, o.target, o.game_time_s)
                for o in session.objectives
                if o.game_id in keep
            ]
            kills += [
                (k.game_id, k.game_time_s, k.killer_player_id, k.killer_team_id, k.victim_player_id,
                 k.victim_team_id, k.x, k.y, list(k.assister_ids))
                for k in session.kills
                if k.game_id in keep and k.game_id in valid_games
            ]
            box_kills.update({g: total for g, total in session.box_score_kills if g in keep and g in valid_games})
            signals.update({(s.game_id, s.player_id): s for s in session.signals if s.game_id in keep})
    if drafts:
        con.executemany("INSERT INTO draft_actions VALUES (?, ?, ?, ?, ?)", drafts)
    if objectives:
        con.executemany("INSERT INTO objectives VALUES (?, ?, ?, ?, ?, ?)", objectives)
    if kills:
        con.executemany("INSERT INTO kills VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", kills)
    con.execute("CREATE TEMP TABLE box_score_kills (game_id VARCHAR, kills INTEGER)")
    if box_kills:
        con.executemany("INSERT INTO box_score_kills VALUES (?, ?)", list(box_kills.items()))
    if formats:
        con.executemany("UPDATE series SET format = ? WHERE series_id = ?", [(f, s) for s, f in formats.items()])
    # Since 2026 the side and the right to draft first are chosen separately (decision 0002).
    con.execute(
        "UPDATE games SET first_team_id = d.team_id FROM draft_actions AS d "
        "WHERE d.game_id = games.game_id AND d.seq = 1"
    )
    return _store_roles(con, signals, map_size)


def _store_roles(
    con: duckdb.DuckDBPyConnection,
    signals: dict[tuple[str, str], PlayerGameSignals],
    map_size: dict[str, float],
) -> tuple[int, int]:
    rosters = [
        RosterSlot(game_id, team_id, player_id, slot)
        for game_id, team_id, player_id, slot in con.execute(
            "SELECT game_id, team_id, player_id, slot FROM roster"
        ).fetchall()
    ]
    team_games: dict[tuple[str, str], list[RosterSlot]] = defaultdict(list)
    for row in rosters:
        team_games[(row.game_id, row.team_id)].append(row)
    detections: dict[tuple[str, str], str] = {}
    detected = total = 0
    for (game_id, _team_id), rows in team_games.items():
        if len(rows) != 5:
            continue
        total += 1
        team_signals = [signals[(game_id, r.player_id)] for r in rows if (game_id, r.player_id) in signals]
        roles = detect_game_roles(team_signals, map_size.get(game_id, 15000.0))
        if roles is not None:
            detected += 1
            detections.update({(game_id, player_id): role for player_id, role in roles.items()})
    assigned = assign_roles(rosters, detections)
    con.execute("CREATE TEMP TABLE assigned_roles (game_id VARCHAR, player_id VARCHAR, role VARCHAR, source VARCHAR)")
    if assigned:
        con.executemany(
            "INSERT INTO assigned_roles VALUES (?, ?, ?, ?)",
            [(g, p, role, source) for (g, p), (role, source) in assigned.items()],
        )
    con.execute(
        """
        UPDATE roster SET role = a.role, role_source = a.source
        FROM assigned_roles AS a
        WHERE roster.game_id = a.game_id AND roster.player_id = a.player_id
        """
    )
    return detected, total


def _write_notes(con: duckdb.DuckDBPyConnection) -> None:
    repeats = con.execute(_sql("planner.sql", "in_series_repeats.sql")).fetchall()
    if repeats:
        con.executemany(
            "INSERT INTO ingest_notes VALUES ('in_series_repeat', ?, ?, ?)",
            [
                (series_id, game_id, f"champion {champion} picked in games {games}")
                for series_id, champion, game_id, games in repeats
            ],
        )
    con.execute(
        """
        INSERT INTO ingest_notes
        SELECT 'draft_incomplete', g.series_id, g.game_id, count(d.seq) || ' draft actions'
        FROM games AS g LEFT JOIN draft_actions AS d USING (game_id)
        WHERE g.valid
        GROUP BY g.series_id, g.game_id
        HAVING count(d.seq) <> 20
        """
    )


def _report(con: duckdb.DuckDBPyConnection, detected: int, total: int, seconds: float) -> BuildReport:
    def scalar(sql: str) -> int:
        return int(con.execute(sql).fetchone()[0])

    sources = Counter(
        dict(con.execute("SELECT coalesce(role_source, 'none'), count(*) FROM roster GROUP BY 1").fetchall())
    )
    return BuildReport(
        series=scalar("SELECT count(*) FROM series"),
        games=scalar("SELECT count(*) FROM games"),
        valid_games=scalar("SELECT count(*) FROM games WHERE valid"),
        draft_actions=scalar("SELECT count(*) FROM draft_actions"),
        objectives=scalar("SELECT count(*) FROM objectives"),
        kills=scalar("SELECT count(*) FROM kills"),
        games_checked_for_kill_count=scalar("SELECT count(*) FROM box_score_kills"),
        games_with_kill_count_mismatch=scalar(
            "SELECT count(*) FROM box_score_kills AS b "
            "WHERE b.kills <> (SELECT count(*) FROM kills AS k WHERE k.game_id = b.game_id)"
        ),
        valid_games_with_20_actions=scalar(
            "SELECT count(*) FROM (SELECT game_id FROM games JOIN draft_actions USING (game_id) "
            "WHERE valid GROUP BY game_id HAVING count(*) = 20)"
        ),
        in_series_repeats=scalar("SELECT count(*) FROM ingest_notes WHERE kind = 'in_series_repeat'"),
        first_drafter_red=scalar("SELECT count(*) FROM games WHERE valid AND first_team_id = red_team_id"),
        team_games_detected=detected,
        team_games_total=total,
        role_source_counts=dict(sources),
        seconds=round(seconds, 1),
    )
