// Champion names in the interface language, from Data Dragon's per-language champion.json (spec C-5). The data
// names champions in English ("Kai'Sa"); a localized name is looked up by the normalised English name.
import { useQuery } from '@tanstack/react-query'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { closestLocale, type Locale } from '../i18n'
import { CDN, loadDdragonVersion, normaliseName, type ChampionJson } from './ddragon'

/** Data Dragon's folder name for each interface language. */
export const DDRAGON_LOCALE: Record<Locale, string> = {
  en: 'en_US',
  ko: 'ko_KR',
  'zh-CN': 'zh_CN',
  vi: 'vi_VN',
  'pt-BR': 'pt_BR',
  es: 'es_MX',
}

const cache = new Map<Locale, Promise<Map<string, string>>>()

/** Forgets the localized names already loaded, so a test starts from a clean slate. */
export function resetLocalNamesCache(): void {
  cache.clear()
}

async function fetchNames(locale: Locale, fetcher: typeof fetch, cacheVersion: boolean): Promise<Map<string, string>> {
  const version = await loadDdragonVersion(fetcher, { cache: cacheVersion })
  const folder = (code: string) => `${CDN}/cdn/${version}/data/${code}/champion.json`
  const read = async (code: string) => (await (await fetcher(folder(code))).json()) as ChampionJson
  const [localized, english] = await Promise.all([
    read(DDRAGON_LOCALE[locale]),
    // The English file supplies the names the data uses ("Wukong" for the id "MonkeyKing"); without it the ids still match most champions.
    read(DDRAGON_LOCALE.en).catch(() => null),
  ])
  const names = new Map<string, string>()
  for (const [key, champion] of Object.entries(localized.data)) {
    const id = champion.id ?? key
    names.set(normaliseName(id), champion.name)
    const englishName = english?.data[key]?.name
    if (englishName) names.set(normaliseName(englishName), champion.name)
  }
  return names
}

/**
 * Map of normalised English champion name to its name in the locale, for the same Data Dragon version as the icons.
 * Empty for English and when the CDN cannot be reached. Results are cached per locale when the default fetcher is used.
 */
export function loadLocalNames(locale: Locale, fetcher?: typeof fetch): Promise<Map<string, string>> {
  if (locale === 'en') return Promise.resolve(new Map())
  const cacheable = fetcher === undefined
  const hit = cacheable ? cache.get(locale) : undefined
  if (hit) return hit
  const loading = fetchNames(locale, fetcher ?? fetch, cacheable).catch(() => {
    // A failure is not remembered, so the next request tries again.
    if (cache.get(locale) === loading) cache.delete(locale)
    return new Map<string, string>()
  })
  if (cacheable) cache.set(locale, loading)
  return loading
}

/** A key for matching what a person types: case, spacing, punctuation and accents do not matter. */
export function searchKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
}

/** Turns an English champion name into its name in the interface language; the English name when there is no match. */
export function useChampionName(): (englishName: string) => string {
  const { i18n } = useTranslation()
  const locale = closestLocale(i18n.language) ?? 'en'
  const { data } = useQuery({
    queryKey: ['ddragon-local-names', locale],
    queryFn: () => loadLocalNames(locale),
    staleTime: Infinity,
    enabled: locale !== 'en',
  })
  return useCallback((englishName: string) => data?.get(normaliseName(englishName)) ?? englishName, [data])
}
