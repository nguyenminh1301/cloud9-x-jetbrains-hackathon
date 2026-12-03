"""Response models of the profile API."""

from datetime import datetime

from pydantic import BaseModel


class HealthOut(BaseModel):
    status: str
    database: bool


class TeamOut(BaseModel):
    team_id: str
    name: str
    league: str | None
    games: int
    last_played: datetime


class ChampionComfortOut(BaseModel):
    champion_id: str
    champion_name: str
    games: int
    wins: int
    n_eff: float
    win_rate_smoothed: float
    comfort: float
    last_played: datetime


class RolePlayerOut(BaseModel):
    player_id: str
    name: str
    games: int


class TeamPoolOut(BaseModel):
    team_id: str
    as_of: datetime
    roles: dict[str, list[ChampionComfortOut]]
    players: dict[str, list[RolePlayerOut]]


class BanTendencyOut(BaseModel):
    champion_id: str
    champion_name: str
    ban_rate_by_team: float
    ban_rate_against_team: float
    phase1_share_by_team: float
