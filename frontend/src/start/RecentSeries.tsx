import { Box, Button, Group, Table, Text, VisuallyHidden } from '@mantine/core'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { SeriesSummaryOut } from '../api/types'
import { formatDate } from '../i18n/format'
import { tokens } from '../theme'

const Square = ({ color }: { color: string }) => (
  <Box component="span" aria-hidden="true" w={8} h={8} style={{ display: 'inline-block', background: color, borderRadius: 2, flex: 'none' }} />
)

/** The newest series with a Replay button on each row; clicking anywhere on the row does the same for pointer users. */
export function RecentSeries({ series, onReplay }: { series: SeriesSummaryOut[]; onReplay: (seriesId: string) => void }) {
  const { t } = useTranslation()
  return (
    <Box component="section" aria-label={t('start.recent.title')} style={{ border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden' }}>
      <Group justify="space-between" px={16} py={10} bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }}>
        <Text fw={600} fz="sm">
          {t('start.recent.title')}
        </Text>
        <Text c="dimmed" fz="xs">
          {t('start.recent.note')}
        </Text>
      </Group>
      <Table.ScrollContainer minWidth={520}>
        <Table verticalSpacing={6}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('start.recent.series')}</Table.Th>
              <Table.Th>{t('start.recent.league')}</Table.Th>
              <Table.Th>{t('start.recent.date')}</Table.Th>
              <Table.Th>{t('start.recent.score')}</Table.Th>
              <Table.Th>
                <VisuallyHidden>{t('start.recent.actions')}</VisuallyHidden>
              </Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {series.map((s) => (
              <Table.Tr key={s.series_id} data-clickable className="recent-series-row" onClick={() => onReplay(s.series_id)}>
                <Table.Td>
                  <Group gap={6} wrap="nowrap">
                    <Square color={tokens.ours} />
                    <Text span fz="sm">
                      {s.team_a_name}
                    </Text>
                    <Text span c="dimmed" fz="sm">
                      {t('common.vs')}
                    </Text>
                    <Square color={tokens.theirs} />
                    <Text span fz="sm">
                      {s.team_b_name}
                    </Text>
                  </Group>
                </Table.Td>
                <Table.Td>{s.league ?? t('scout.unknownLeague')}</Table.Td>
                <Table.Td>{formatDate(s.started_at)}</Table.Td>
                <Table.Td>{t('start.recent.scoreValue', { a: s.wins_a, b: s.wins_b })}</Table.Td>
                <Table.Td>
                  <Group gap={8} justify="flex-end" wrap="nowrap">
                    <Button
                      variant="default"
                      size="compact-sm"
                      aria-label={t('start.recent.replayLabel', { blue: s.team_a_name, orange: s.team_b_name })}
                      onClick={(event) => {
                        event.stopPropagation()
                        onReplay(s.series_id)
                      }}
                    >
                      {t('start.recent.replay')}
                    </Button>
                    <ChevronRight size={16} strokeWidth={2} aria-hidden="true" color={tokens.muted} />
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Box>
  )
}
