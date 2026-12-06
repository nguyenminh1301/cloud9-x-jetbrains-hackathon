import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from 'react'
import { writePersistedSeries, type PersistedSeries } from '../prefs/persistedSeries'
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
  /**
   * The moment the live series' data ends: the time the teams or the format were last set, kept in memory. Plan and brief
   * requests carry it as `as_of`, so the same series keeps the same window while the clock moves on.
   */
  cutoff: string
  /** True when the teams came from a saved series, so no default team is chosen for the visitor. */
  restored: boolean
  /** Our team in the live series, which stays unavailable as an opponent while a replay is shown. */
  liveOurs: string | null
  /** Games with a recorded result in the live series; a loaded replay does not change it. */
  liveGamesRecorded: number
  /** Which historical series and step the loaded replay shows, so the board can resume it after another page. Memory only. */
  replayView: ReplayView | null
  setReplayView: (view: ReplayView | null) => void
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

/** The series a loaded replay was opened from and the step it has reached. */
export interface ReplayView {
  seriesId: string
  step: number
}

interface Setup {
  ours: string | null
  opponent: string | null
  bestOf: number
  asOf: string | null
  cutoff: string
}

/** `at` is the moment of the change; it becomes the series' data cutoff when the change alters the setup. */
type SetupEvent =
  | { type: 'ours'; team: string | null; at: string }
  | { type: 'opponent'; team: string | null; at: string }
  | { type: 'bestOf'; bestOf: number; at: string }
  | { type: 'replay'; ours: string; opponent: string; bestOf: number; asOf: string }

function setupReducer(state: Setup, event: SetupEvent): Setup {
  switch (event.type) {
    // A team cannot play itself: picking the opponent as our team clears the opponent.
    case 'ours':
      return { ...state, asOf: null, cutoff: event.at, ours: event.team, opponent: state.opponent === event.team ? null : state.opponent }
    case 'opponent':
      return { ...state, asOf: null, cutoff: event.at, opponent: event.team }
    case 'bestOf':
      return { ...state, asOf: null, cutoff: event.at, bestOf: event.bestOf }
    case 'replay':
      // The replay has its own cutoff in `asOf`; the live series keeps its own.
      return { ours: event.ours, opponent: event.opponent, bestOf: event.bestOf, asOf: event.asOf, cutoff: state.cutoff }
  }
}

const SeriesContext = createContext<SeriesSetup | null>(null)

const freshBoard = (setup: Setup): BoardState =>
  setup.ours && setup.opponent
    ? boardReducer({ bestOf: setup.bestOf, games: [] }, { type: 'start', ours: setup.ours, opponent: setup.opponent, bestOf: setup.bestOf })
    : { bestOf: setup.bestOf, games: [] }

/** The live series set aside while a replay is shown. */
interface LiveSnapshot {
  setup: Setup
  board: BoardState
  preset: string
}

interface Series {
  setup: Setup
  board: BoardState
  preset: string
  /** Set while a replay is loaded; leaving the replay restores it. */
  live: LiveSnapshot | null
  /** The historical series and step the loaded replay shows. Kept here so that every way out of a replay clears it. */
  view: ReplayView | null
}

type SeriesEvent =
  | SetupEvent
  | { type: 'record'; event: BoardEvent }
  | { type: 'load'; games: BoardGame[] }
  | { type: 'restart' }
  | { type: 'live' }
  | { type: 'preset'; preset: string }
  | { type: 'view'; view: ReplayView | null }

/** Back to the live series that was showing before the replay, if a replay was loaded; the replay's view goes with it. */
const restoreLive = (state: Series): Series => (state.live ? { ...state.live, live: null, view: null } : state.view ? { ...state, view: null } : state)

