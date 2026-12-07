"""Request and response models of the API."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator


class HealthOut(BaseModel):
    status: str
    database: bool
    brief: bool = False


class ChampionOut(BaseModel):
    champion_id: str
    name: str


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
    # This player's own champions in the role, most comfortable first.
    champions: list[ChampionComfortOut]


class TeamPoolOut(BaseModel):
    team_id: str
    as_of: datetime
    roles: dict[str, list[ChampionComfortOut]]
    players: dict[str, list[RolePlayerOut]]


class RateOut(BaseModel):
    taken: int
    games: int
    rate: float | None


class SideOut(BaseModel):
    games: int
    wins: int
    win_rate: float | None


class ChampionTempoOut(BaseModel):
    champion_id: str
    champion_name: str
    games: int
    first_grubs: RateOut
    first_drake: RateOut
    first_herald: RateOut


class TeamMacroOut(BaseModel):
    team_id: str
    games: int
    first_grubs: RateOut
    first_drake: RateOut
    first_herald: RateOut
    first_tower: RateOut
    first_tower_time_s: float | None
    first_drake_time_s: float | None
    blue: SideOut
    red: SideOut
    champions: list[ChampionTempoOut]


class KillPointOut(BaseModel):
    u: float
    v: float
    kind: Literal["kill", "death"]
    game_time_s: float
    region: str


class RegionCountOut(BaseModel):
    region: str
    count: int


class TeamEarlyGameOut(BaseModel):
    team_id: str
    games: int
    points: list[KillPointOut]
    points_total: int
    first_blood: RateOut
    first_blood_time_s: float | None
    first_gank: list[RegionCountOut]
    first_gank_games: int
    no_early_gank: int
    first_gank_time_s: float | None
    kill_regions: list[RegionCountOut]


class PickCountOut(BaseModel):
    champion_id: str
    champion_name: str
    games: int
    of: int


class RoleCountOut(BaseModel):
    role: str
    games: int


class FlexPickOut(BaseModel):
    champion_id: str
    champion_name: str
    roles: list[RoleCountOut]


class PocketPickOut(BaseModel):
    player_id: str
    player_name: str
    role: str | None
    champion_id: str
    champion_name: str
    games: int
    wins: int


class TeamTendenciesOut(BaseModel):
    team_id: str
    games: int
    first_picks_drafting_first: list[PickCountOut]
    first_picks_drafting_second: list[PickCountOut]
    last_picks: list[PickCountOut]
    flex_picks: list[FlexPickOut]
    pocket_picks: list[PocketPickOut]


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


class SeriesSummaryOut(BaseModel):
    series_id: str
    league: str | None
    event: str | None
    started_at: datetime
    best_of: int
    team_a: str
    team_a_name: str
    team_b: str
    team_b_name: str
    wins_a: int
    wins_b: int


class ReplayGameOut(BaseModel):
    game_number: int
    blue_team_id: str
    red_team_id: str
    first_team_id: str
    winner_team_id: str
    actions: list[ActionIn]


class SeriesDetailOut(BaseModel):
    summary: SeriesSummaryOut
    as_of: datetime
    games: list[ReplayGameOut]


class GameIn(BaseModel):
    blue_team_id: str
    red_team_id: str
    first_team_id: str
    # A draft has 20 steps: five bans and five picks for each team.
    actions: list[ActionIn] = Field(default=[], max_length=20)


class DraftRequestIn(BaseModel):
    as_of: datetime | None = None
    preset: str
    best_of: int = Field(ge=1, le=5)
    team_a: str
    team_b: str
    # At most four earlier games exist in a best of five.
    previous: list[GameIn] = Field(default=[], max_length=4)
    current: GameIn

    @model_validator(mode="after")
    def teams_differ(self) -> "DraftRequestIn":
        if self.team_a == self.team_b:
            raise ValueError("team_a and team_b must be different teams")
        return self


class PlanRequestIn(BaseModel):
    as_of: datetime | None = None
    preset: str
    best_of: Literal[1, 3, 5]
    us: str
    them: str
    previous: list[GameIn] = Field(default=[], max_length=4)
    winners: list[str] = Field(default=[], max_length=4)
    current: GameIn | None = None
    playouts: int = Field(default=96, ge=1, le=256)

    @model_validator(mode="after")
    def teams_differ(self) -> "PlanRequestIn":
        if self.us == self.them:
            raise ValueError("us and them must be different teams")
        return self


class RoleOutlookOut(BaseModel):
    side: Literal["us", "them"]
    role: str
    avail: float


class GameOutlookOut(BaseModel):
    game_number: int
    p_played: float
    rows: list[RoleOutlookOut]


class ReasonItemOut(BaseModel):
    kind: Literal["comfort", "exhausted"]
    side: Literal["us", "them"] | None = None
    role: str | None = None
    game: int | None = None
    change: float | None = None
    used: int | None = None
    of: int | None = None


class RecommendationOut(BaseModel):
    kind: Literal["ban", "take", "save"]
    champion_id: str
    name: str
    from_game: int | None
    gain: float
    reasons: list[str]
    reason_items: list[ReasonItemOut]


class PlanOut(BaseModel):
    games: list[GameOutlookOut]
    recommendations: list[RecommendationOut]
    playouts: int
    seconds: float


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


class BriefRequestIn(PlanRequestIn):
    """A plan request plus the scout filters the brief's pools and bans are read with."""

    since: datetime | None = None
    leagues: list[str] = Field(default=[], max_length=64)
    patches: list[str] = Field(default=[], max_length=64)


class BriefOut(BaseModel):
    text: str
    model: str
    seconds: float
