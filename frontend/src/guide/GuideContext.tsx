import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { readJson, writeJson } from '../prefs/storage'
import { useSeries } from '../series/SeriesContext'
import { useRoute } from '../shell/router'

/** The four setup steps, in order: our team, the opponent, the plan read, a live game recorded. */
export type GuideSteps = [boolean, boolean, boolean, boolean]

/** What the guide remembers between visits. */
export interface GuideState {
  steps: GuideSteps
  hidden: boolean
  tourSeen: boolean
}

interface Guide {
  state: GuideState
  /** Hide the checklist for good; `restart` brings it back. */
  hide: () => void
  /** Clear the ticks, show the checklist again and offer the tour again. */
  restart: () => void
  /** Ask for the guided tour of a replayed series; the tour page picks it up from `pendingTour`. */
  requestTour: (seriesId: string) => void
  /** The series a requested tour is about. Kept in memory only, so a reload never resumes a tour. */
  pendingTour: string | null
  /** Ask the series board to open a series in replay without a tour; it picks the id up from `pendingReplay`. */
  openReplay: (seriesId: string) => void
  /** The series a requested replay is about; in memory only, like `pendingTour`. */
  pendingReplay: string | null
  /** The board has opened the requested replay. */
  clearReplay: () => void
  /** The tour the board has taken over from `pendingTour`; the tour page shows while it is set. Memory only. */
  activeTour: string | null
  /** The board opened the requested tour: `pendingTour` becomes `activeTour`. */
  beginTour: () => void
  /** Abandon a tour or replay request without marking the tour seen (an explicit switch to Live). */
  cancelTour: () => void
  /** The tour ended or was dismissed: it is not offered again. */
  finishTour: () => void
}

const KEY = 'fsp.guide'
const FRESH: GuideState = { steps: [false, false, false, false], hidden: false, tourSeen: false }

const isGuideState = (v: unknown): v is GuideState => {
  if (typeof v !== 'object' || v === null) return false
  const { steps, hidden, tourSeen } = v as Record<string, unknown>
  return (
    Array.isArray(steps) && steps.length === 4 && steps.every((s) => typeof s === 'boolean') && typeof hidden === 'boolean' && typeof tourSeen === 'boolean'
  )
}

const GuideContext = createContext<Guide | null>(null)

/** Returns the same object when nothing changes, so a repeated fact does not render again. */
function tick(state: GuideState, done: readonly boolean[]): GuideState {
  if (done.every((fact, i) => !fact || state.steps[i])) return state
  const steps = state.steps.map((step, i) => step || done[i]) as GuideSteps
  return { ...state, steps }
}

/**
 * Tracks the coach's setup progress. A step latches once its fact has been true and never reverts, so
 * changing teams afterwards keeps the tick. Only the live series counts: a loaded replay ticks nothing.
 */
export function GuideProvider({ children }: { children: ReactNode }) {
  const { ours, opponent, asOf, liveGamesRecorded } = useSeries()
  const [page] = useRoute()
  const [state, setState] = useState<GuideState>(() => readJson(KEY, FRESH, isGuideState))
  const [pendingTour, setPendingTour] = useState<string | null>(null)
  const [pendingReplay, setPendingReplay] = useState<string | null>(null)
  const [activeTour, setActiveTour] = useState<string | null>(null)

  const live = asOf === null
  const bothChosen = live && ours !== null && opponent !== null
  const planRead = bothChosen && page === 'plan'
  const gameRecorded = liveGamesRecorded > 0
  // The facts are the only dependencies, so a restart is not undone by the ticks that were already true.
  const facts = useMemo(
    () => [live && ours !== null, live && opponent !== null, planRead, gameRecorded],
    [live, ours, opponent, planRead, gameRecorded],
  )
  useEffect(() => {
    setState((current) => tick(current, facts))
  }, [facts])

  useEffect(() => writeJson(KEY, state), [state])

  const hide = useCallback(() => setState((current) => (current.hidden ? current : { ...current, hidden: true })), [])
  // A restart keeps the ticks for facts that are true right now, instead of waiting for one to change.
  const restart = useCallback(() => setState(tick(FRESH, facts)), [facts])
  // A tour and a plain replay are mutually exclusive; asking for one drops the other without marking the tour seen.
  const requestTour = useCallback((seriesId: string) => {
    setPendingReplay(null)
    setActiveTour(null)
    setPendingTour(seriesId)
  }, [])
  const openReplay = useCallback((seriesId: string) => {
    setPendingTour(null)
    setActiveTour(null)
    setPendingReplay(seriesId)
  }, [])
  const clearReplay = useCallback(() => setPendingReplay(null), [])
  const beginTour = useCallback(() => {
    setPendingTour((pending) => {
      if (pending !== null) setActiveTour(pending)
      return null
    })
  }, [])
  const cancelTour = useCallback(() => {
    setPendingTour(null)
    setPendingReplay(null)
    setActiveTour(null)
  }, [])
  const finishTour = useCallback(() => {
    setState((current) => (current.tourSeen ? current : { ...current, tourSeen: true }))
    setPendingTour(null)
    setActiveTour(null)
  }, [])

  const value = useMemo(
    () => ({ state, hide, restart, requestTour, pendingTour, openReplay, pendingReplay, clearReplay, activeTour, beginTour, cancelTour, finishTour }),
    [state, hide, restart, requestTour, pendingTour, openReplay, pendingReplay, clearReplay, activeTour, beginTour, cancelTour, finishTour],
  )
  return <GuideContext.Provider value={value}>{children}</GuideContext.Provider>
}

export function useGuide(): Guide {
  const value = useContext(GuideContext)
  if (!value) throw new Error('useGuide must be used inside GuideProvider')
  return value
}

/** The guide when a provider is above, else null; for pages that only read a hand-off and work without one. */
export function useOptionalGuide(): Guide | null {
  return useContext(GuideContext)
}
