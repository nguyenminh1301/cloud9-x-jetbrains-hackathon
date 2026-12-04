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
}

export interface TeamPoolOut {
  team_id: string
  as_of: string
  roles: Record<Role, ChampionComfortOut[]>
  players: Record<Role, RolePlayerOut[]>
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

export interface RecommendationOut {
  kind: 'ban' | 'take' | 'save'
  champion_id: string
  name: string
  from_game: number | null
  gain: number
  reasons: string[]
}

export interface PlanOut {
  games: GameOutlookOut[]
  recommendations: RecommendationOut[]
  playouts: number
  seconds: number
}
