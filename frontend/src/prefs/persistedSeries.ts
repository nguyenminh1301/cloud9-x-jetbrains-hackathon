import type { BoardGame } from '../series/board'
import { readJson, writeJson } from './storage'

/** The live series kept between visits: teams, format, rules and the recorded games. */
export interface PersistedSeries {
  ours: string | null
  opponent: string | null
  bestOf: number
  preset: string
  games: BoardGame[]
}

const KEY = 'fsp.series'
const isTeam = (v: unknown) => v === null || (typeof v === 'string' && v !== '')
const FORMATS = [1, 3, 5]
const PRESETS = ['hard', 'hard-final-reset', 'soft', 'off']
const DRAFT_LENGTH = 20

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isId = (v: unknown): v is string => typeof v === 'string' && v !== ''

function isGame(v: unknown, ours: string, opponent: string): v is BoardGame {
  if (!isRecord(v)) return false
  const sides = [ours, opponent]
  const { blue, red, first, winner, actions } = v
  if (!isId(blue) || !isId(red) || blue === red || !sides.includes(blue) || !sides.includes(red)) return false
  if (first !== blue && first !== red) return false
  if (winner !== null && winner !== blue && winner !== red) return false
  if (!Array.isArray(actions) || actions.length > DRAFT_LENGTH) return false
  return actions.every(
    (a) => isRecord(a) && (a.action === 'pick' || a.action === 'ban') && (a.team_id === blue || a.team_id === red) && isId(a.champion_id),
  )
}

/** A shape the series board can use as is: supported format and rules, and every game and action well formed. */
export function isPersistedSeries(v: unknown): v is PersistedSeries {
  if (!isRecord(v)) return false
  const { ours, opponent, bestOf, preset, games } = v
  if (!isTeam(ours) || !isTeam(opponent) || ours === opponent && ours !== null) return false
  if (typeof bestOf !== 'number' || !FORMATS.includes(bestOf) || typeof preset !== 'string' || !PRESETS.includes(preset)) return false
  if (!Array.isArray(games) || games.length > bestOf) return false
  if (games.length > 0 && (ours === null || opponent === null)) return false
  if (!games.every((g) => isGame(g, ours as string, opponent as string))) return false
  // A game with a winner is complete and only the last game can be open. Draft turn order is not checked here:
  // the API validates legality and the board shows its error.
  return (games as BoardGame[]).every((g, i) => (g.winner !== null ? g.actions.length === DRAFT_LENGTH : i === games.length - 1))
}

export const readPersistedSeries = (): PersistedSeries | undefined => readJson<PersistedSeries | undefined>(KEY, undefined, (v): v is PersistedSeries => isPersistedSeries(v))

export const writePersistedSeries = (series: PersistedSeries): void => writeJson(KEY, series)
