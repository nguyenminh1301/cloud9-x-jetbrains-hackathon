import type {
  BanTendencyOut,
  BriefOut,
  BriefRequest,
  ChampionOut,
  DraftNextOut,
  DraftNextRequest,
  EvaluationOut,
  HealthOut,
  MetaOut,
  PlanOut,
  PlanRequest,
  ScoutFilters,
  SeriesDetailOut,
  SeriesSummaryOut,
  TeamEarlyGameOut,
  TeamMacroOut,
  TeamOut,
  TeamPoolOut,
  TeamTendenciesOut,
} from './types'

/** An API failure with a hint that tells a coach or judge what to run next. */
export class ApiError extends Error {
  readonly status: number
  readonly hint: string

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.hint =
      status === 0
        ? 'The API is not reachable. Start it with `uv run planner serve` in backend/.'
        : status === 503
          ? 'The database is missing. Run `uv run planner setup` in backend/.'
          : `The API answered ${status}: ${message}`
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, init)
  } catch (error) {
    throw new ApiError(0, error instanceof Error ? error.message : String(error))
  }
  if (!response.ok) {
    let detail = response.statusText
    try {
      const body = (await response.json()) as { detail?: unknown }
      if (typeof body.detail === 'string') detail = body.detail
    } catch {
      // The body is not JSON; keep the status text.
    }
    throw new ApiError(response.status, detail)
  }
  return (await response.json()) as T
}

export function filterQuery(f: ScoutFilters): string {
  const query = new URLSearchParams({ as_of: f.asOf })
  if (f.since) query.set('since', f.since)
  f.leagues.forEach((league) => query.append('league', league))
  f.patches.forEach((patch) => query.append('patch', patch))
  return query.toString()
}

export const getTeams = () => request<TeamOut[]>('/api/teams')
export const getMeta = () => request<MetaOut>('/api/meta')
export const getPool = (teamId: string, f: ScoutFilters) =>
  request<TeamPoolOut>(`/api/teams/${encodeURIComponent(teamId)}/pool?${filterQuery(f)}`)
export const getBans = (teamId: string, f: ScoutFilters) =>
  request<BanTendencyOut[]>(`/api/teams/${encodeURIComponent(teamId)}/bans?${filterQuery(f)}`)
export const getMacro = (teamId: string, f: ScoutFilters) =>
  request<TeamMacroOut>(`/api/teams/${encodeURIComponent(teamId)}/macro?${filterQuery(f)}`)

export const getTendencies = (teamId: string, f: ScoutFilters) =>
  request<TeamTendenciesOut>(`/api/teams/${encodeURIComponent(teamId)}/tendencies?${filterQuery(f)}`)

export const getEarlyGame = (teamId: string, f: ScoutFilters) =>
  request<TeamEarlyGameOut>(`/api/teams/${encodeURIComponent(teamId)}/early-game?${filterQuery(f)}`)

export async function getEvaluation(): Promise<EvaluationOut | null> {
  try {
    return await request<EvaluationOut>('/api/model/evaluation')
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  }
}

const post = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const getPlan = (body: PlanRequest) => request<PlanOut>('/api/plan', post(body))
export const getBrief = (body: BriefRequest) => request<BriefOut>('/api/brief', post(body))
export const getHealth = () => request<HealthOut>('/api/health')
export const getDraftNext = (body: DraftNextRequest) => request<DraftNextOut>('/api/draft/next', post(body))
export const getChampions = () => request<ChampionOut[]>('/api/champions')

export function getSeriesList(teamId: string | null, limit = 100) {
  const query = new URLSearchParams({ limit: String(limit) })
  if (teamId) query.set('team', teamId)
  return request<SeriesSummaryOut[]>(`/api/series?${query}`)
}

export const getSeriesDetail = (seriesId: string) =>
  request<SeriesDetailOut>(`/api/series/${encodeURIComponent(seriesId)}`)
