"""Request and response models of the API."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class HealthOut(BaseModel):
    status: str
    database: bool


class TeamOut(BaseModel):
    team_id: str
    name: str
    league: str | None
    games: int
    last_played: datetime


class MetaOut(BaseModel):
    leagues: list[str]
    patches: list[str]
    first_game: datetime | None
    last_game: datetime | None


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


class PresetOut(BaseModel):
    name: str
    fearless: Literal["off", "soft", "hard"]
    final_game_reset: bool


class ActionIn(BaseModel):
    action: Literal["ban", "pick"]
    team_id: str
    champion_id: str


class GameIn(BaseModel):
    blue_team_id: str
    red_team_id: str
    first_team_id: str
    actions: list[ActionIn] = []


class DraftRequestIn(BaseModel):
    as_of: datetime | None = None
    preset: str
    best_of: int = Field(ge=1)
    team_a: str
    team_b: str
    previous: list[GameIn] = []
    current: GameIn


class StepOut(BaseModel):
    seq: int
    action: Literal["ban", "pick"]
    team_id: str


class PredictionOut(BaseModel):
    champion_id: str
    name: str
    probability: float


class DraftNextOut(BaseModel):
    step: StepOut | None
    legal: list[str]
    predictions: list[PredictionOut]


class MetricsOut(BaseModel):
    steps: int
    top1: float
    top5: float
    log_loss: float


class WeightsOut(BaseModel):
    team: float
    league: float
    overall: float
    own_bans: float


class EvaluationOut(BaseModel):
    cutoff: str
    weights: WeightsOut
    train_games: int
    test_games: int
    skipped_games: int
    model: dict[str, MetricsOut]
    baseline: dict[str, MetricsOut]
    seconds: float
