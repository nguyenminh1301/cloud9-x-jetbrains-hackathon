import type { SeriesSummaryOut } from '../api/types'
import { pickFeatured } from './featured'

const series = (series_id: string, best_of: number, wins_a: number, wins_b: number): SeriesSummaryOut => ({
  series_id,
  league: 'LCS',
  event: null,
  started_at: '2026-05-02T18:00:00Z',
  best_of,
  team_a: 'c9',
  team_a_name: 'Cloud9 Kia',
  team_b: 'opp',
  team_b_name: 'Opponent',
  wins_a,
  wins_b,
})

test('a Bo5 that went to four games is chosen over a newer Bo3', () => {
  const own = [series('bo3', 3, 2, 0), series('short-bo5', 5, 3, 0), series('bo5', 5, 3, 1), series('older-bo5', 5, 3, 2)]
  expect(pickFeatured(own, [])?.series_id).toBe('bo5')
})

test('falls back to the newest own series, then the newest series, then null', () => {
  expect(pickFeatured([series('own', 3, 2, 0)], [series('any', 3, 2, 1)])?.series_id).toBe('own')
  expect(pickFeatured([], [series('any', 3, 2, 1)])?.series_id).toBe('any')
  expect(pickFeatured([], [])).toBeNull()
})
