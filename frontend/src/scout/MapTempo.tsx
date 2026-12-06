import { Box, Table, Text } from '@mantine/core'
import type { TFunction } from 'i18next'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { RateOut, SideOut, TeamMacroOut } from '../api/types'
import { ChampionIcon } from '../champions/ChampionIcon'
import { useChampionName } from '../champions/localNames'
import { formatPercent } from '../i18n/format'
import { tokens } from '../theme'
import { clock } from './format'

/** The fewest games a champion needs to appear in the by-champion table. */
const MIN_CHAMPION_GAMES = 3

const MISSING = '–'
const numeric = { fontVariantNumeric: 'tabular-nums' } as const

function Rate({ rate }: { rate: RateOut }) {
  const { t } = useTranslation()
  if (rate.rate === null) return <>{MISSING}</>
  return (
    <>
      {formatPercent(rate.rate)}
      <Text span c="dimmed" fz="xs" ml={6}>
        {t('common.rateOf', { taken: rate.taken, games: rate.games })}
      </Text>
    </>
  )
}

function sideRecord(side: SideOut): string {
  if (side.win_rate === null) return MISSING
  return `${formatPercent(side.win_rate)} (${side.wins}–${side.games - side.wins})`
}

const timeOrMissing = (seconds: number | null) => (seconds === null ? MISSING : clock(seconds))

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Table.Tr>
      <Table.Th scope="row" fw={400} px={0} c="dimmed">
        {label}
      </Table.Th>
      <Table.Td ta="right" px={0} style={numeric}>
        {children}
      </Table.Td>
    </Table.Tr>
  )
}

interface MapTempoProps {
  teamName: string
  macro: TeamMacroOut
  /** A layout without the box padding and divider, for the printed dossier. */
  compact?: boolean
}

/** How a team plays the early map: who takes the first objectives and towers, and its record on each side. */
export function MapTempo({ teamName, macro, compact = false }: MapTempoProps) {
  const { t } = useTranslation()
  const championName = useChampionName()
  return (
    <Box
      component="section"
      aria-label={t('scout.tempo.section', { team: teamName })}
      data-compact={compact ? 'true' : undefined}
      px={compact ? 0 : 16}
      py={compact ? 0 : 12}
      style={compact ? undefined : { borderBottom: `1px solid ${tokens.borderMuted}` }}
    >
      <Text fw={600} mb={4} className="dossier-box-title">
        {t('scout.tempo.title')}
      </Text>
      {macro.games === 0 ? (
        <Text c="dimmed" fz="sm">
          {t('common.noGames')}
        </Text>
      ) : (
        <>
          <Table className="tempo-rows" verticalSpacing={4} fz="sm" withRowBorders style={{ '--table-border-color': tokens.borderMuted }}>
            <Table.Tbody>
              <Row label={t('scout.tempo.firstGrubs')}><Rate rate={macro.first_grubs} /></Row>
              <Row label={t('scout.tempo.firstDrake')}><Rate rate={macro.first_drake} /></Row>
              <Row label={t('scout.tempo.riftHerald')}><Rate rate={macro.first_herald} /></Row>
              <Row label={t('scout.tempo.firstTower')}><Rate rate={macro.first_tower} /></Row>
              <Row label={t('scout.tempo.firstTowerAt')}>{timeOrMissing(macro.first_tower_time_s)}</Row>
              <Row label={t('scout.tempo.firstDrakeAt')}>{timeOrMissing(macro.first_drake_time_s)}</Row>
              <Row label={t('scout.tempo.blueSide')}>{sideRecord(macro.blue)}</Row>
              <Row label={t('scout.tempo.redSide')}>{sideRecord(macro.red)}</Row>
            </Table.Tbody>
          </Table>
          <Text fw={600} fz="sm" mt={12} mb={4}>
            {t('scout.tempo.byChampion')}
          </Text>
          {macro.champions.length === 0 ? (
            <Text c="dimmed" fz="sm">
              {t('scout.tempo.noChampion', { games: MIN_CHAMPION_GAMES })}
            </Text>
          ) : (
            <Table
              className="tempo-champions"
              aria-label={t('scout.tempo.byChampionTable', { team: teamName })}
              verticalSpacing={6}
              horizontalSpacing={8}
              fz="sm"
              withRowBorders
              style={{ '--table-border-color': tokens.borderMuted }}
            >
              <Table.Thead>
                <Table.Tr c="dimmed" fz="xs">
                  <Table.Th fw={500} px={0}>{t('common.champion')}</Table.Th>
                  <Table.Th fw={500} ta="right">{t('common.games')}</Table.Th>
                  <Table.Th fw={500} ta="right">{t('scout.tempo.firstGrubs')}</Table.Th>
                  <Table.Th fw={500} ta="right">{t('scout.tempo.firstDrake')}</Table.Th>
                  <Table.Th fw={500} ta="right" px={0}>{t('scout.tempo.riftHerald')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {macro.champions.map((c) => (
                  <Table.Tr key={c.champion_id}>
                    <Table.Td px={0}>
                      <Box style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <ChampionIcon name={c.champion_name} size={24} />
                        <Text fz="sm">{championName(c.champion_name)}</Text>
                      </Box>
                    </Table.Td>
                    <Table.Td ta="right" style={numeric}>{c.games}</Table.Td>
                    <Table.Td ta="right" style={numeric}><ChampionRate rate={c.first_grubs} t={t} /></Table.Td>
                    <Table.Td ta="right" style={numeric}><ChampionRate rate={c.first_drake} t={t} /></Table.Td>
                    <Table.Td ta="right" px={0} style={numeric}><ChampionRate rate={c.first_herald} t={t} /></Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
        </>
      )}
    </Box>
  )
}

/** A per-champion rate; the counts behind it are in the tooltip text. */
function ChampionRate({ rate, t }: { rate: RateOut; t: TFunction }) {
  if (rate.rate === null) return <>{MISSING}</>
  return <span title={t('common.rateOf', { taken: rate.taken, games: rate.games })}>{formatPercent(rate.rate)}</span>
}
