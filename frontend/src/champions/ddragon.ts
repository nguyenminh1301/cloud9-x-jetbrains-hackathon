// Champion icons from Riot's public Data Dragon CDN (spec C-5). Champions are matched by display name, because
// the data's names ("Wukong", "Kai'Sa") differ from Data Dragon's ids ("MonkeyKing", "Kaisa").

export const CDN = 'https://ddragon.leagueoflegends.com'

export interface ChampionJson {
  data: Record<string, { id?: string; name: string; image: { full: string } }>
}

export function normaliseName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '')
}

let cached: Promise<Map<string, string>> | null = null
let cachedVersion: Promise<string> | null = null

/**
 * The newest Data Dragon version. Icons and localized names both use it, so they always describe the same patch.
 * Rejects when the CDN cannot be reached; a failure is not remembered, so the next call tries again.
 */
export function loadDdragonVersion(fetcher: typeof fetch = fetch, options = { cache: true }): Promise<string> {
  if (options.cache && cachedVersion) return cachedVersion
  const loading = (async () => {
    const versions = (await (await fetcher(`${CDN}/api/versions.json`)).json()) as string[]
    const version = versions[0]
    if (typeof version !== 'string') throw new Error('Data Dragon returned no version')
    return version
  })()
  if (options.cache) {
    cachedVersion = loading
    loading.catch(() => {
      if (cachedVersion === loading) cachedVersion = null
    })
  }
  return loading
}

/** Forgets the remembered version and icon index, so a test starts from a clean slate. */
export function resetDdragonCache(): void {
  cached = null
  cachedVersion = null
}

/** Map of normalised display name to icon URL; an empty map when the CDN cannot be reached. */
export function loadChampionIndex(fetcher: typeof fetch = fetch, options = { cache: true }): Promise<Map<string, string>> {
  if (options.cache && cached) return cached
  const loading = (async () => {
    try {
      const version = await loadDdragonVersion(fetcher, options)
      const champions = (await (await fetcher(`${CDN}/cdn/${version}/data/en_US/champion.json`)).json()) as ChampionJson
      const index = new Map<string, string>()
      for (const champion of Object.values(champions.data)) {
        index.set(normaliseName(champion.name), `${CDN}/cdn/${version}/img/champion/${champion.image.full}`)
      }
      return index
    } catch {
      return new Map<string, string>()
    }
  })()
  if (options.cache) cached = loading
  return loading
}
