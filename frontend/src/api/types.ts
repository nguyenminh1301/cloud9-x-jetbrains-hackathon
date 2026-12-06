// TypeScript mirrors of the API's response models (backend/src/planner/api/models.py). Datetimes are ISO strings.

export type Role = 'top' | 'jungle' | 'mid' | 'bot' | 'support'
export const ROLES: Role[] = ['top', 'jungle', 'mid', 'bot', 'support']

export interface TeamOut {
  team_id: string
  name: string
  league: string | null
  games: number
  last_played: string
}

export interface ChampionComfortOut {
  champion_id: string
  champion_name: string
  games: number
  wins: number
  n_eff: number
  win_rate_smoothed: number
  comfort: number
  last_played: string
}

export interface RolePlayerOut {
  player_id: string
  name: string
  games: number
  /** This player's own champions in the role, most comfortable first. */
  champions: ChampionComfortOut[]
}

export interface TeamPoolOut {
  team_id: string
  as_of: string
  roles: Record<Role, ChampionComfortOut[]>
  players: Record<Role, RolePlayerOut[]>
}

/** A first-objective rate: the team took it in `taken` of `games` games where someone took it. */
export interface RateOut {
  taken: number
  games: number
  rate: number | null
}

export interface SideOut {
  games: number
  wins: number
  win_rate: number | null
}

export interface ChampionTempoOut {
  champion_id: string
  champion_name: string
  games: number
  first_grubs: RateOut
  first_drake: RateOut
  first_herald: RateOut
}

/** Spec F-9: how a team plays the early map, from plain (undecayed) counts in the filter window. */
export interface TeamMacroOut {
  team_id: string
  games: number
  first_grubs: RateOut
  first_drake: RateOut
  first_herald: RateOut
  first_tower: RateOut
  first_tower_time_s: number | null
  first_drake_time_s: number | null
  blue: SideOut
  red: SideOut
  champions: ChampionTempoOut[]
}

/** A champion with how often a team took it in one draft situation: `games` of the `of` games in that situation. */
export interface PickCountOut {
  champion_id: string
  champion_name: string
  games: number
  of: number
}

export interface RoleCountOut {
  role: string
  games: number
}

/** A champion the team really played in two or more roles. */
export interface FlexPickOut {
  champion_id: string
  champion_name: string
  roles: RoleCountOut[]
}

/** A champion one player won every time in a handful of games; `role` is null when no role was recorded. */
export interface PocketPickOut {
  player_id: string
  player_name: string
  role: string | null
  champion_id: string
  champion_name: string
  games: number
  wins: number
}

/** How a team drafts, from plain (undecayed) counts in the filter window. */
export interface TeamTendenciesOut {
  team_id: string
  games: number
  first_picks_drafting_first: PickCountOut[]
  first_picks_drafting_second: PickCountOut[]
  last_picks: PickCountOut[]
  flex_picks: FlexPickOut[]
  pocket_picks: PocketPickOut[]
}

export interface KillPointOut {
  /** Across the map, 0 at the left edge. Already reflected so the team starts bottom-left. */
  u: number
  /** Up the map, 0 at the bottom edge. Already reflected so the team starts bottom-left. */
  v: number
  kind: 'kill' | 'death'
  game_time_s: number
  region: string
}

export interface RegionCountOut {
  region: string
  count: number
}

/** Where a team fights in the first 15 minutes and how its jungler opens, from plain (undecayed) counts. */
export interface TeamEarlyGameOut {
  team_id: string
  games: number
  points: KillPointOut[]
  /** The kills and deaths before sampling; `points` holds all of them unless the backend sampled it. */
  points_total: number
  first_blood: RateOut
  first_blood_time_s: number | null
  first_gank: RegionCountOut[]
  first_gank_games: number
  no_early_gank: number
  first_gank_time_s: number | null
  kill_regions: RegionCountOut[]
}

export interface BanTendencyOut {
  champion_id: string
  champion_name: string
  ban_rate_by_team: number
  ban_rate_against_team: number
  phase1_share_by_team: number
}

export interface MetaOut {
  leagues: string[]
  patches: string[]
  first_game: string | null
  last_game: string | null
}

export interface MetricsOut {
  steps: number
  top1: number
  top5: number
  log_loss: number
}

export interface WeightsOut {
  team: number
  league: number
  overall: number
  own_bans: number
}

export interface EvaluationOut {
  cutoff: string
  weights: WeightsOut
  train_games: number
  test_games: number
  skipped_games: number
  model: Record<'all' | 'pick' | 'ban', MetricsOut>
  baseline: Record<'all' | 'pick' | 'ban', MetricsOut>
  seconds: number
}

/** Scout filters; asOf and since are ISO dates, empty lists mean "all". */
export interface ScoutFilters {
  asOf: string
  since: string | null
  leagues: string[]
  patches: string[]
}

export interface PlanActionIn {
  action: 'ban' | 'pick'
  team_id: string
  champion_id: string
}

export interface PlanGameIn {
  blue_team_id: string
  red_team_id: string
  first_team_id: string
  actions: PlanActionIn[]
}

export interface PlanRequest {
  as_of?: string
  preset: string
  best_of: number
  us: string
  them: string
  previous: PlanGameIn[]
  winners: string[]
  current: PlanGameIn | null
  playouts?: number
}

/** A plan request plus the Scout window the brief's pools and bans are read with. */
export interface BriefRequest extends PlanRequest {
  since: string | null
  leagues: string[]
  patches: string[]
}

export interface RoleOutlookOut {
  side: 'us' | 'them'
  role: Role
  avail: number
}

export interface GameOutlookOut {
  game_number: number
  p_played: number
  rows: RoleOutlookOut[]
}

export interface ReasonItem {
  kind: 'comfort' | 'exhausted'
  side?: 'us' | 'them' | null
  role?: string | null
  game?: number | null
  change?: number | null
  used?: number | null
  of?: number | null
}

export interface RecommendationOut {
  kind: 'ban' | 'take' | 'save'
  champion_id: string
  name: string
  from_game: number | null
  gain: number
  reasons: string[]
  reason_items: ReasonItem[]
}

export interface PlanOut {
  games: GameOutlookOut[]
  recommendations: RecommendationOut[]
  playouts: number
  seconds: number
}

export interface ChampionOut {
  champion_id: string
  name: string
}

export interface SeriesSummaryOut {
  series_id: string
  league: string | null
  event: string | null
  started_at: string
  best_of: number
  team_a: string
  team_a_name: string
  team_b: string
  team_b_name: string
  wins_a: number
  wins_b: number
}

export interface ReplayGameOut {
  game_number: number
  blue_team_id: string
  red_team_id: string
  first_team_id: string
  winner_team_id: string
  actions: PlanActionIn[]
}

export interface SeriesDetailOut {
  summary: SeriesSummaryOut
  as_of: string
  games: ReplayGameOut[]
}

export interface DraftNextRequest {
  as_of?: string
  preset: string
  best_of: number
  team_a: string
  team_b: string
  previous: PlanGameIn[]
  current: PlanGameIn
}

export interface DraftNextOut {
  step: { seq: number; action: 'ban' | 'pick'; team_id: string } | null
  legal: string[]
  predictions: { champion_id: string; name: string; probability: number }[]
}

export interface HealthOut {
  status: string
  database: boolean
  /** True when the server has an API key for the optional prep brief. */
  brief: boolean
}

export interface BriefOut {
  text: string
  model: string
  seconds: number
}
