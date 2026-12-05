import { describe, expect, it } from 'vitest'
import type { PlanActionIn } from '../api/types'
import i18n, { initI18n } from '../i18n'
import { boardReducer, DRAFT_LENGTH, isDecided, seriesRequest, unavailableReason, type BoardEvent, type BoardState } from './board'

const start: BoardState = boardReducer({ bestOf: 3, games: [] }, { type: 'start', ours: 'us', opponent: 'them', bestOf: 3 })

const act = (champion: string, action: 'ban' | 'pick' = 'ban', team = 'us'): BoardEvent => ({
  type: 'act',
  action: { action, team_id: team, champion_id: champion },
})

function run(state: BoardState, ...events: BoardEvent[]): BoardState {
  return events.reduce(boardReducer, state)
}

/** Complete the current game's draft with unique champions prefixed by `tag`. */
function fullDraft(state: BoardState, tag: string): BoardState {
  const events = Array.from({ length: DRAFT_LENGTH }, (_, i) => act(`${tag}${i}`, i % 2 ? 'pick' : 'ban'))
  return run(state, ...events)
}

describe('boardReducer', () => {
  it('starts one empty game with our team on blue and red drafting first', () => {
    expect(start.games).toEqual([{ blue: 'us', red: 'them', first: 'them', actions: [], winner: null }])
  })

  it('records actions and undoes them within a game', () => {
    const state = run(start, act('a'), act('b'), { type: 'undo' })
    expect(state.games[0].actions.map((a: PlanActionIn) => a.champion_id)).toEqual(['a'])
  })

  it('accepts a winner only after the full draft, then opens the next game with the loser on blue', () => {
    expect(run(start, act('a'), { type: 'win', team: 'us' })).toEqual(run(start, act('a')))
    const state = run(fullDraft(start, 'g1-'), { type: 'win', team: 'us' })
    expect(state.games).toHaveLength(2)
    expect(state.games[0].winner).toBe('us')
    expect(state.games[1]).toMatchObject({ blue: 'them', red: 'us', first: 'us', winner: null })
  })

  it('undo on an empty game reopens the previous game and clears its winner', () => {
    const state = run(fullDraft(start, 'g1-'), { type: 'win', team: 'us' }, { type: 'undo' })
    expect(state.games).toHaveLength(1)
    expect(state.games[0].winner).toBeNull()
    expect(state.games[0].actions).toHaveLength(DRAFT_LENGTH)
  })

  it('opens no game once the series is decided, and undo then clears the deciding result', () => {
    let state = run(fullDraft(start, 'g1-'), { type: 'win', team: 'us' })
    state = run(fullDraft(state, 'g2-'), { type: 'win', team: 'us' })
    expect(isDecided(state)).toBe(true)
    expect(state.games).toHaveLength(2)
    expect(run(state, { type: 'undo' }).games[1].winner).toBeNull()
  })

  it('swaps sides or the first drafter only before the first action', () => {
    const swapped = run(start, { type: 'swapSides' })
    expect(swapped.games[0]).toMatchObject({ blue: 'them', red: 'us', first: 'us' })
    expect(run(start, { type: 'swapFirst' }).games[0].first).toBe('us')
    const blueFirst = run(start, { type: 'swapFirst' })
    expect(run(blueFirst, { type: 'swapSides' }, { type: 'swapSides' })).toEqual(blueFirst)
    const started = run(start, act('a'))
    expect(run(started, { type: 'swapSides' })).toBe(started)
    expect(run(started, { type: 'swapFirst' })).toBe(started)
  })
})

describe('seriesRequest', () => {
  it('splits finished games and their winners from the open game', () => {
    const state = run(fullDraft(start, 'g1-'), { type: 'win', team: 'them' }, act('x'))
    const request = seriesRequest(state)
    expect(request.winners).toEqual(['them'])
    expect(request.previous).toHaveLength(1)
    expect(request.current).toMatchObject({ blue_team_id: 'us', red_team_id: 'them', first_team_id: 'them' })
    expect(request.current?.actions).toHaveLength(1)
  })
})

describe('unavailableReason', () => {
  it('names bans of this game and picks of earlier games', () => {
    const state = run(fullDraft(start, 'g1-'), { type: 'win', team: 'us' }, act('x'))
    initI18n('en')
    expect(unavailableReason(state, 'x', i18n.t)).toBe('Banned this game')
    expect(unavailableReason(state, 'g1-1', i18n.t)).toBe('Locked: picked in game 1')
    expect(unavailableReason(state, 'free', i18n.t)).toBeNull()
  })
})
