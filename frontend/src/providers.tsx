import { MantineProvider } from '@mantine/core'
import { DatesProvider } from '@mantine/dates'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import dayjs from 'dayjs'
import localizedFormat from 'dayjs/plugin/localizedFormat.js'
import { MotionConfig } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { theme } from './theme'

dayjs.extend(localizedFormat)

/** The dayjs locale file that matches each interface language. */
const dayjsLocales: Record<string, () => Promise<unknown>> = {
  vi: () => import('dayjs/locale/vi.js'),
  ko: () => import('dayjs/locale/ko.js'),
  'zh-CN': () => import('dayjs/locale/zh-cn.js'),
  'pt-BR': () => import('dayjs/locale/pt-br.js'),
  es: () => import('dayjs/locale/es.js'),
}
const dayjsNames: Record<string, string> = { vi: 'vi', ko: 'ko', 'zh-CN': 'zh-cn', 'pt-BR': 'pt-br', es: 'es' }

/** Gives the date pickers the month and weekday names of the current interface language. */
function LocalizedDates({ children }: { children: ReactNode }) {
  const { i18n } = useTranslation()
  const language = i18n.resolvedLanguage ?? i18n.language
  // The language whose dayjs locale file has finished loading; until then, and for English, the pickers use English.
  const [loaded, setLoaded] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    // A locale file that fails to load leaves the pickers in English rather than breaking them.
    dayjsLocales[language]?.()
      .then(() => current && setLoaded(language))
      .catch(() => {})
    return () => {
      current = false
    }
  }, [language])
  const locale = loaded === language ? (dayjsNames[language] ?? 'en') : 'en'
  return <DatesProvider settings={{ locale, firstDayOfWeek: 1 }}>{children}</DatesProvider>
}

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000, retry: false, refetchOnWindowFocus: false } },
  })
}

interface ProvidersProps {
  children: ReactNode
  client?: QueryClient
  /** "test" turns off Mantine transitions and portals, which jsdom cannot run. */
  env?: 'default' | 'test'
}

export function Providers({ children, client, env = 'default' }: ProvidersProps) {
  return (
    <MantineProvider theme={theme} defaultColorScheme="dark" env={env}>
      <QueryClientProvider client={client ?? makeQueryClient()}>
        {/* Motion follows the visitor's reduced-motion setting: transforms are dropped, opacity changes stay. */}
        <MotionConfig reducedMotion="user">
          <LocalizedDates>{children}</LocalizedDates>
        </MotionConfig>
      </QueryClientProvider>
    </MantineProvider>
  )
}
