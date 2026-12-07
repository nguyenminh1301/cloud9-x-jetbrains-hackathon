import { Alert, Box, Group, Text, Title } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/client'
import { useBans, useEarlyGame, useMacro, usePool, useTendencies } from '../api/hooks'
import type { Role, ScoutFilters, TeamOut } from '../api/types'
import { useChampionName } from '../champions/localNames'
import { formatPercent } from '../i18n/format'
import { ChipsSkeleton, MapTempoSkeleton, RolePoolsSkeleton } from '../shell/skeletons'
import { TeamAvatar } from '../shell/TeamAvatar'
import { tokens } from '../theme'
import { DraftTendencies, DraftTendenciesLoading } from './DraftTendencies'
import { EarlyGame, EarlyGameLoading } from './EarlyGame'
import { MapTempo } from './MapTempo'
import { RolePool } from './RolePool'

const BANS_SHOWN = 8

export function ErrorHint({ error }: { error: unknown }) {
  const { t } = useTranslation()
  const message =
    error instanceof ApiError
      ? error.status === 0
        ? t('common.errors.unreachable')
        : error.status === 503
          ? t('common.errors.databaseMissing')
          : t('common.errors.status', { status: error.status, message: error.message })
      : String(error)
  return (
    <Alert color="red" variant="outline" title={t('common.errors.title')} role="alert">
      {message}
    </Alert>
  )
}

interface TeamColumnProps {
  team: TeamOut
  filters: ScoutFilters
  roles: Role[]
  color: string
}

/** Everything the scout view shows about one team: role pools, main players and bans aimed at them. */
export function TeamColumn({ team, filters, roles, color }: TeamColumnProps) {
  const { t } = useTranslation()
  const championName = useChampionName()
  const pool = usePool(team.team_id, filters)
  const bans = useBans(team.team_id, filters)
  const macro = useMacro(team.team_id, filters)
  const tendencies = useTendencies(team.team_id, filters)
  const earlyGame = useEarlyGame(team.team_id, filters)
  const games = pool.data ? pool.data.roles.top.reduce((sum, c) => sum + c.games, 0) : null
  const against = (bans.data ?? []).filter((b) => b.ban_rate_against_team > 0).slice(0, BANS_SHOWN)
  return (
    <Box style={{ border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden', alignSelf: 'start' }}>
      <Group gap={8} px={16} py={12} bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }}>
        <TeamAvatar name={team.name} league={team.league} ring={color} decorative />
        <Title order={2} fz={16} lh="24px">
          {team.name}
        </Title>
        <Text c="dimmed" fz="xs" ml="auto">
          {team.league ?? t('scout.unknownLeague')}
          {games !== null && ` · ${t('scout.gamesInWindow', { games })}`}
        </Text>
      </Group>
      {pool.isError && (
        <Box p={16}>
          <ErrorHint error={pool.error} />
        </Box>
      )}
      {pool.isPending && <RolePoolsSkeleton roles={roles.length} />}
      {pool.data &&
        roles.map((role) => (
          <RolePool
            key={role}
            teamName={team.name}
            role={role}
            champions={pool.data.roles[role] ?? []}
            players={pool.data.players[role] ?? []}
            asOf={pool.data.as_of}
            color={color}
          />
        ))}
      {macro.isError && (
        <Box p={16}>
          <ErrorHint error={macro.error} />
        </Box>
      )}
      {macro.isPending && <MapTempoSkeleton label={t('scout.tempo.section', { team: team.name })} />}
      {macro.data && <MapTempo teamName={team.name} macro={macro.data} />}
      {tendencies.isError && (
        <Box p={16}>
          <ErrorHint error={tendencies.error} />
        </Box>
      )}
      {tendencies.isPending && <DraftTendenciesLoading teamName={team.name} />}
      {tendencies.data && <DraftTendencies teamName={team.name} tendencies={tendencies.data} />}
      {earlyGame.isError && (
        <Box p={16}>
          <ErrorHint error={earlyGame.error} />
        </Box>
      )}
      {earlyGame.isPending && <EarlyGameLoading teamName={team.name} />}
      {earlyGame.data && <EarlyGame teamName={team.name} earlyGame={earlyGame.data} />}
      <Box px={16} py={12}>
        <Text fw={600} mb={8}>
          {t('scout.mostBanned')}
        </Text>
        {bans.isPending && <ChipsSkeleton />}
        {bans.data && against.length === 0 && (
          <Text c="dimmed" fz="sm">
            {t('scout.noBans')}
          </Text>
        )}
        {against.length > 0 && (
          <Box component="ul" aria-label={t('scout.mostBannedList', { team: team.name })} m={0} p={0} style={{ listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {against.map((b) => (
              <Box
                component="li"
                key={b.champion_id}
                px={10}
                h={24}
                fz="xs"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 9999, border: `1px solid ${tokens.border}` }}
              >
                {championName(b.champion_name)}
                <Text span c="dimmed" fz="xs" style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {formatPercent(b.ban_rate_against_team)}
                </Text>
              </Box>
            ))}
          </Box>
        )}
      </Box>
    </Box>
  )
}
