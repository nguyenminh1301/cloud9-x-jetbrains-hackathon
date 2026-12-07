import { Box, Group, Table, Text, VisuallyHidden } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { ROLES } from '../api/types'
import type { GameOutlookOut } from '../api/types'
import { formatPercent } from '../i18n/format'
import { roleInline } from '../scout/format'
import { Explainer } from '../shell/Explainer'
import { tokens } from '../theme'

// A role is running dry once it has lost more than half the comfort it has in the next game.
const DRY_SHARE = 0.5

/** Comfort each role keeps in each game if the series goes on: the core of the series plan (spec F-7). */
export function ComfortMatrix({ games, selected }: { games: GameOutlookOut[]; selected: number }) {
  const { t } = useTranslation()
  const value = (game: GameOutlookOut, side: 'us' | 'them', role: string) =>
    game.rows.find((r) => r.side === side && r.role === role)?.avail ?? null
  const rows = (['us', 'them'] as const).flatMap((side) => ROLES.map((role) => ({ side, role })))
  return (
    <Box style={{ border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden', flex: '999 1 520px', minWidth: 0 }}>
      <Group gap={8} px={16} py={12} bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }}>
        <Text fw={600}>{t('plan.matrix.title')}</Text>
      </Group>
      <Box px={16} pb={12}>
        <Table.ScrollContainer minWidth={480}>
          <Table aria-label={t('plan.matrix.table')} verticalSpacing={6} style={{ '--table-border-color': tokens.borderMuted }}>
            <Table.Thead>
              <Table.Tr c="dimmed" fz="xs">
                <Table.Th fw={500} px={0}>{t('plan.matrix.role')}</Table.Th>
                {games.map((g) => (
                  <Table.Th
                    key={g.game_number}
                    fw={g.game_number === selected ? 700 : 500}
                    bg={g.game_number === selected ? tokens.selected : undefined}
                    data-selected={g.game_number === selected ? 'true' : undefined}
                    style={g.game_number === selected ? { borderTop: `2px solid ${tokens.borderEmphasis}` } : undefined}
                  >{t('plan.series.game', { n: g.game_number })}</Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map(({ side, role }) => {
                const color = side === 'us' ? tokens.ours : tokens.theirs
                const label = t(side === 'us' ? 'plan.matrix.ourRole' : 'plan.matrix.theirRole', { role: roleInline(role, t) })
                return (
                  <Table.Tr key={`${side}-${role}`} aria-label={label}>
                    <Table.Th scope="row" fw={400} px={0} style={{ whiteSpace: 'nowrap' }}>
                      <Box component="span" aria-hidden display="inline-block" w={8} h={8} mr={8} style={{ borderRadius: 2, background: color }} />
                      {label}
                    </Table.Th>
                    {games.map((g) => {
                      const v = value(g, side, role)
                      const start = value(games[0], side, role)
                      if (v === null) {
                        return (
                          <Table.Td key={g.game_number} c="dimmed" aria-label={t('plan.matrix.noData')}>
                            –
                          </Table.Td>
                        )
                      }
                      const low = start !== null && start > 0 && v < start * DRY_SHARE
                      return (
                        <Table.Td
                          key={g.game_number}
                          miw={110}
                          bg={g.game_number === selected ? tokens.selected : undefined}
                          data-selected={g.game_number === selected ? 'true' : undefined}
                        >
                          <Group gap={8} wrap="nowrap">
                            <Box style={{ flex: 1, height: 6, borderRadius: 3, background: tokens.track }}>
                              <Box style={{ width: `${Math.round(v * 100)}%`, height: 6, borderRadius: 3, background: color }} />
                            </Box>
                            <Text
                              fz="xs"
                              w={34}
                              ta="right"
                              c={low ? tokens.danger : 'dimmed'}
                              data-low={low ? 'true' : 'false'}
                              style={{ fontVariantNumeric: 'tabular-nums' }}
                            >
                              {formatPercent(v)}
                              {low && <VisuallyHidden>{t('plan.matrix.runningLow')}</VisuallyHidden>}
                            </Text>
                          </Group>
                        </Table.Td>
                      )
                    })}
                  </Table.Tr>
                )
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        <Explainer title={t('plan.matrix.noteTitle')}>{t('plan.matrix.note')}</Explainer>
      </Box>
    </Box>
  )
}
