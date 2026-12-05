import type { SeriesSummaryOut } from '../api/types'

/** The team the app opens on and the one whose series the Start page features. */
export const DEFAULT_TEAM = 'Cloud9 Kia'

/**
 * The series the guided tour replays. Both lists arrive newest first. A best-of-five that reached a
 * fourth game shows the most of the Fearless rule, so the newest of those wins; otherwise the newest
 * series of the team, then the newest series of all.
 */
export function pickFeatured(own: SeriesSummaryOut[], all: SeriesSummaryOut[]): SeriesSummaryOut | null {
  const long = own.find((s) => s.best_of === 5 && s.wins_a + s.wins_b >= 4)
  return long ?? own[0] ?? all[0] ?? null
}
