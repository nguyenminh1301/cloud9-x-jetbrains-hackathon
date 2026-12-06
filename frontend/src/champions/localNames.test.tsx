import { act, screen, waitFor } from '@testing-library/react'
import i18n from '../i18n'
import { LikelyNext } from '../board/LikelyNext'
import { renderWithProviders } from '../test/render'
import { resetDdragonCache } from './ddragon'
import { DDRAGON_LOCALE, loadLocalNames, resetLocalNamesCache, searchKey, useChampionName } from './localNames'

const VERSION = '99.1.1'
const CDN = 'https://ddragon.leagueoflegends.com'

const english = {
  data: {
    MonkeyKing: { id: 'MonkeyKing', name: 'Wukong', image: { full: 'MonkeyKing.png' } },
    Kaisa: { id: 'Kaisa', name: "Kai'Sa", image: { full: 'Kaisa.png' } },
  },
}
const korean = {
  data: {
    MonkeyKing: { id: 'MonkeyKing', name: '오공', image: { full: 'MonkeyKing.png' } },
    Kaisa: { id: 'Kaisa', name: '카이사', image: { full: 'Kaisa.png' } },
  },
}

/** A Data Dragon stand-in with one version and the English and Korean champion files; every request is recorded. */
function fakeFetcher(): typeof fetch & { urls: string[] } {
  const urls: string[] = []
  const fetcher = vi.fn(async (url: RequestInfo | URL) => {
    const href = String(url)
    urls.push(href)
    if (href === `${CDN}/api/versions.json`) return new Response(JSON.stringify([VERSION, '99.0.1']))
    if (href === `${CDN}/cdn/${VERSION}/data/en_US/champion.json`) return new Response(JSON.stringify(english))
    if (href === `${CDN}/cdn/${VERSION}/data/ko_KR/champion.json`) return new Response(JSON.stringify(korean))
    return new Response('', { status: 404 })
  }) as unknown as typeof fetch & { urls: string[] }
  fetcher.urls = urls
  return fetcher
}

beforeEach(() => {
  resetDdragonCache()
  resetLocalNamesCache()
})

afterEach(async () => {
  vi.unstubAllGlobals()
  if (i18n.isInitialized) {
    await act(async () => {
      await i18n.changeLanguage('en')
    })
  }
})

test('every interface language has a data dragon folder', () => {
  expect(DDRAGON_LOCALE).toEqual({ en: 'en_US', ko: 'ko_KR', 'zh-CN': 'zh_CN', vi: 'vi_VN', 'pt-BR': 'pt_BR', es: 'es_MX' })
})

test('a korean champion file maps english names to korean names on the icons version', async () => {
  const fetcher = fakeFetcher()
  const names = await loadLocalNames('ko', fetcher)
  expect(names.get('kaisa')).toBe('카이사')
  // "Wukong" is the data's name for the id "MonkeyKing".
  expect(names.get('wukong')).toBe('오공')
  expect(fetcher.urls.filter((url) => url.includes('/cdn/'))).toEqual(
    expect.arrayContaining([`${CDN}/cdn/${VERSION}/data/ko_KR/champion.json`]),
  )
})

test('english needs no request', async () => {
  const fetcher = fakeFetcher()
  await expect(loadLocalNames('en', fetcher)).resolves.toEqual(new Map())
  expect(fetcher).not.toHaveBeenCalled()
})

test('a failing cdn gives an empty map', async () => {
  const failing = vi.fn().mockRejectedValue(new TypeError('offline')) as unknown as typeof fetch
  await expect(loadLocalNames('ko', failing)).resolves.toEqual(new Map())
})

test('names load once per locale when the default fetcher is used', async () => {
  const fetcher = fakeFetcher()
  vi.stubGlobal('fetch', fetcher)
  await loadLocalNames('ko')
  await loadLocalNames('ko')
  expect(fetcher.urls.filter((url) => url.includes('/ko_KR/'))).toHaveLength(1)
})

test('search keys ignore case, punctuation and accents but keep non-latin letters', () => {
  expect(searchKey("Kai'Sa")).toBe('kaisa')
  expect(searchKey('Tướng')).toBe('tuong')
  expect(searchKey('카이사')).toContain(searchKey('카'))
})

function Names({ names }: { names: string[] }) {
  const championName = useChampionName()
  return <ul>{names.map((name) => <li key={name}>{championName(name)}</li>)}</ul>
}

test('the name follows the interface language and returns once the names have loaded', async () => {
  vi.stubGlobal('fetch', fakeFetcher())
  renderWithProviders(<Names names={["Kai'Sa", 'Wukong']} />)
  expect(screen.getByText("Kai'Sa")).toBeInTheDocument()
  await act(async () => {
    await i18n.changeLanguage('ko')
  })
  expect(await screen.findByText('카이사')).toBeInTheDocument()
  expect(screen.getByText('오공')).toBeInTheDocument()
  await act(async () => {
    await i18n.changeLanguage('en')
  })
  expect(screen.getByText("Kai'Sa")).toBeInTheDocument()
})

test('unmatched_or_failed_locale_keeps_english', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
  renderWithProviders(<Names names={["Kai'Sa"]} />)
  await act(async () => {
    await i18n.changeLanguage('ko')
  })
  await waitFor(() => expect(fetch).toHaveBeenCalled())
  expect(screen.getByText("Kai'Sa")).toBeInTheDocument()
})

test('a name missing from the file keeps english', async () => {
  vi.stubGlobal('fetch', fakeFetcher())
  renderWithProviders(<Names names={["Kai'Sa", 'Brand New Champion']} />)
  await act(async () => {
    await i18n.changeLanguage('ko')
  })
  expect(await screen.findByText('카이사')).toBeInTheDocument()
  expect(screen.getByText('Brand New Champion')).toBeInTheDocument()
})

test('the likely-next list shows localized names', async () => {
  vi.stubGlobal('fetch', fakeFetcher())
  renderWithProviders(
    <LikelyNext predictions={[{ champion_id: 'c1', name: "Kai'Sa", probability: 0.4 }]} teamName="Cloud9 Kia" color="#4493f8" />,
  )
  await act(async () => {
    await i18n.changeLanguage('ko')
  })
  expect(await screen.findByText('카이사')).toBeInTheDocument()
})
