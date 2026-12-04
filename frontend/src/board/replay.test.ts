import { describe, expect, it } from 'vitest'
import type { ReplayGameOut } from '../api/types'
import { actionAt, gamesAt, totalSteps } from './replay'

const game = (n: number, blue: string, red: string, winner: string): ReplayGameOut => ({
  game_number: n,
  blue_team_id: blue,
  red_team_id: red,
  first_team_id: red,
  winner_team_id: winner,
  actions: Array.from({ length: 20 }, (_, i) => ({ action: i < 6 ? 'ban' : 'pick', team_id: i % 2 ? blue : red, champion_id: `g${n}c${i}` })),
})
const games = [game(1, 'a', 'b', 'a'), game(2, 'b', 'a', 'a')]

describe('gamesAt', () => {
  it('starts with an empty first game', () => {
    expect(gamesAt(games, 0)).toEqual([{ blue: 'a', red: 'b', first: 'b', actions: [], winner: null }])
  })

  it('keeps a game open until its draft is complete', () => {
    const board = gamesAt(games, 7)
    expect(board).toHaveLength(1)
    expect(board[0].actions).toHaveLength(7)
    expect(board[0].winner).toBeNull()
  })

  it('records the winner of a finished game and opens the next one empty', () => {
    const board = gamesAt(games, 20)
    expect(board.map((g) => [g.actions.length, g.winner])).toEqual([
      [20, 'a'],
      [0, null],
    ])
  })

  it('ends with every game and its winner', () => {
    const board = gamesAt(games, totalSteps(games))
    expect(board.map((g) => g.winner)).toEqual(['a', 'a'])
  })
})

describe('actionAt', () => {
  it('returns the recorded action that follows a step, across games', () => {
    expect(actionAt(games, 0)).toMatchObject({ gameNumber: 1, champion_id: 'g1c0' })
    expect(actionAt(games, 21)).toMatchObject({ gameNumber: 2, champion_id: 'g2c1' })
    expect(actionAt(games, 40)).toBeNull()
  })
})
