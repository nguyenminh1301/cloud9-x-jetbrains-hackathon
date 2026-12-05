import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './locales/en.json'

export const LOCALES = ['en', 'ko', 'zh-CN', 'vi', 'pt-BR', 'es'] as const
export type Locale = (typeof LOCALES)[number]

/** Each language written in itself, so a reader can find theirs whatever the current language is. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: 'English',
  ko: '한국어',
  'zh-CN': '简体中文',
  vi: 'Tiếng Việt',
  'pt-BR': 'Português (Brasil)',
  es: 'Español',
}

export const STORAGE_KEY = 'fsp.lang'

// English ships in the main bundle; every other catalogue is fetched when its language is first used.
type CatalogueModule = { default: Record<string, unknown> }
const lazyCatalogues = import.meta.glob<CatalogueModule>(['./locales/*.json', '!./locales/en.json'])

/** The loader for each catalogue file, by path; a copy of the build's table so tests can stand in a slow or failing one. */
export const catalogueLoaders: Record<string, () => Promise<CatalogueModule>> = { ...lazyCatalogues }

// The language the user asked for last; a catalogue that arrives late only switches to it while it is still the one wanted.
let requested: Locale = 'en'

const isLocale = (value: string | null | undefined): value is Locale => LOCALES.includes(value as Locale)

const hasBundle = (locale: string): boolean => Boolean(i18n.store?.data?.[locale]?.translation)

/** The supported locale closest to a browser language tag such as "pt-PT" or "zh-Hans-CN", or null. */
export function closestLocale(tag: string): Locale | null {
  if (isLocale(tag)) return tag
  const language = tag.toLowerCase().split('-')[0]
  if (language === 'zh') return 'zh-CN'
  if (language === 'pt') return 'pt-BR'
  return LOCALES.find((locale) => locale.toLowerCase() === language) ?? null
}

function detectLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (isLocale(saved)) return saved
  } catch {
    // Storage can be blocked; fall through to the browser languages.
  }
  for (const tag of navigator.languages ?? []) {
    const locale = closestLocale(tag)
    if (locale) return locale
  }
  return 'en'
}

/** Fetches a locale's catalogue; false when the language has no catalogue file yet. */
async function loadCatalogue(locale: Locale): Promise<boolean> {
  if (hasBundle(locale)) return true
  const load = catalogueLoaders[`./locales/${locale}.json`]
  if (!load) return false
  const module = await load()
  i18n.addResourceBundle(locale, 'translation', module.default, true, true)
  return true
}

function show(locale: Locale): void {
  void i18n.changeLanguage(locale)
  document.documentElement.lang = locale
}

function switchTo(locale: Locale): void {
  requested = locale
  if (hasBundle(locale)) {
    show(locale)
    return
  }
  // A language whose catalogue is missing or fails to load leaves the interface on its current language.
  loadCatalogue(locale)
    .then((loaded) => {
      if (loaded && requested === locale) show(locale)
    })
    .catch(() => {})
}

/** Starts the translator at once (in English unless the catalogue is already loaded), then moves to the wanted language. */
export function initI18n(lng?: Locale) {
  const target = lng ?? detectLocale()
  requested = target
  if (!i18n.isInitialized) i18n.use(initReactI18next)
  // Starting again (tests do) keeps the catalogues that are already loaded.
  const loaded = (i18n.store?.data ?? {}) as Record<string, Record<string, Record<string, unknown>>>
  void i18n.init({
    resources: { ...loaded, en: { translation: en } },
    lng: hasBundle(target) ? target : 'en',
    fallbackLng: 'en',
    supportedLngs: [...LOCALES],
    interpolation: { escapeValue: false },
    initAsync: false,
  })
  document.documentElement.lang = i18n.language
  if (target !== i18n.language) switchTo(target)
  return i18n
}

/** Saves the language choice for the next visit and switches the interface to it. */
export function setLocale(locale: Locale): void {
  try {
    localStorage.setItem(STORAGE_KEY, locale)
  } catch {
    // The choice still applies to this visit.
  }
  switchTo(locale)
}

export default i18n
