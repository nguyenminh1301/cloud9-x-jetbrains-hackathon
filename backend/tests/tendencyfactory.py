"""Hand-written draft and roster rows for the tiny fixture database; every value is invented.

Alpha is always blue and Bravo always red. Alpha wins g1 and g3, Bravo wins g2 and g4. Alpha drafts first in
g1, g2 and g3; Bravo drafts first in g4. Alpha's picks, in draft order (Bravo's picks are interleaved):

- g1: c1 first, c5 last.
- g2: c1 first, c6 last.
- g3: c2 first, c5 last.
- g4: c3 first (Bravo's c11 is picked before it), c5 last.

Alpha's roster over the four games:

- c7: mid in g1 and g2, top in g3 (a flex champion).
- c8: jungle in g1, g2 and g3 (always the same role).
- c9: bot in g1 and g3, both won (a pocket pick).
- c10: support in all four games, two of them won (not a pocket pick).
- c12: support in g1, g2 and g3, one of them lost (not a pocket pick).
"""

from pathlib import Path

import duckdb

# game id -> picks in draft order as (team, champion); each team picks five champions
PICKS: dict[str, list[tuple[str, str]]] = {
    "g1": [
        ("alpha", "c1"), ("bravo", "c11"), ("bravo", "c12"), ("alpha", "c2"), ("alpha", "c3"),
        ("bravo", "c13"), ("bravo", "c14"), ("alpha", "c4"), ("alpha", "c5"), ("bravo", "c15"),
    ],
    "g2": [
        ("alpha", "c1"), ("bravo", "c11"), ("bravo", "c12"), ("alpha", "c2"), ("alpha", "c3"),
        ("bravo", "c13"), ("bravo", "c14"), ("alpha", "c4"), ("alpha", "c6"), ("bravo", "c15"),
    ],
    "g3": [
        ("alpha", "c2"), ("bravo", "c11"), ("bravo", "c12"), ("alpha", "c1"), ("alpha", "c3"),
        ("bravo", "c13"), ("bravo", "c14"), ("alpha", "c4"), ("alpha", "c5"), ("bravo", "c15"),
    ],
    "g4": [
        ("bravo", "c11"), ("alpha", "c3"), ("alpha", "c1"), ("bravo", "c12"), ("bravo", "c13"),
        ("alpha", "c2"), ("alpha", "c4"), ("bravo", "c14"), ("bravo", "c15"), ("alpha", "c5"),
    ],
}

# game id, team, role, champion; one player per role, named "<team>-<role>" as in the tiny fixture
ROSTER: list[tuple[str, str, str, str]] = [
    ("g1", "alpha", "mid", "c7"), ("g2", "alpha", "mid", "c7"), ("g3", "alpha", "top", "c7"),
    ("g1", "alpha", "jungle", "c8"), ("g2", "alpha", "jungle", "c8"), ("g3", "alpha", "jungle", "c8"),
    ("g1", "alpha", "bot", "c9"), ("g3", "alpha", "bot", "c9"),
    ("g1", "alpha", "support", "c10"), ("g2", "alpha", "support", "c10"),
    ("g3", "alpha", "support", "c10"), ("g4", "alpha", "support", "c10"),
    ("g1", "alpha", "support", "c12"), ("g2", "alpha", "support", "c12"), ("g3", "alpha", "support", "c12"),
    ("g1", "bravo", "top", "c11"), ("g2", "bravo", "top", "c11"),
]


def write_drafts(
    db_path: Path,
    picks: dict[str, list[tuple[str, str]]] = PICKS,
    roster: list[tuple[str, str, str, str]] = ROSTER,
) -> None:
    """Replace every draft action and roster row of the tiny database with the given rows."""
    con = duckdb.connect(str(db_path))
    try:
        con.execute("DELETE FROM draft_actions")
        con.execute("DELETE FROM roster")
        for game_id, game_picks in picks.items():
            # a leading ban per team shows that bans never count as picks
            actions = [("ban", "alpha", "c40"), ("ban", "bravo", "c41"), *(("pick", t, c) for t, c in game_picks)]
            con.executemany(
                "INSERT INTO draft_actions VALUES (?, ?, ?, ?, ?)",
                [(game_id, seq, action, team, champion) for seq, (action, team, champion) in enumerate(actions, 1)],
            )
        if roster:
            con.executemany(
                "INSERT INTO roster (game_id, team_id, player_id, champion_id, slot, role, role_source) "
                "VALUES (?, ?, ?, ?, 0, ?, 'test')",
                [(game, team, f"{team}-{role}", champion, role) for game, team, role, champion in roster],
            )
    finally:
        con.close()


def add_game(
    db_path: Path,
    game_id: str,
    started_at: str,
    first_team: str | None,
    picks: list[tuple[str, str | None]],
    bans: list[tuple[str, str]] = (),
) -> None:
    """Add a valid Alpha-blue game of series 1001 won by Alpha, with the given bans and then picks in draft order.

    ``first_team`` of None leaves the game's stored first drafter unknown; a pick champion of None is a pick
    whose champion was not identified.
    """
    con = duckdb.connect(str(db_path))
    try:
        con.execute(
            "INSERT INTO games VALUES (?, '1001', 9, 1, '15.4', ?, 'alpha', 'bravo', 'alpha', true, ?)",
            [game_id, started_at, first_team],
        )
        actions = [("ban", team, champion) for team, champion in bans]
        actions += [("pick", team, champion) for team, champion in picks]
        con.executemany(
            "INSERT INTO draft_actions VALUES (?, ?, ?, ?, ?)",
            [(game_id, seq, action, team, champion) for seq, (action, team, champion) in enumerate(actions, 1)],
        )
    finally:
        con.close()


def rename_champions(db_path: Path, names: dict[str, str]) -> None:
    """Give champions invented names, so tests can order names differently from ids."""
    con = duckdb.connect(str(db_path))
    try:
        con.executemany("UPDATE champions SET name = ? WHERE champion_id = ?", [(n, c) for c, n in names.items()])
    finally:
        con.close()