function seriesReducer(state: Series, event: SeriesEvent): Series {
  switch (event.type) {
    case 'record':
      return { ...state, board: boardReducer(state.board, event.event) }
    case 'preset':
      return event.preset === state.preset ? state : { ...state, preset: event.preset }
    case 'live':
      return restoreLive(state)
    case 'view': {
      const { view } = event
      if (view?.seriesId === state.view?.seriesId && view?.step === state.view?.step) return state
      return { ...state, view }
    }
    case 'restart':
      return { ...state, board: freshBoard(state.setup) }
    case 'load':
      return { ...state, board: { bestOf: state.setup.bestOf, games: event.games } }
    case 'replay': {
      const live = state.live ?? { setup: state.setup, board: state.board, preset: state.preset }
      const setup = setupReducer(state.setup, event)
      return { ...state, live, setup, board: freshBoard(setup) }
    }
    default: {
      const same = (a: Setup, b: Setup) => a.ours === b.ours && a.opponent === b.opponent && a.bestOf === b.bestOf
      // Setting what is already shown changes nothing, so a replay stays loaded.
      if (same(setupReducer(state.setup, event), state.setup)) return state
      // Choosing teams or a format while a replay is shown goes back to the live series first.
      const base = restoreLive(state)
      // A team cannot play itself: an opponent equal to our live team is refused and the recording is kept.
      if (event.type === 'opponent' && event.team !== null && event.team === base.setup.ours) return state
      const setup = setupReducer(base.setup, event)
      if (same(setup, base.setup)) return base
      // Changing the teams or the format starts a new recording.
      return { ...base, setup, board: freshBoard(setup) }
    }
  }
}

/** A series that starts now: its data cutoff is the moment it is created. */
const initialSeries = (): Series => ({
  setup: { ours: null, opponent: null, bestOf: 5, asOf: null, cutoff: new Date().toISOString() },
  board: { bestOf: 5, games: [] },
  preset: 'hard',
  live: null,
  view: null,
})

function startingSeries(saved?: PersistedSeries): Series {
  if (!saved) return initialSeries()
  const setup: Setup = { ours: saved.ours, opponent: saved.opponent, bestOf: saved.bestOf, asOf: null, cutoff: new Date().toISOString() }
  const board = saved.ours && saved.opponent && saved.games.length > 0 ? { bestOf: saved.bestOf, games: saved.games } : freshBoard(setup)
  return { setup, board, preset: saved.preset, live: null, view: null }
}

/** Holds the series; `initial` restores a saved live series, and a live series is saved on every change. */
export function SeriesProvider({ children, initial: saved }: { children: ReactNode; initial?: PersistedSeries }) {
  const [{ setup, board, preset, live, view: replayView }, dispatch] = useReducer(seriesReducer, saved, startingSeries)
  // A stored series, even one whose teams were cleared, belongs to the visitor, so Scout fills no default team into it.
  const [restored] = useState(() => saved !== undefined)
  const setPreset = useCallback((next: string) => dispatch({ type: 'preset', preset: next }), [])
  // Only the live series is saved: while a replay is shown the live one stays as it was.
  useEffect(() => {
    if (setup.asOf !== null) return
    writePersistedSeries({ ours: setup.ours, opponent: setup.opponent, bestOf: setup.bestOf, preset, games: board.games })
  }, [setup, preset, board.games])
  const setOurs = useCallback((team: string | null) => dispatch({ type: 'ours', team, at: new Date().toISOString() }), [])
  const setOpponent = useCallback((team: string | null) => dispatch({ type: 'opponent', team, at: new Date().toISOString() }), [])
  const setBestOf = useCallback((bestOf: number) => dispatch({ type: 'bestOf', bestOf, at: new Date().toISOString() }), [])
  const record = useCallback((event: BoardEvent) => dispatch({ type: 'record', event }), [])
  const restart = useCallback(() => dispatch({ type: 'restart' }), [])
  const setReplayView = useCallback((view: ReplayView | null) => dispatch({ type: 'view', view }), [])
  const leaveReplay = useCallback(() => dispatch({ type: 'live' }), [])
  const loadReplay = useCallback<SeriesSetup['loadReplay']>(({ ours, opponent, bestOf, asOf, games }) => {
    dispatch({ type: 'replay', ours, opponent, bestOf, asOf })
    dispatch({ type: 'load', games })
  }, [])
  const liveGamesRecorded = (live?.board ?? board).games.filter((game) => game.winner !== null).length
  const value = useMemo(
    () => ({ ...setup, preset, board, restored, liveOurs: (live?.setup ?? setup).ours, liveGamesRecorded, replayView, setReplayView, setOurs, setOpponent, setBestOf, setPreset, record, restart, leaveReplay, loadReplay }),
    [setup, preset, board, restored, live, liveGamesRecorded, replayView, setReplayView, setOurs, setPreset, setOpponent, setBestOf, record, restart, leaveReplay, loadReplay],
  )
  return <SeriesContext.Provider value={value}>{children}</SeriesContext.Provider>
}

export function useSeries(): SeriesSetup {
  const value = useContext(SeriesContext)
  if (!value) throw new Error('useSeries must be used inside SeriesProvider')
  return value
}
