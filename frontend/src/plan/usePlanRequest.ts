import { useMemo } from 'react'
import type { BriefRequest, PlanRequest } from '../api/types'
import { useScoutFilters } from '../scout/ScoutFiltersContext'
import { isDecided, seriesRequest } from '../series/board'
import { useSeries } from '../series/SeriesContext'

/**
 * The plan request for the series on the board, or null until both teams are chosen and while the series is decided.
 * Its `as_of` is always explicit: a replay's cutoff, or the cutoff resolved when the live series was set up. The server
 * never guesses the time, so the request, the stored brief and the printed window all name the same moment.
 * Plan and the dossier build it the same way, so a brief written for one matches the other.
 */
export function usePlanRequest(): PlanRequest | null {
  const { ours, opponent, bestOf, preset, board, asOf, cutoff } = useSeries()
  const decided = isDecided(board)
  return useMemo(
    () =>
      ours && opponent && !decided
        ? {
            as_of: asOf ?? cutoff,
            preset,
            best_of: bestOf,
            us: ours,
            them: opponent,
            ...seriesRequest(board),
          }
        : null,
    [ours, opponent, bestOf, preset, board, asOf, cutoff, decided],
  )
}

/** The plan request together with the Scout dates, leagues and patches the brief's pools and bans are read with. */
export function useBriefRequest(plan: PlanRequest | null): BriefRequest | null {
  const { since, leagues, patches } = useScoutFilters()
  return useMemo(() => (plan ? { ...plan, since: since || null, leagues, patches } : null), [plan, since, leagues, patches])
}
