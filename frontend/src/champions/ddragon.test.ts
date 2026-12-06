import { loadChampionIndex, loadDdragonVersion, normaliseName } from './ddragon'

const CDN = 'https://ddragon.leagueoflegends.com'

function fakeFetcher(): typeof fetch {
  return vi.fn(async (url: RequestInfo | URL) => {
    const href = String(url)
    if (href.endsWith('/api/versions.json')) return new Response(JSON.stringify(['99.1.1', '99.0.1']))
    if (href.endsWith('/cdn/99.1.1/data/en_US/champion.json')) {
      return new Response(
        JSON.stringify({
          data: {
            MonkeyKing: { name: 'Wukong', image: { full: 'MonkeyKing.png' } },
            Kaisa: { name: "Kai'Sa", image: { full: 'Kaisa.png' } },
            Nunu: { name: 'Nunu & Willump', image: { full: 'Nunu.png' } },
          },
        }),
      )
    }
    return new Response('', { status: 404 })
  }) as unknown as typeof fetch
}

test('ddragon lookup matches display names', async () => {
  expect(normaliseName("Kai'Sa")).toBe('kaisa')
  const index = await loadChampionIndex(fakeFetcher(), { cache: false })
  expect(index.get(normaliseName('Wukong'))).toBe(`${CDN}/cdn/99.1.1/img/champion/MonkeyKing.png`)
  expect(index.get(normaliseName("Kai'Sa"))).toBe(`${CDN}/cdn/99.1.1/img/champion/Kaisa.png`)
  expect(index.get(normaliseName('Nunu & Willump'))).toBe(`${CDN}/cdn/99.1.1/img/champion/Nunu.png`)
})

test('a failing cdn gives an empty index', async () => {
  const failing = vi.fn().mockRejectedValue(new TypeError('offline')) as unknown as typeof fetch
  await expect(loadChampionIndex(failing, { cache: false })).resolves.toEqual(new Map())
})

test('the version lookup returns the newest version and rejects when the cdn is unreachable', async () => {
  await expect(loadDdragonVersion(fakeFetcher(), { cache: false })).resolves.toBe('99.1.1')
  const failing = vi.fn().mockRejectedValue(new TypeError('offline')) as unknown as typeof fetch
  await expect(loadDdragonVersion(failing, { cache: false })).rejects.toThrow('offline')
})
