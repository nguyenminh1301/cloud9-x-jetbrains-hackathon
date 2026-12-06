import { isPersistedSeries, readPersistedSeries, writePersistedSeries } from './persistedSeries'
import { getRole, setRole } from './role'
import { readJson, writeJson } from './storage'

const isNumber = (v: unknown): v is number => typeof v === 'number'

test('bad storage falls back to defaults', () => {
  localStorage.setItem('k', '{')
  expect(readJson('k', 7, isNumber)).toBe(7)
  localStorage.setItem('k', JSON.stringify('wrong shape'))
  expect(readJson('k', 7, isNumber)).toBe(7)
  localStorage.setItem('fsp.series', JSON.stringify({ ours: 1 }))
  expect(readPersistedSeries()).toBeUndefined()
  localStorage.setItem('fsp.role', JSON.stringify('referee'))
  expect(getRole()).toBeNull()
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  expect(readJson('k', 7, isNumber)).toBe(7)
  expect(getRole()).toBeNull()
  vi.restoreAllMocks()
})

test('writing to blocked storage does not throw', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('full')
  })
  expect(() => writeJson('k', 1)).not.toThrow()
  vi.restoreAllMocks()
})

test('values round trip', () => {
  setRole('coach')
  expect(getRole()).toBe('coach')
  const series = { ours: 'a', opponent: null, bestOf: 3, preset: 'soft', games: [] }
  writePersistedSeries(series)
  expect(readPersistedSeries()).toEqual(series)
  expect(isPersistedSeries({ ...series, bestOf: 0 })).toBe(false)
})

const act20 = (first: string, second: string) =>
  Array.from({ length: 20 }, (_, i) => ({ action: i < 6 ? 'ban' : 'pick', team_id: i % 2 === 0 ? first : second, champion_id: `c${i}` }))
const game = { blue: 'a', red: 'b', first: 'a', winner: null, actions: act20('a', 'b').slice(0, 7) }
const won = { ...game, winner: 'a', actions: act20('a', 'b') }
const valid = { ours: 'a', opponent: 'b', bestOf: 3, preset: 'hard', games: [won, game] }

test('deep validation of stored series', () => {
  expect(isPersistedSeries(valid)).toBe(true)
  expect(isPersistedSeries({ ...valid, games: [won] })).toBe(true)
  const bad: unknown[] = [
    { ...valid, bestOf: 2 },
    { ...valid, preset: 'custom' },
    { ...valid, games: [{ actions: [null] }] },
    { ...valid, games: [{ ...game, actions: [null] }] },
    { ...valid, games: [{ ...game, blue: 'z' }] },
    { ...valid, games: [{ ...game, winner: 'z' }] },
    { ...valid, games: [{ ...game, actions: [{ action: 'pick', team_id: 'a' }] }] },
    { ...valid, games: [{ ...game, actions: [...act20('a', 'b'), ...act20('a', 'b')] }] },
    { ...valid, games: [{ ...game, winner: 'a' }] },
    { ...valid, games: [won, game, won] },
    { ...valid, games: [game, game] },
    { ...valid, games: [won, won, won, game] },
    { ...valid, ours: null },
    { ...valid, opponent: 'a' },
  ]
  for (const value of bad) expect(isPersistedSeries(value), JSON.stringify(value)).toBe(false)
})
