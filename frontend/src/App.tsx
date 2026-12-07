import { Box, NavLink, Paper, Stack, Text, UnstyledButton } from '@mantine/core'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useTeams } from './api/hooks'
import { Checklist } from './guide/Checklist'
import { GuideProvider } from './guide/GuideContext'
import { SeriesBoardView } from './board/SeriesBoardView'
import { DossierView } from './dossier/DossierView'
import { MethodView } from './method/MethodView'
import { PlanView } from './plan/PlanView'
import { ScoutFiltersProvider } from './scout/ScoutFiltersContext'
import { ScoutView } from './scout/ScoutView'
import { readPersistedSeries } from './prefs/persistedSeries'
import { StartView } from './start/StartView'
import { BoardIcon, HomeIcon, MethodIcon, PlanIcon, ScoutIcon } from './shell/icons'
import { LanguageMenu } from './shell/LanguageMenu'
import { NarrowBanner } from './shell/NarrowBanner'
import { useRoute, type Page } from './shell/router'
import { SeriesProvider, useSeries } from './series/SeriesContext'
import { tokens } from './theme'

// Labels are catalogue keys. Riot's "Legal Jibber Jabber" policy asks fan projects that use its assets
// (here, Data Dragon icons) for the notice shown under every page.
const NAV: { group: string; items: { page: Page; label: string; icon: ReactNode }[] }[] = [
  { group: '', items: [{ page: 'start', label: 'nav.start', icon: <HomeIcon /> }] },
  {
    group: 'nav.groupPrepare',
    items: [
      { page: 'scout', label: 'nav.scout', icon: <ScoutIcon /> },
      { page: 'plan', label: 'nav.plan', icon: <PlanIcon /> },
    ],
  },
  { group: 'nav.groupDuring', items: [{ page: 'board', label: 'nav.board', icon: <BoardIcon /> }] },
  { group: 'nav.groupAbout', items: [{ page: 'method', label: 'nav.method', icon: <MethodIcon /> }] },
]

/** The console shell: grouped navigation on the canvas, the current page in a panel. */
/** A saved team that the team list no longer contains is dropped, which starts the recording over. */
function DropUnknownTeams() {
  const teams = useTeams()
  const { ours, opponent, asOf, setOurs, setOpponent } = useSeries()
  useEffect(() => {
    if (!teams.data || asOf !== null) return
    const known = new Set(teams.data.map((team) => team.team_id))
    if (ours && !known.has(ours)) setOurs(null)
    if (opponent && !known.has(opponent)) setOpponent(null)
  }, [teams.data, ours, opponent, asOf, setOurs, setOpponent])
  return null
}

export default function App() {
  const { t } = useTranslation()
  const [page, setPage] = useRoute()
  const [saved] = useState(readPersistedSeries)
  const mainRef = useRef<HTMLElement>(null)
  // Each page names the browser tab and the history entry; the dossier names itself once its teams are known.
  useEffect(() => {
    const names: Record<Page, string> = {
      start: t('nav.start'),
      scout: t('nav.scout'),
      plan: t('nav.plan'),
      board: t('nav.board'),
      method: t('nav.method'),
      dossier: t('dossier.open'),
    }
    document.title = `${names[page]} · ${t('nav.appName')}`
  }, [page, t])
  return (
    <SeriesProvider initial={saved}>
      <ScoutFiltersProvider>
        <GuideProvider>
          <DropUnknownTeams />
          <button type="button" className="skip-link" onClick={() => mainRef.current?.focus()}>
            {t('nav.skipToContent')}
          </button>
          <NarrowBanner />
          <Box style={{ display: 'flex', flexWrap: 'wrap', minHeight: '100vh', background: tokens.canvas }}>
            {/* Pinned to the viewport so the language menu stays reachable on long pages; only the panel scrolls. */}
            <Box
              component="aside"
              p={12}
              style={{ flex: '1 1 232px', maxWidth: 232, display: 'flex', flexDirection: 'column', gap: 20, position: 'sticky', top: 0, height: '100vh', overflowY: 'auto' }}
            >
              <UnstyledButton onClick={() => setPage('scout')} px={8} py={6} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {/* The horizontal Fearless logo for dark backgrounds (docs/brand/), at the brand guide's 40px minimum for the horizontal lockup; explicit dimensions avoid layout shift. */}
                <img src="/fearless-horizontal-dark.svg" alt={t('nav.appName')} width={149} height={40} fetchPriority="high" style={{ display: 'block' }} />
              </UnstyledButton>
              <Checklist />
              <Stack component="nav" aria-label={t('nav.main')} gap="md">
                {NAV.map((section) => (
                  <div key={section.group}>
                    {section.group && (
                      <Text c="dimmed" fz="xs" lh="xs" px={8} pb={4}>
                        {t(section.group)}
                      </Text>
                    )}
                    {section.items.map((item) => (
                      <NavLink
                        key={item.page}
                        component="button"
                        label={t(item.label)}
                        leftSection={item.icon}
                        active={page === item.page}
                        aria-current={page === item.page ? 'page' : undefined}
                        onClick={() => setPage(item.page)}
                        variant="subtle"
                        color="gray"
                        h={32}
                        px={8}
                        style={{ borderRadius: 6, fontWeight: page === item.page ? 600 : 400 }}
                      />
                    ))}
                  </div>
                ))}
              </Stack>
              <Box mt="auto">
                <LanguageMenu />
              </Box>
            </Box>
            <Box component="main" id="main" tabIndex={-1} ref={mainRef} style={{ flex: '999 1 560px', minWidth: 0, padding: '8px 8px 8px 0' }}>
              <Paper
                withBorder
                radius="lg"
                bg={tokens.panel}
                px={32}
                py={24}
                mih="calc(100vh - 16px)"
                style={{ display: 'flex', flexDirection: 'column', gap: 24, borderColor: tokens.border }}
              >
                {/* Pages swap with a short fade; the wrapper keeps the page's own vertical rhythm and fills the panel. */}
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={page}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.15, ease: 'easeOut' }}
                    style={{ display: 'flex', flexDirection: 'column', gap: 24, flex: '1 0 auto' }}
                  >
                    {page === 'start' ? (
                      <StartView />
                    ) : page === 'scout' ? (
                      <ScoutView />
                    ) : page === 'plan' ? (
                      <PlanView />
                    ) : page === 'board' ? (
                      <SeriesBoardView onOpenPlan={() => setPage('plan')} />
                    ) : page === 'dossier' ? (
                      <DossierView />
                    ) : (
                      <MethodView />
                    )}
                  </motion.div>
                </AnimatePresence>
                <Text c="dimmed" fz="xs" lh="xs" mt="auto">
                  {t('nav.riotNotice')}
                </Text>
              </Paper>
            </Box>
          </Box>
        </GuideProvider>
      </ScoutFiltersProvider>
    </SeriesProvider>
  )
}
