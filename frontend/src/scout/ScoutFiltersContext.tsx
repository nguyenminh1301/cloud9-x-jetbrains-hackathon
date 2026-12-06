import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import type { ScoutFilters } from '../api/types'

export const today = () => new Date().toISOString().slice(0, 10)

interface ScoutFilterState {
  leagues: string[]
  patches: string[]
  /** The "since" date as typed; empty for no lower bound. */
  since: string
  /** The "as of" date as typed; empty means today. */
  asOf: string
  setLeagues: (leagues: string[]) => void
  setPatches: (patches: string[]) => void
  setSince: (since: string) => void
  setAsOf: (asOf: string) => void
  /** The filters as the API takes them. */
  filters: ScoutFilters
}

const ScoutFiltersContext = createContext<ScoutFilterState | null>(null)

/** Holds Scout's filters so the opponent dossier reads the same data window after Scout is left. Memory only. */
export function ScoutFiltersProvider({ children }: { children: ReactNode }) {
  const [leagues, setLeagues] = useState<string[]>([])
  const [patches, setPatches] = useState<string[]>([])
  const [since, setSince] = useState('')
  const [asOf, setAsOf] = useState(today())
  const value = useMemo(
    () => ({
      leagues,
      patches,
      since,
      asOf,
      setLeagues,
      setPatches,
      setSince,
      setAsOf,
      filters: { asOf: asOf || today(), since: since || null, leagues, patches },
    }),
    [leagues, patches, since, asOf],
  )
  return <ScoutFiltersContext.Provider value={value}>{children}</ScoutFiltersContext.Provider>
}

export function useScoutFilters(): ScoutFilterState {
  const value = useContext(ScoutFiltersContext)
  if (!value) throw new Error('useScoutFilters must be used inside ScoutFiltersProvider')
  return value
}
