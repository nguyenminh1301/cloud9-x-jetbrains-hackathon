import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import i18n, { catalogueLoaders, initI18n, LOCALE_NAMES, LOCALES, setLocale } from './index'
import { formatPercent, percentValue, reasonText } from './format'
import { addTestCatalogue } from '../test/i18n'
import en from './locales/en.json'

const catalogues = import.meta.glob<Record<string, unknown>>('./locales/*.json', { eager: true, import: 'default' })

function flatten(node: unknown, prefix = ''): Record<string, string> {
  if (typeof node === 'string') return { [prefix]: node }
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    Object.assign(out, flatten(value, prefix ? `${prefix}.${key}` : key))
  }
  return out
}

/** i18next plural forms: a key such as `kills_one` and `kills_other` is one message, counted in every locale's own forms. */
const PLURAL = /_(zero|one|two|few|many|other)$/
const baseKey = (key: string) => key.replace(PLURAL, '')

const placeholders = (text: string) => [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort()

/** The tags a <Trans> string uses, such as `<kbd>`, `<code>` or `<1>`, opening and closing each counted. */
const tags = (text: string) => [...text.matchAll(/<\/?\s*(\w+)\s*\/?>/g)].map((m) => m[0].replace(/\s+/g, '')).sort()

beforeEach(() => {
  localStorage.clear()
  initI18n('en')
})

afterEach(() => {
  localStorage.clear()
})

test('every locale has every English key with the same placeholders', () => {
  const english = flatten(en)
  expect(Object.keys(english).length).toBeGreaterThan(50)
  const englishBases = new Set(Object.keys(english).map(baseKey))
  const englishOther = (base: string) => english[`${base}_other`] ?? english[base]
  for (const [path, catalogue] of Object.entries(catalogues)) {
    const locale = path.replace('./locales/', '').replace('.json', '')
    expect(LOCALES, `${locale} is a known locale`).toContain(locale)
    const translated = flatten(catalogue)
    for (const [key, text] of Object.entries(english)) {
      if (PLURAL.test(key)) continue
      expect(translated[key], `${locale} is missing ${key}`).toBeDefined()
      expect(placeholders(translated[key]), `${locale} placeholders of ${key}`).toEqual(placeholders(text))
      expect(tags(translated[key]), `${locale} tags of ${key}`).toEqual(tags(text))
    }
    for (const base of englishBases) {
      if (base in english) continue
      // A plural message: the locale needs its _other form, and every form it has keeps the English placeholders.
      expect(translated[`${base}_other`], `${locale} is missing ${base}_other`).toBeDefined()
      for (const key of Object.keys(translated).filter((k) => baseKey(k) === base && PLURAL.test(k))) {
        expect(placeholders(translated[key]), `${locale} placeholders of ${key}`).toEqual(placeholders(englishOther(base)))
        expect(tags(translated[key]), `${locale} tags of ${key}`).toEqual(tags(englishOther(base)))
      }
    }
    const extra = Object.keys(translated).filter((key) => !(key in english) && !englishBases.has(baseKey(key)))
    expect(extra, `${locale} has keys that English does not`).toEqual([])
  }
})

test('no catalogue string writes a number', () => {
  for (const [path, catalogue] of Object.entries(catalogues)) {
    for (const [key, text] of Object.entries(flatten(catalogue))) {
      const prose = text.replace(/\{\{[^}]*\}\}/g, '').replace(/<[^>]*>/g, '')
      expect(prose, `${path} ${key} carries a literal number`).not.toMatch(/\d/)
    }
  }
})

test('every locale is named in its own language', () => {
  expect(LOCALES).toEqual(['en', 'ko', 'zh-CN', 'vi', 'pt-BR', 'es'])
  expect(Object.values(LOCALE_NAMES)).toEqual(['English', '한국어', '简体中文', 'Tiếng Việt', 'Português (Brasil)', 'Español'])
})

test('missing key falls back to English', async () => {
  addTestCatalogue('ko', { nav: { plan: '계획' } })
  await i18n.changeLanguage('ko')
  expect(i18n.t('nav.plan')).toBe('계획')
  expect(i18n.t('nav.scout')).toBe('Scout')
})

test('a locale without a catalogue file keeps the interface in English', async () => {
  const load = catalogueLoaders['./locales/vi.json']
  delete catalogueLoaders['./locales/vi.json']
  try {
    initI18n('vi')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(i18n.language).toBe('en')
    expect(i18n.t('nav.scout')).toBe('Scout')
  } finally {
    catalogueLoaders['./locales/vi.json'] = load
  }
})

