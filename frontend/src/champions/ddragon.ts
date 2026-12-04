// Champion icons from Riot's public Data Dragon CDN (spec C-5). Champions are matched by display name, because
// the data's names ("Wukong", "Kai'Sa") differ from Data Dragon's ids ("MonkeyKing", "Kaisa").

const CDN = 'https://ddragon.leagueoflegends.com'

interface ChampionJson {
  data: Record<string, { name: string; image: { full: string } }>
}

export function normaliseName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '')
}

let cached: Promise<Map<string, string>> | null = null

/** Map of normalised display name to icon URL; an empty map when the CDN cannot be reached. */
export function loadChampionIndex(fetcher: typeof fetch = fetch, options = { cache: true }): Promise<Map<string, string>> {
  if (options.cache && cached) return cached
  const loading = (async () => {
    try {
      const versions = (await (await fetcher(`${CDN}/api/versions.json`)).json()) as string[]
      const version = versions[0]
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
