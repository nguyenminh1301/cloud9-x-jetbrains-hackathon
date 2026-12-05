import type { TFunction } from 'i18next'
import type { PlanActionIn, PlanGameIn } from '../api/types'

/** One game as recorded on the series board. `winner` is set once the game is over. */
export interface BoardGame {
  blue: string
  red: string
  first: string
  actions: PlanActionIn[]
  winner: string | null
}

/** The recorded series; the last game is the one being drafted or the one that ended it. */
export interface BoardState {
  bestOf: number
  games: BoardGame[]
}

export type BoardEvent =
  | { type: 'start'; ours: string; opponent: string; bestOf: number }
  | { type: 'act'; action: PlanActionIn }
  | { type: 'undo' }
  | { type: 'win'; team: string }
  | { type: 'swapSides' }
  | { type: 'swapFirst' }
  | { type: 'load'; bestOf: number; games: BoardGame[] }

/** Bans and picks of the standard draft order (spec F-4). */
export const DRAFT_LENGTH = 20

export const winsNeeded = (bestOf: number) => Math.floor(bestOf / 2) + 1

/** Wins per team id over finished games. */
export function score(state: BoardState): Map<string, number> {
  const wins = new Map<string, number>()
  for (const game of state.games) if (game.winner) wins.set(game.winner, (wins.get(game.winner) ?? 0) + 1)
  return wins
}

export function isDecided(state: BoardState): boolean {
  const needed = winsNeeded(state.bestOf)
  return [...score(state).values()].some((w) => w >= needed)
}

export const currentGame = (state: BoardState): BoardGame | null => state.games.at(-1) ?? null

// Red drafts first by default: in the 2026 data the red side always had draft priority (decision 0002).
const newGame = (blue: string, red: string): BoardGame => ({ blue, red, first: red, actions: [], winner: null })

function replaceCurrent(state: BoardState, game: BoardGame): BoardState {
  return { ...state, games: [...state.games.slice(0, -1), game] }
}

export function boardReducer(state: BoardState, event: BoardEvent): BoardState {
  const game = currentGame(state)
  switch (event.type) {
    case 'start':
      return { bestOf: event.bestOf, games: [newGame(event.ours, event.opponent)] }
    case 'load':
      return { bestOf: event.bestOf, games: event.games }
    case 'act':
      if (!game || game.winner || game.actions.length >= DRAFT_LENGTH) return state
      return replaceCurrent(state, { ...game, actions: [...game.actions, event.action] })
    case 'undo':
      if (!game) return state
      if (game.winner) return replaceCurrent(state, { ...game, winner: null })
      if (game.actions.length > 0) return replaceCurrent(state, { ...game, actions: game.actions.slice(0, -1) })
      if (state.games.length > 1) {
        const previous = state.games.at(-2) as BoardGame
        return { ...state, games: [...state.games.slice(0, -2), { ...previous, winner: null }] }
      }
      return state
    case 'win': {
      if (!game || game.winner || game.actions.length < DRAFT_LENGTH) return state
      if (event.team !== game.blue && event.team !== game.red) return state
      const finished = replaceCurrent(state, { ...game, winner: event.team })
      if (isDecided(finished) || finished.games.length >= state.bestOf) return finished
      const loser = event.team === game.blue ? game.red : game.blue
      return { ...finished, games: [...finished.games, newGame(loser, event.team)] }
    }
    case 'swapSides':
      if (!game || game.actions.length > 0 || game.winner) return state
      // The side that drafts first keeps draft priority, so swapping twice restores the game exactly.
      return replaceCurrent(state, { ...game, blue: game.red, red: game.blue, first: game.first === game.blue ? game.red : game.blue })
    case 'swapFirst':
      if (!game || game.actions.length > 0 || game.winner) return state
      return replaceCurrent(state, { ...game, first: game.first === game.blue ? game.red : game.blue })
  }
}

const toGameIn = (game: BoardGame): PlanGameIn => ({
  blue_team_id: game.blue,
  red_team_id: game.red,
  first_team_id: game.first,
  actions: game.actions,
})

/** The series fields shared by `/api/plan` and `/api/draft/next`: finished games, their winners and the open game. */
export function seriesRequest(state: BoardState): { previous: PlanGameIn[]; winners: string[]; current: PlanGameIn | null } {
  const finished = state.games.filter((g) => g.winner !== null)
  const open = state.games.find((g) => g.winner === null) ?? null
  return {
    previous: finished.map(toGameIn),
    winners: finished.map((g) => g.winner as string),
    current: open ? toGameIn(open) : null,
  }
}

/** True once any ban, pick or result is recorded: changing the format or rules would invalidate it. */
export const hasRecording = (state: BoardState) => state.games.some((g) => g.actions.length > 0 || g.winner !== null)

/** Why a champion cannot be chosen right now, or null when nothing on the board explains it. */
export function unavailableReason(state: BoardState, championId: string, t: TFunction): string | null {
  const game = currentGame(state)
  if (!game) return null
  const now = game.actions.find((a) => a.champion_id === championId)
  if (now) return t(now.action === 'ban' ? 'board.reason.banned' : 'board.reason.picked')
  const earlier = state.games.slice(0, -1).findIndex((g) => g.actions.some((a) => a.action === 'pick' && a.champion_id === championId))
  return earlier >= 0 ? t('board.reason.locked', { game: earlier + 1 }) : null
}
