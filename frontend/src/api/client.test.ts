import { ApiError, filterQuery, getEvaluation, getPool } from './client'

const filters = { asOf: '2026-05-01', since: '2026-01-01', leagues: ['LCS', 'LEC'], patches: ['16.8'] }

afterEach(() => vi.unstubAllGlobals())

test('query string repeats leagues and patches', () => {
  const query = new URLSearchParams(filterQuery(filters))
  expect(query.get('as_of')).toBe('2026-05-01')
  expect(query.get('since')).toBe('2026-01-01')
  expect(query.getAll('league')).toEqual(['LCS', 'LEC'])
  expect(query.getAll('patch')).toEqual(['16.8'])
})

test('api error shows setup hint', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 503 })))
  const missingDb = await getPool('t1', filters).catch((e: unknown) => e)
  expect(missingDb).toBeInstanceOf(ApiError)
  expect((missingDb as ApiError).hint).toMatch(/planner setup/)

  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
  const offline = await getPool('t1', filters).catch((e: unknown) => e)
  expect((offline as ApiError).status).toBe(0)
  expect((offline as ApiError).hint).toMatch(/planner serve/)
})

test('evaluation 404 is null', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 404 })))
  await expect(getEvaluation()).resolves.toBeNull()
})
