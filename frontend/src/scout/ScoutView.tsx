import { Box, Group, MultiSelect, SegmentedControl, Select, SimpleGrid, Skeleton, Text, TextInput } from '@mantine/core'
import { useEffect, useMemo, useState } from 'react'
import { useMeta, useTeams } from '../api/hooks'
import { ROLES } from '../api/types'
import type { Role, ScoutFilters, TeamOut } from '../api/types'
import { useSeries } from '../series/SeriesContext'
import { PageHeader } from '../shell/PageHeader'
import { ShieldIcon } from '../shell/icons'
import { tokens } from '../theme'
import { roleTitle } from './format'
import { ErrorHint, TeamColumn } from './TeamColumn'

const DEFAULT_TEAM = 'Cloud9 Kia'
const ALL_ROLES = 'all'
const today = () => new Date().toISOString().slice(0, 10)

function defaultTeam(teams: TeamOut[]): string | null {
  const preferred = teams.find((t) => t.name === DEFAULT_TEAM)
  if (preferred) return preferred.team_id
  const sorted = [...teams].sort((a, b) => a.name.localeCompare(b.name))
  return sorted[0]?.team_id ?? null
}

function AsOfLabel() {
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
      Only games before the as-of date
    </Group>
  )
}

/** Spec F-3: both teams' pools by role, with what gets banned against them, under shared filters. */
export function ScoutView() {
  const teams = useTeams()
  const meta = useMeta()
  const { ours, setOurs, opponent, setOpponent } = useSeries()
  const [leagues, setLeagues] = useState<string[]>([])
  const [patches, setPatches] = useState<string[]>([])
  const [since, setSince] = useState('')
  const [asOf, setAsOf] = useState(today())
  const [roleFilter, setRoleFilter] = useState<string>(ALL_ROLES)

  useEffect(() => {
    if (ours === null && teams.data) setOurs(defaultTeam(teams.data))
  }, [ours, setOurs, teams.data])

  const filters: ScoutFilters = useMemo(
    () => ({ asOf: asOf || today(), since: since || null, leagues, patches }),
    [asOf, since, leagues, patches],
  )
  const options = useMemo(
    () =>
      [...(teams.data ?? [])]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((t) => ({ value: t.team_id, label: t.league ? `${t.name} · ${t.league}` : t.name })),
    [teams.data],
  )
  const roles: Role[] = roleFilter === ALL_ROLES ? ROLES : [roleFilter as Role]
  const byId = (id: string | null) => teams.data?.find((t) => t.team_id === id) ?? null
  const ourTeam = byId(ours)
  const theirTeam = byId(opponent)

  return (
    <>
      <PageHeader title="Scout" subtitle="Both teams' champion pools by role, and what gets banned against them." right={<AsOfLabel />} />
      {teams.isError ? (
        <ErrorHint error={teams.error} />
      ) : (
        <>
          <Group align="flex-end" gap="sm" wrap="wrap">
            <Select label="Our team" data={options.filter((o) => o.value !== opponent)} value={ours} onChange={setOurs} searchable w={200} />
            <Select label="Opponent" placeholder="Pick an opponent" data={options.filter((o) => o.value !== ours)} value={opponent} onChange={setOpponent} searchable clearable w={200} />
            <MultiSelect label="Leagues" placeholder="All leagues" data={meta.data?.leagues ?? []} value={leagues} onChange={setLeagues} clearable w={170} />
            <MultiSelect label="Patches" placeholder="All patches" data={meta.data?.patches ?? []} value={patches} onChange={setPatches} searchable clearable w={150} />
            <TextInput label="Since" type="date" value={since} onChange={(e) => setSince(e.currentTarget.value)} w={140} />
            <TextInput label="As of" type="date" value={asOf} onChange={(e) => setAsOf(e.currentTarget.value)} w={140} />
            <SegmentedControl
              ml="auto"
              aria-label="Role"
              value={roleFilter}
              onChange={setRoleFilter}
              data={[{ value: ALL_ROLES, label: 'All roles' }, ...ROLES.map((r) => ({ value: r, label: roleTitle(r) }))]}
            />
          </Group>
          {teams.isPending ? (
            <Skeleton height={400} />
          ) : (
            <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
              {ourTeam ? <TeamColumn team={ourTeam} filters={filters} roles={roles} color={tokens.ours} /> : <Text c="dimmed">Pick our team</Text>}
              {theirTeam ? (
                <TeamColumn team={theirTeam} filters={filters} roles={roles} color={tokens.theirs} />
              ) : (
                <Box p="xl" style={{ border: `1px dashed ${tokens.border}`, borderRadius: 6, alignSelf: 'start' }}>
                  <Text c="dimmed">Pick an opponent to compare pools side by side.</Text>
                </Box>
              )}
            </SimpleGrid>
          )}
        </>
      )}
    </>
  )
}
