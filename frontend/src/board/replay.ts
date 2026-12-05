import type { TFunction } from 'i18next'
import type { ReplayGameOut, SeriesSummaryOut } from '../api/types'
import { DRAFT_LENGTH, type BoardGame } from '../series/board'

export const totalSteps = (games: ReplayGameOut[]) => games.reduce((sum, g) => sum + g.actions.length, 0)

/**
 * The series as it stood after the first `step` recorded actions: finished games carry their winner,
 * and once a game's draft is over the next game opens empty so the planner sees its sides.
 */
export function gamesAt(games: ReplayGameOut[], step: number): BoardGame[] {
  const board: BoardGame[] = []
  let remaining = step
  for (const game of games) {
    const actions = game.actions.slice(0, Math.max(remaining, 0))
    const complete = actions.length >= DRAFT_LENGTH
    board.push({
      blue: game.blue_team_id,
      red: game.red_team_id,
      first: game.first_team_id,
      actions,
      winner: complete ? game.winner_team_id : null,
    })
    remaining -= actions.length
    if (!complete) break
  }
  return board
}

/** The recorded action at position `step`, i.e. the one the planner is about to be compared with. */
export function actionAt(games: ReplayGameOut[], step: number) {
  let remaining = step
  for (const game of games) {
    if (remaining < game.actions.length) return { gameNumber: game.game_number, ...game.actions[remaining] }
    remaining -= game.actions.length
  }
  return null
}

export function seriesLabel(s: SeriesSummaryOut, t: TFunction): string {
  const date = s.started_at.slice(0, 10)
  return `${date} · ${s.team_a_name} ${t('common.vs')} ${s.team_b_name} · ${s.wins_a}–${s.wins_b}${s.league ? ` · ${s.league}` : ''}`
}
