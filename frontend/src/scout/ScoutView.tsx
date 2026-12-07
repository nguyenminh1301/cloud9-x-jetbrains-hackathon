import { Box, Button, Group, SimpleGrid, Tabs, Text, UnstyledButton } from '@mantine/core'
import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTeams } from '../api/hooks'
import { ROLES } from '../api/types'
import type { Role, TeamOut } from '../api/types'
import { NextStep } from '../guide/NextStep'
import { useSeries } from '../series/SeriesContext'
import { DEFAULT_TEAM } from '../start/featured'
import { focusNextPageHeading } from '../shell/arrival'
import { PageHeader } from '../shell/PageHeader'
import { ShieldIcon } from '../shell/icons'
import { useRoute } from '../shell/router'
import { TeamPicker } from '../shell/TeamPicker'
import { TeamColumnSkeleton } from '../shell/skeletons'
import { tokens } from '../theme'
import { roleTitle } from './format'
import { DateRangeFilter } from './DateRangeFilter'
import { LeagueFilter } from './LeagueFilter'
import { PatchFilter } from './PatchFilter'
import { useScoutFilters } from './ScoutFiltersContext'
import { ErrorHint, TeamColumn } from './TeamColumn'

const ALL_ROLES = 'all'

function defaultTeam(teams: TeamOut[]): string | null {
  const preferred = teams.find((t) => t.name === DEFAULT_TEAM)
  if (preferred) return preferred.team_id
  const sorted = [...teams].sort((a, b) => a.name.localeCompare(b.name))
  return sorted[0]?.team_id ?? null
}

function AsOfLabel() {
  const { t } = useTranslation()
  return (
    <Group
      gap={6}
      h={24}
      px={10}
      fz="xs"
      c={tokens.success}
      style={{ borderRadius: 9999, border: `1px solid ${tokens.successEdge}` }}
    >
      <ShieldIcon />
      {t('scout.asOfNote')}
    </Group>
  )
}

/** Spec F-3: both teams' pools by role, with what gets banned against them, under shared filters. */
export function ScoutView() {
  const { t } = useTranslation()
  const teams = useTeams()
  const { ours, setOurs, opponent, setOpponent, restored, liveOurs } = useSeries()
  const { filters, activeCount, reset } = useScoutFilters()
  const [, setPage] = useRoute()
  // The button disappears with this page, so the dossier takes keyboard focus on its heading.
  const openDossier = () => {
    focusNextPageHeading()
    setPage('dossier')
  }
  const [roleFilter, setRoleFilter] = useState<string>(ALL_ROLES)

  useEffect(() => {
    if (ours === null && teams.data && !restored) setOurs(defaultTeam(teams.data))
  }, [ours, setOurs, teams.data, restored])

  const allTeams = teams.data ?? []
  const roles: Role[] = roleFilter === ALL_ROLES ? ROLES : [roleFilter as Role]
  const byId = (id: string | null) => teams.data?.find((team) => team.team_id === id) ?? null
  const ourTeam = byId(ours)
  const theirTeam = byId(opponent)

  return (
    <>
      <PageHeader
        title={t('scout.title')}
        subtitle={t('scout.subtitle')}
        right={
          <>
            <span title={!ours || !opponent ? t('dossier.needTeams') : undefined}>
              <Button variant="default" disabled={!ours || !opponent} onClick={openDossier}>
                {t('dossier.open')}
              </Button>
            </span>
            <AsOfLabel />
          </>
        }
      />
      {teams.isError ? (
        <ErrorHint error={teams.error} />
      ) : (
        <>
          <Group align="flex-end" gap="sm" wrap="wrap">
            <TeamPicker label={t('scout.ourTeam')} teams={allTeams.filter((o) => o.team_id !== opponent)} value={ours} onChange={setOurs} ring={tokens.ours} w={220} />
            <Text c="dimmed" fz="sm" lh="32px">
              {t('common.vs')}
            </Text>
            <TeamPicker
              label={t('scout.opponent')}
              placeholder={t('scout.pickOpponentPlaceholder')}
              teams={allTeams.filter((o) => o.team_id === opponent || (o.team_id !== ours && o.team_id !== liveOurs))}
              value={opponent}
              onChange={setOpponent}
              ring={tokens.theirs}
              clearable
              w={220}
            />
          </Group>
          <Tabs className="role-tabs" value={roleFilter} onChange={(value) => setRoleFilter(value ?? ALL_ROLES)} activateTabWithKeyboard>
            <Tabs.List aria-label={t('scout.role')}>
              {[{ value: ALL_ROLES, label: t('scout.allRoles') }, ...ROLES.map((r) => ({ value: r, label: roleTitle(r, t) }))].map((tab) => (
                <Tabs.Tab key={tab.value} value={tab.value}>
                  {tab.label}
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </Tabs>
          <Group gap="xs" wrap="wrap" role="group" aria-label={t('scout.filtersLabel')}>
            <LeagueFilter />
            <PatchFilter />
            <DateRangeFilter />
            {activeCount > 0 && (
              <UnstyledButton ml="auto" fz="sm" c="dimmed" onClick={reset} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <X size={16} strokeWidth={2} aria-hidden="true" />
                {t('scout.clearFilters')}
              </UnstyledButton>
            )}
          </Group>
          {teams.isPending ? (
            <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
              <TeamColumnSkeleton roles={roles.length} />
              <TeamColumnSkeleton roles={roles.length} />
            </SimpleGrid>
          ) : (
            <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
              {ourTeam ? <TeamColumn team={ourTeam} filters={filters} roles={roles} color={tokens.ours} /> : <Text c="dimmed">{t('scout.pickOurTeam')}</Text>}
              {theirTeam ? (
                <TeamColumn team={theirTeam} filters={filters} roles={roles} color={tokens.theirs} />
              ) : (
                <Box p="xl" style={{ border: `1px dashed ${tokens.border}`, borderRadius: 6, alignSelf: 'start' }}>
                  <Text c="dimmed">{t('scout.pickOpponent')}</Text>
                </Box>
              )}
            </SimpleGrid>
          )}
          <NextStep page="scout" />
        </>
      )}
    </>
  )
}
