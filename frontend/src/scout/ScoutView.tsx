import { Box, Button, Group, MultiSelect, SegmentedControl, Select, SimpleGrid, Skeleton, Text, TextInput } from '@mantine/core'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMeta, useTeams } from '../api/hooks'
import { ROLES } from '../api/types'
import type { Role, TeamOut } from '../api/types'
import { NextStep } from '../guide/NextStep'
import { useSeries } from '../series/SeriesContext'
import { DEFAULT_TEAM } from '../start/featured'
import { focusNextPageHeading } from '../shell/arrival'
import { PageHeader } from '../shell/PageHeader'
import { ShieldIcon } from '../shell/icons'
import { useRoute } from '../shell/router'
import { tokens } from '../theme'
import { roleTitle } from './format'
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
  const meta = useMeta()
  const { ours, setOurs, opponent, setOpponent, restored, liveOurs } = useSeries()
  const { leagues, setLeagues, patches, setPatches, since, setSince, asOf, setAsOf, filters } = useScoutFilters()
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

  const options = useMemo(
    () =>
      [...(teams.data ?? [])]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((team) => ({ value: team.team_id, label: team.league ? `${team.name} · ${team.league}` : team.name })),
    [teams.data],
  )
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
            <Select label={t('scout.ourTeam')} data={options.filter((o) => o.value !== opponent)} value={ours} onChange={setOurs} searchable selectFirstOptionOnChange w={200} />
            <Select label={t('scout.opponent')} placeholder={t('scout.pickOpponentPlaceholder')} data={options.filter((o) => o.value === opponent || (o.value !== ours && o.value !== liveOurs))} value={opponent} onChange={setOpponent} searchable selectFirstOptionOnChange clearable w={200} />
            <MultiSelect label={t('scout.leagues')} placeholder={t('scout.allLeagues')} data={meta.data?.leagues ?? []} value={leagues} onChange={setLeagues} clearable w={170} />
            <MultiSelect label={t('scout.patches')} placeholder={t('scout.allPatches')} data={meta.data?.patches ?? []} value={patches} onChange={setPatches} searchable clearable w={150} />
            <TextInput label={t('scout.since')} type="date" value={since} onChange={(e) => setSince(e.currentTarget.value)} w={140} />
            <TextInput label={t('scout.asOf')} type="date" value={asOf} onChange={(e) => setAsOf(e.currentTarget.value)} w={140} />
            <SegmentedControl
              ml="auto"
              aria-label={t('scout.role')}
              value={roleFilter}
              onChange={setRoleFilter}
              data={[{ value: ALL_ROLES, label: t('scout.allRoles') }, ...ROLES.map((r) => ({ value: r, label: roleTitle(r, t) }))]}
            />
          </Group>
          {teams.isPending ? (
            <Skeleton height={400} />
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
