import { useCallback, useSyncExternalStore } from 'react'
import { getRole } from '../prefs/role'
import { readJson, writeJson } from '../prefs/storage'

/** `dossier` is reached from Scout and Plan only; it has no entry in the navigation. */
export type Page = 'start' | 'scout' | 'plan' | 'board' | 'method' | 'dossier'

const PAGES: readonly Page[] = ['start', 'scout', 'plan', 'board', 'method', 'dossier']
const PAGE_KEY = 'fsp.page'
const isPage = (v: unknown): v is Page => typeof v === 'string' && (PAGES as readonly string[]).includes(v)

const parseHash = (): Page | null => {
  const match = /^#\/([a-z]+)$/.exec(window.location.hash)
  return match && isPage(match[1]) ? match[1] : null
}

/** The page shown when the address names none: the last page visited, else Start for a new visitor. */
const fallbackPage = (): Page => readJson<Page | null>(PAGE_KEY, null, (v): v is Page | null => v === null || isPage(v)) ?? (getRole() === null ? 'start' : 'scout')

const currentPage = (): Page => parseHash() ?? fallbackPage()

const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

/** Remember the page the visit opened on, and give an entry without a valid hash its own address in place. */
function settleInitialPage() {
  const page = parseHash()
  if (page) {
    writeJson(PAGE_KEY, page)
    return
  }
  const fallback = fallbackPage()
  writeJson(PAGE_KEY, fallback)
  window.history.replaceState(window.history.state, '', `#/${fallback}`)
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) settleInitialPage()
  listeners.add(listener)
  const onHash = () => {
    const page = parseHash()
    if (page) writeJson(PAGE_KEY, page)
    listener()
  }
  window.addEventListener('hashchange', onHash)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('hashchange', onHash)
  }
}

/** The page the dossier was last opened from. It lives in memory: a reload or a deep link falls back to Scout. */
let dossierOrigin: Page = 'scout'

/** Where the back link on the dossier leads: Scout or Plan, whichever opened it, else Scout. */
export const getDossierOrigin = (): Page => dossierOrigin

/** The current page and a setter; the page lives in the address as `#/<page>` and the last page is remembered. */
export function useRoute(): [Page, (page: Page) => void] {
  const page = useSyncExternalStore(subscribe, currentPage)
  const setPage = useCallback((next: Page) => {
    const from = currentPage()
    if (next === 'dossier' && (from === 'scout' || from === 'plan')) dossierOrigin = from
    writeJson(PAGE_KEY, next)
    window.location.hash = `#/${next}`
    notify()
  }, [])
  return [page, setPage]
}
