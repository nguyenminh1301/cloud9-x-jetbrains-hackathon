import { useMemo } from 'react'
import type { PlanRequest } from '../api/types'
import { isDecided, seriesRequest } from '../series/board'
import { useSeries } from '../series/SeriesContext'

/**
 * The plan request for the series on the board, or null until both teams are chosen and while the series is decided.
 * Its `as_of` is always explicit: a replay's cutoff, or the cutoff resolved when the live series was set up. The server
 * never guesses the time, so the request and the printed window name the same moment.
 * Plan and the dossier build it the same way.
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
