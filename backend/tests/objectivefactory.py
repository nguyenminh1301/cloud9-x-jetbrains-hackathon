"""Hand-written objective rows for the tiny fixture database; every value is invented.

Alpha is always blue and Bravo always red. Per game (team that took it, game time in seconds):

- g1 (Alpha wins): grubs Alpha 400, Bravo 410, Alpha 420; drakes Bravo 500 and Alpha 700, plus an Alpha
  elder dragon at 300 that must not count as a first drake; Rift Herald Alpha 800; towers Bravo 650, Alpha 700.
- g2 (Bravo wins): no grubs; drakes Alpha 450 and 800; Rift Herald Bravo 900; tower Alpha 600.
- g3 (Alpha wins): grubs Bravo 420, Alpha 430; no drake or herald; tower Alpha 500.
- g4 (Bravo wins): no objective rows at all.
- g5 (invalid game): grub and tower rows for Alpha that must never be counted.
"""

from pathlib import Path

import duckdb

TOWER = "player-destroyed-tower"
NPC = "player-killed-ATierNPC"

# game id, team, kind, target, game time in seconds; deliberately not in time order within a game
OBJECTIVES: list[tuple[str, str, str, str, float]] = [
    ("g1", "alpha", NPC, "voidGrub3", 420.0),
    ("g1", "bravo", NPC, "voidGrub2", 410.0),
    ("g1", "alpha", NPC, "voidGrub1", 400.0),
    ("g1", "alpha", NPC, "elderDragon", 300.0),
    ("g1", "bravo", NPC, "oceanDrake", 500.0),
    ("g1", "alpha", NPC, "cloudDrake", 700.0),
    ("g1", "alpha", NPC, "riftHerald", 800.0),
    ("g1", "alpha", TOWER, "red-turret-top-1", 700.0),
    ("g1", "bravo", TOWER, "blue-turret-mid-1", 650.0),
    ("g2", "alpha", NPC, "mountainDrake", 800.0),
    ("g2", "alpha", NPC, "infernalDrake", 450.0),
    ("g2", "bravo", NPC, "riftHerald", 900.0),
    ("g2", "alpha", TOWER, "red-turret-mid-1", 600.0),
    ("g3", "alpha", NPC, "voidGrub2", 430.0),
    ("g3", "bravo", NPC, "voidGrub1", 420.0),
    ("g3", "alpha", TOWER, "red-turret-bot-1", 500.0),
    ("g5", "alpha", NPC, "voidGrub1", 100.0),
    ("g5", "alpha", TOWER, "red-turret-top-1", 100.0),
]


def add_objectives(db_path: Path) -> None:
    con = duckdb.connect(str(db_path))
    try:
        con.executemany(
            "INSERT INTO objectives (game_id, team_id, player_id, kind, target, game_time_s) "
            "VALUES (?, ?, NULL, ?, ?, ?)",
            OBJECTIVES,
        )
    finally:
        con.close()


def add_champion_games(db_path: Path, champion_id: str, team_id: str, game_ids: list[str]) -> None:
    """Make ``team_id`` pick a new champion in each listed game (one extra roster row per game)."""
    con = duckdb.connect(str(db_path))
    try:
        con.execute(
            "INSERT INTO champions SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM champions WHERE champion_id = ?)",
            [champion_id, f"Champion {champion_id}", champion_id],
        )
        con.executemany(
            "INSERT INTO roster (game_id, team_id, player_id, champion_id, slot, role, role_source) "
            "VALUES (?, ?, ?, ?, 0, 'top', 'test')",
            [(game_id, team_id, f"{team_id}-top", champion_id) for game_id in game_ids],
        )
    finally:
        con.close()