test('the saved language wins over the browser languages', () => {
  addTestCatalogue('es', { nav: { scout: 'Explorar' } })
  localStorage.setItem('fsp.lang', 'es')
  initI18n()
  expect(i18n.language).toBe('es')
})

test('setLocale saves the choice and sets the document language', () => {
  addTestCatalogue('es', { nav: { scout: 'Explorar' } })
  setLocale('es')
  expect(localStorage.getItem('fsp.lang')).toBe('es')
  expect(document.documentElement.lang).toBe('es')
  expect(i18n.t('nav.scout')).toBe('Explorar')
})

test('percent follows the active language', () => {
  expect(formatPercent(0.456)).toBe('46%')
  expect(formatPercent(0.456, 1)).toBe('45.6%')
})

test('percentValue is the whole percent that formatPercent displays', () => {
  for (const value of [0, 0.004, 0.285, 0.455, 0.456, 0.5, 0.995, 1]) {
    expect(String(percentValue(value)) + '%', `value ${value}`).toBe(formatPercent(value))
  }
})

const t = i18n.t

const comfort = (side: 'us' | 'them', change: number) => ({ kind: 'comfort' as const, side, role: 'mid', game: 4, change })

test('reasonText renders a comfort drop like the backend', () => {
  expect(reasonText(comfort('them', -0.38), t)).toBe('Their mid comfort in game 4: −38%')
  expect(reasonText(comfort('us', 0.12), t)).toBe('Our mid comfort in game 4: +12%')
})

test('reasonText shows <1% under half a percent', () => {
  expect(reasonText(comfort('us', 0.004), t)).toBe('Our mid comfort in game 4: +<1%')
  expect(reasonText(comfort('them', -0.004), t)).toBe('Their mid comfort in game 4: −<1%')
})

test('reasonText rounds exact halves to even like the backend', () => {
  expect(reasonText(comfort('us', 0.025), t)).toBe('Our mid comfort in game 4: +2%')
  expect(reasonText(comfort('us', 0.035), t)).toBe('Our mid comfort in game 4: +4%')
  expect(reasonText(comfort('us', 0.015), t)).toBe('Our mid comfort in game 4: +2%')
  expect(reasonText(comfort('us', 0.005), t)).toBe('Our mid comfort in game 4: +0%')
})

test('reasonText renders an exhausted role like the backend', () => {
  expect(reasonText({ kind: 'exhausted', role: 'top', used: 3, of: 4 }, t)).toBe(
    'Their top: 3 of their top-4 champions are already used, banned or locked',
  )
})

test('the exhausted sentence takes its number from the item', () => {
  expect(reasonText({ kind: 'exhausted', role: 'top', used: 2, of: 6 }, t)).toBe(
    'Their top: 2 of their top-6 champions are already used, banned or locked',
  )
})

test('a slow catalogue that arrives after a later choice does not switch back', async () => {
  let release: (module: { default: Record<string, unknown> }) => void = () => {}
  const realPortuguese = catalogueLoaders['./locales/pt-BR.json']
  const realChinese = catalogueLoaders['./locales/zh-CN.json']
  catalogueLoaders['./locales/pt-BR.json'] = () => new Promise((resolve) => (release = resolve))
  catalogueLoaders['./locales/zh-CN.json'] = () => Promise.resolve({ default: { nav: { scout: '侦察' } } })
  try {
    setLocale('pt-BR')
    setLocale('zh-CN')
    await vi.waitFor(() => expect(i18n.language).toBe('zh-CN'))
    release({ default: { nav: { scout: 'Observar' } } })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(i18n.language).toBe('zh-CN')
    expect(document.documentElement.lang).toBe('zh-CN')
    expect(i18n.t('nav.scout')).toBe('侦察')
  } finally {
    catalogueLoaders['./locales/pt-BR.json'] = realPortuguese
    catalogueLoaders['./locales/zh-CN.json'] = realChinese
  }
})

test('a catalogue that fails to load leaves the interface on its language', async () => {
  const realVietnamese = catalogueLoaders['./locales/vi.json']
  catalogueLoaders['./locales/vi.json'] = () => Promise.reject(new Error('network down'))
  try {
    setLocale('vi')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(i18n.language).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    expect(i18n.t('nav.scout')).toBe('Scout')
  } finally {
    catalogueLoaders['./locales/vi.json'] = realVietnamese
  }
})
