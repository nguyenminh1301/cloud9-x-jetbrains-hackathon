import { Box, Button, Group, Table, Text, Tooltip } from '@mantine/core'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ChampionComfortOut, Role, RolePlayerOut } from '../api/types'
import { ChampionIcon } from '../champions/ChampionIcon'
import { useChampionName } from '../champions/localNames'
import { formatPercent, percentValue } from '../i18n/format'
import { tokens } from '../theme'
import { daysAgo, roleInline, roleTitle } from './format'

const COLLAPSED_ROWS = 5

interface RolePoolProps {
  teamName: string
  role: Role
  champions: ChampionComfortOut[]
  players: RolePlayerOut[]
  asOf: string
  color: string
}

/** One role of a team: its main player and the champions they are comfortable on, most comfortable first. */
export function RolePool({ teamName, role, champions, players, asOf, color }: RolePoolProps) {
  const { t } = useTranslation()
  const championName = useChampionName()
  const [expanded, setExpanded] = useState(false)
  const shown = expanded ? champions : champions.slice(0, COLLAPSED_ROWS)
  const [main, ...others] = players
  return (
    <Box
      component="section"
      aria-label={t('scout.pool.section', { team: teamName, role: roleInline(role, t) })}
      px={16}
      py={12}
      style={{ borderBottom: `1px solid ${tokens.borderMuted}` }}
    >
      <Group gap={8} align="baseline" mb={4}>
        <Text fw={600}>{roleTitle(role, t)}</Text>
        {main && (
          <Tooltip label={others.map((p) => `${p.name} (${p.games})`).join(', ')} disabled={others.length === 0}>
            <Text c="dimmed" fz="xs">
              {main.name}
              {others.length > 0 && ` +${others.length}`}
            </Text>
          </Tooltip>
        )}
      </Group>
      {champions.length === 0 ? (
        <Text c="dimmed" fz="sm">
          {t('common.noGames')}
        </Text>
      ) : (
        <>
          <Table verticalSpacing={6} horizontalSpacing={8} fz="sm" withRowBorders style={{ '--table-border-color': tokens.borderMuted }}>
            <Table.Thead>
              <Table.Tr c="dimmed" fz="xs">
                <Table.Th fw={500} px={0}>{t('common.champion')}</Table.Th>
                <Table.Th fw={500} ta="right">{t('common.games')}</Table.Th>
                <Table.Th fw={500} ta="right">{t('scout.pool.winRate')}</Table.Th>
                <Table.Th fw={500} w="32%">{t('scout.pool.comfort')}</Table.Th>
                <Table.Th fw={500} ta="right" px={0}>{t('scout.pool.lastPlayed')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {shown.map((c) => (
                <Table.Tr key={c.champion_id}>
                  <Table.Td px={0}>
                    <Group gap={8} wrap="nowrap">
                      <ChampionIcon name={c.champion_name} size={24} />
                      <Text fz="sm">{championName(c.champion_name)}</Text>
                    </Group>
                  </Table.Td>
                  <Table.Td ta="right" style={{ fontVariantNumeric: 'tabular-nums' }}>{c.games}</Table.Td>
                  <Table.Td ta="right" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    <Tooltip label={t('scout.pool.rawRecord', { wins: c.wins, losses: c.games - c.wins, prior: formatPercent(0.5) })}>
                      <span>{formatPercent(c.win_rate_smoothed)}</span>
                    </Tooltip>
                  </Table.Td>
                  <Table.Td>
                    <Group gap={8} wrap="nowrap">
                      <Box
                        role="meter"
                        aria-label={t('scout.pool.comfortMeter', { value: formatPercent(c.comfort) })}
                        aria-valuenow={percentValue(c.comfort)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        style={{ flex: 1, height: 6, borderRadius: 3, background: tokens.track }}
                      >
                        <Box style={{ width: `${percentValue(c.comfort)}%`, height: 6, borderRadius: 3, background: color }} />
                      </Box>
                      <Text c="dimmed" fz="xs" w={32} ta="right" style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {formatPercent(c.comfort)}
                      </Text>
                    </Group>
                  </Table.Td>
                  <Table.Td ta="right" px={0}>
                    <Text c="dimmed" fz="xs">{daysAgo(c.last_played, asOf, t)}</Text>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          {champions.length > COLLAPSED_ROWS && (
            <Button variant="subtle" color="gray" size="compact-xs" mt={4} onClick={() => setExpanded((v) => !v)}>
              {expanded ? t('scout.pool.showFewer') : t('scout.pool.showAll', { total: champions.length })}
            </Button>
          )}
        </>
      )}
    </Box>
  )
}
