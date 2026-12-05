import { Box, Table, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import type { RateOut, SideOut, TeamMacroOut } from '../api/types'
import { ChampionIcon } from '../champions/ChampionIcon'
import { tokens } from '../theme'
import { clock, percent } from './format'

const MISSING = '–'
const numeric = { fontVariantNumeric: 'tabular-nums' } as const

function Rate({ rate }: { rate: RateOut }) {
  if (rate.rate === null) return <>{MISSING}</>
  return (
    <>
      {percent(rate.rate)}
      <Text span c="dimmed" fz="xs" ml={6}>
        {rate.taken} of {rate.games}
      </Text>
    </>
  )
}

function sideRecord(side: SideOut): string {
  if (side.win_rate === null) return MISSING
  return `${percent(side.win_rate)} (${side.wins}–${side.games - side.wins})`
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
}

/** How a team plays the early map: who takes the first objectives and towers, and its record on each side. */
export function MapTempo({ teamName, macro }: MapTempoProps) {
  return (
    <Box component="section" aria-label={`${teamName} map tempo`} px={16} py={12} style={{ borderBottom: `1px solid ${tokens.borderMuted}` }}>
      <Text fw={600} mb={4}>
        Map tempo
      </Text>
      {macro.games === 0 ? (
        <Text c="dimmed" fz="sm">
          No games in this window
        </Text>
      ) : (
        <>
          <Table verticalSpacing={4} fz="sm" withRowBorders style={{ '--table-border-color': tokens.borderMuted }}>
            <Table.Tbody>
              <Row label="First grubs"><Rate rate={macro.first_grubs} /></Row>
              <Row label="First drake"><Rate rate={macro.first_drake} /></Row>
              <Row label="Rift Herald"><Rate rate={macro.first_herald} /></Row>
              <Row label="First tower"><Rate rate={macro.first_tower} /></Row>
              <Row label="First tower at">{timeOrMissing(macro.first_tower_time_s)}</Row>
              <Row label="First drake at">{timeOrMissing(macro.first_drake_time_s)}</Row>
              <Row label="Blue side">{sideRecord(macro.blue)}</Row>
              <Row label="Red side">{sideRecord(macro.red)}</Row>
            </Table.Tbody>
          </Table>
          <Text fw={600} fz="sm" mt={12} mb={4}>
            By champion
          </Text>
          {macro.champions.length === 0 ? (
            <Text c="dimmed" fz="sm">
              No champion played in 3 or more games
            </Text>
          ) : (
            <Table
              aria-label={`${teamName} map tempo by champion`}
              verticalSpacing={6}
              horizontalSpacing={8}
              fz="sm"
              withRowBorders
              style={{ '--table-border-color': tokens.borderMuted }}
            >
              <Table.Thead>
                <Table.Tr c="dimmed" fz="xs">
                  <Table.Th fw={500} px={0}>Champion</Table.Th>
                  <Table.Th fw={500} ta="right">Games</Table.Th>
                  <Table.Th fw={500} ta="right">First grubs</Table.Th>
                  <Table.Th fw={500} ta="right">First drake</Table.Th>
                  <Table.Th fw={500} ta="right" px={0}>Rift Herald</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {macro.champions.map((c) => (
                  <Table.Tr key={c.champion_id}>
                    <Table.Td px={0}>
                      <Box style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <ChampionIcon name={c.champion_name} size={24} />
                        <Text fz="sm">{c.champion_name}</Text>
                      </Box>
                    </Table.Td>
                    <Table.Td ta="right" style={numeric}>{c.games}</Table.Td>
                    <Table.Td ta="right" style={numeric}><ChampionRate rate={c.first_grubs} /></Table.Td>
                    <Table.Td ta="right" style={numeric}><ChampionRate rate={c.first_drake} /></Table.Td>
                    <Table.Td ta="right" px={0} style={numeric}><ChampionRate rate={c.first_herald} /></Table.Td>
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
function ChampionRate({ rate }: { rate: RateOut }) {
  if (rate.rate === null) return <>{MISSING}</>
  return <span title={`${rate.taken} of ${rate.games}`}>{percent(rate.rate)}</span>
}
