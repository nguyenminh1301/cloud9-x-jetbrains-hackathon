"""Hand-written kill rows for the tiny fixture database; every value is invented.

Alpha is always blue and Bravo always red; x and y are already normalized to 0-1 in the game's own frame, so the
blue base is near (0, 0). Each row is (game id, game time in seconds, killer, victim, x, y, assisters); the players
are the fixture's ``<team>-<role>`` ids. The jungler is ``alpha-jungle`` or ``bravo-jungle``.

- g1: Alpha's jungler kills at 150 s (top, first blood); Alpha's mid laner kills at 400 s with the jungler
  assisting (mid); Bravo kills at 700 s (Alpha's death, bot); Alpha kills in the base at exactly 900 s; one more
  Alpha kill at 900.5 s lies outside the 15-minute window.
- g2: Bravo takes first blood at 200 s; Alpha's jungler assists a mid kill at exactly 480 s.
- g3: Alpha's first blood at 300 s has no position; Alpha's jungler kills at 481 s, just after the gank window.
- g4: no kills at all.
- g5 (invalid game): an Alpha jungler kill that must never be counted.
"""

from pathlib import Path

import duckdb

KILLS: list[tuple[str, float, str, str, float | None, float | None, list[str]]] = [
    ("g1", 150.0, "alpha-jungle", "bravo-top", 0.10, 0.50, ["alpha-top"]),
    ("g1", 400.0, "alpha-mid", "bravo-mid", 0.50, 0.55, ["alpha-jungle"]),
    ("g1", 700.0, "bravo-bot", "alpha-support", 0.90, 0.50, []),
    ("g1", 900.0, "alpha-bot", "bravo-bot", 0.05, 0.10, []),
    ("g1", 900.5, "alpha-top", "bravo-top", 0.50, 0.50, []),
    ("g2", 200.0, "bravo-top", "alpha-top", 0.30, 0.10, []),
    ("g2", 480.0, "alpha-mid", "bravo-mid", 0.50, 0.55, ["alpha-jungle"]),
    ("g3", 300.0, "alpha-mid", "bravo-support", None, None, []),
    ("g3", 481.0, "alpha-jungle", "bravo-mid", 0.50, 0.50, []),
    ("g5", 60.0, "alpha-jungle", "bravo-top", 0.50, 0.50, []),
]


def add_kills(
    db_path: Path,
    rows: list[tuple[str, float, str, str, float | None, float | None, list[str]]] = KILLS,
    *,
    replace: bool = False,
) -> None:
    """Insert kill rows, optionally after clearing the table; the teams come from the players' id prefixes."""
    con = duckdb.connect(str(db_path))
    try:
        if replace:
            con.execute("DELETE FROM kills")
        con.executemany(
            "INSERT INTO kills VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [
                (
                    game_id,
                    time_s,
                    killer,
                    killer.split("-")[0],
                    victim,
                    victim.split("-")[0],
                    x,
                    y,
                    assisters,
                )
                for game_id, time_s, killer, victim, x, y, assisters in rows
            ],
        )
    finally:
        con.close()
