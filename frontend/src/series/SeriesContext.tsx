import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'

/** The series being prepared: shared by Scout (team pickers) and Plan (format and rules). */
export interface SeriesSetup {
  ours: string | null
  opponent: string | null
  bestOf: 3 | 5
  preset: string
  setOurs: (team: string | null) => void
  setOpponent: (team: string | null) => void
  setBestOf: (bestOf: 3 | 5) => void
  setPreset: (preset: string) => void
}

const SeriesContext = createContext<SeriesSetup | null>(null)

export function SeriesProvider({ children }: { children: ReactNode }) {
  const [ours, setOursState] = useState<string | null>(null)
  const [opponent, setOpponent] = useState<string | null>(null)
  // A team cannot play itself: picking the opponent as our team clears the opponent.
  const setOurs = useCallback((team: string | null) => {
    setOursState(team)
    setOpponent((current) => (current !== null && current === team ? null : current))
  }, [])
  const [bestOf, setBestOf] = useState<3 | 5>(5)
  const [preset, setPreset] = useState('hard')
  return (
    <SeriesContext.Provider value={{ ours, opponent, bestOf, preset, setOurs, setOpponent, setBestOf, setPreset }}>
      {children}
    </SeriesContext.Provider>
  )
}

export function useSeries(): SeriesSetup {
  const value = useContext(SeriesContext)
  if (!value) throw new Error('useSeries must be used inside SeriesProvider')
  return value
}
