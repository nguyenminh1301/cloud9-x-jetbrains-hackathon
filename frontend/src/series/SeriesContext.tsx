import { createContext, useCallback, useContext, useMemo, useReducer, useState, type ReactNode } from 'react'
import { boardReducer, type BoardEvent, type BoardGame, type BoardState } from './board'

/**
 * The series being prepared or played: shared by Scout (team pickers), Plan (format and rules)
 * and the series board (recorded games).
 */
export interface SeriesSetup {
  ours: string | null
  opponent: string | null
  bestOf: number
  preset: string
  /** Recorded games; empty until both teams are chosen. */
  board: BoardState
  /** Set while replaying a historical series: profiles are read as of its start (spec §7.3.2). */
  asOf: string | null
  setOurs: (team: string | null) => void
  setOpponent: (team: string | null) => void
  setBestOf: (bestOf: number) => void
  setPreset: (preset: string) => void
  record: (event: BoardEvent) => void
  /** Clear the recorded games and start again from game 1 with the same teams and format. */
  restart: () => void
  /** Leave a replay: back to live recording with the same teams, from game 1. */
  leaveReplay: () => void
  loadReplay: (replay: { ours: string; opponent: string; bestOf: number; asOf: string; games: BoardGame[] }) => void
}

interface Setup {
  ours: string | null
  opponent: string | null
  bestOf: number
  asOf: string | null
}

type SetupEvent =
  | { type: 'ours'; team: string | null }
  | { type: 'opponent'; team: string | null }
  | { type: 'bestOf'; bestOf: number }
  | { type: 'replay'; ours: string; opponent: string; bestOf: number; asOf: string }

function setupReducer(state: Setup, event: SetupEvent): Setup {
  switch (event.type) {
    // A team cannot play itself: picking the opponent as our team clears the opponent.
    case 'ours':
      return { ...state, asOf: null, ours: event.team, opponent: state.opponent === event.team ? null : state.opponent }
    case 'opponent':
      return { ...state, asOf: null, opponent: event.team }
    case 'bestOf':
      return { ...state, asOf: null, bestOf: event.bestOf }
    case 'replay':
      return { ours: event.ours, opponent: event.opponent, bestOf: event.bestOf, asOf: event.asOf }
  }
}

const SeriesContext = createContext<SeriesSetup | null>(null)

const freshBoard = (setup: Setup): BoardState =>
  setup.ours && setup.opponent
    ? boardReducer({ bestOf: setup.bestOf, games: [] }, { type: 'start', ours: setup.ours, opponent: setup.opponent, bestOf: setup.bestOf })
    : { bestOf: setup.bestOf, games: [] }

interface Series {
  setup: Setup
  board: BoardState
}

type SeriesEvent = SetupEvent | { type: 'record'; event: BoardEvent } | { type: 'load'; games: BoardGame[] } | { type: 'restart' } | { type: 'live' }

function seriesReducer(state: Series, event: SeriesEvent): Series {
  switch (event.type) {
    case 'record':
      return { ...state, board: boardReducer(state.board, event.event) }
    case 'live': {
      const setup = { ...state.setup, asOf: null }
      return { setup, board: freshBoard(setup) }
    }
    case 'restart':
      return { ...state, board: freshBoard(state.setup) }
    case 'load':
      return { ...state, board: { bestOf: state.setup.bestOf, games: event.games } }
    default: {
      const setup = setupReducer(state.setup, event)
      const unchanged =
        setup.ours === state.setup.ours && setup.opponent === state.setup.opponent && setup.bestOf === state.setup.bestOf
      // Changing the teams or the format starts a new recording; setting the same values keeps it.
      if (unchanged && setup.asOf === state.setup.asOf) return state
      return { setup, board: unchanged ? state.board : freshBoard(setup) }
    }
  }
}

const initial: Series = { setup: { ours: null, opponent: null, bestOf: 5, asOf: null }, board: { bestOf: 5, games: [] } }

export function SeriesProvider({ children }: { children: ReactNode }) {
  const [{ setup, board }, dispatch] = useReducer(seriesReducer, initial)
  const [preset, setPreset] = useState('hard')
  const setOurs = useCallback((team: string | null) => dispatch({ type: 'ours', team }), [])
  const setOpponent = useCallback((team: string | null) => dispatch({ type: 'opponent', team }), [])
  const setBestOf = useCallback((bestOf: number) => dispatch({ type: 'bestOf', bestOf }), [])
  const record = useCallback((event: BoardEvent) => dispatch({ type: 'record', event }), [])
  const restart = useCallback(() => dispatch({ type: 'restart' }), [])
  const leaveReplay = useCallback(() => dispatch({ type: 'live' }), [])
  const loadReplay = useCallback<SeriesSetup['loadReplay']>(({ ours, opponent, bestOf, asOf, games }) => {
    dispatch({ type: 'replay', ours, opponent, bestOf, asOf })
    dispatch({ type: 'load', games })
  }, [])
  const value = useMemo(
    () => ({ ...setup, preset, board, setOurs, setOpponent, setBestOf, setPreset, record, restart, leaveReplay, loadReplay }),
    [setup, preset, board, setOurs, setOpponent, setBestOf, record, restart, leaveReplay, loadReplay],
  )
  return <SeriesContext.Provider value={value}>{children}</SeriesContext.Provider>
}

export function useSeries(): SeriesSetup {
  const value = useContext(SeriesContext)
  if (!value) throw new Error('useSeries must be used inside SeriesProvider')
  return value
}
