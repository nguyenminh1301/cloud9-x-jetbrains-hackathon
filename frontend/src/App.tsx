import { Box, NavLink, Paper, Stack, Text, UnstyledButton } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { SeriesBoardView } from './board/SeriesBoardView'
import { MethodView } from './method/MethodView'
import { PlanView } from './plan/PlanView'
import { ScoutView } from './scout/ScoutView'
import { BoardIcon, LogoMark, MethodIcon, PlanIcon, ScoutIcon } from './shell/icons'
import { SeriesProvider } from './series/SeriesContext'
import { tokens } from './theme'

// Riot's "Legal Jibber Jabber" policy asks fan projects that use its assets (here, Data Dragon icons) for this notice.
export const RIOT_NOTICE =
  'Fearless Series Planner was created under Riot Games\' "Legal Jibber Jabber" policy using assets owned by ' +
  'Riot Games. Riot Games does not endorse or sponsor this project.'

type Page = 'scout' | 'plan' | 'board' | 'method'

const NAV: { group: string; items: { page: Page; label: string; icon: ReactNode }[] }[] = [
  {
    group: 'Prepare',
    items: [
      { page: 'scout', label: 'Scout', icon: <ScoutIcon /> },
      { page: 'plan', label: 'Plan', icon: <PlanIcon /> },
    ],
  },
  { group: 'During the series', items: [{ page: 'board', label: 'Series board', icon: <BoardIcon /> }] },
  { group: 'About', items: [{ page: 'method', label: 'Method', icon: <MethodIcon /> }] },
]

/** The console shell: grouped navigation on the canvas, the current page in a panel. */
export default function App() {
  const [page, setPage] = useState<Page>('scout')
  return (
    <SeriesProvider>
      <Box style={{ display: 'flex', flexWrap: 'wrap', minHeight: '100vh', background: tokens.canvas }}>
        <Box component="aside" p={12} style={{ flex: '1 1 232px', maxWidth: 232, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <UnstyledButton onClick={() => setPage('scout')} px={8} py={6} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <LogoMark />
            <Text fw={600}>Fearless Series Planner</Text>
          </UnstyledButton>
          <Stack component="nav" aria-label="Main" gap="md">
            {NAV.map((section) => (
              <div key={section.group}>
                <Text c="dimmed" fz="xs" lh="xs" px={8} pb={4}>
                  {section.group}
                </Text>
                {section.items.map((item) => (
                  <NavLink
                    key={item.page}
                    component="button"
                    label={item.label}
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
          <Text c="dimmed" fz="xs" lh="xs" px={8} mt="auto">
            Data: GRID match data from your own clone
          </Text>
        </Box>
        <Box component="main" style={{ flex: '999 1 560px', minWidth: 0, padding: '8px 8px 8px 0' }}>
          <Paper
            withBorder
            radius="lg"
            bg={tokens.panel}
            px={32}
            py={24}
            mih="calc(100vh - 16px)"
            style={{ display: 'flex', flexDirection: 'column', gap: 24, borderColor: tokens.border }}
          >
            {page === 'scout' ? (
              <ScoutView />
            ) : page === 'plan' ? (
              <PlanView />
            ) : page === 'board' ? (
              <SeriesBoardView onOpenPlan={() => setPage('plan')} />
            ) : (
              <MethodView />
            )}
            <Text c="dimmed" fz="xs" lh="xs" mt="auto">
              {RIOT_NOTICE}
            </Text>
          </Paper>
        </Box>
      </Box>
    </SeriesProvider>
  )
}
