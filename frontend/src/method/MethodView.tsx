import { Alert, Box, Code, Group, SimpleGrid, Skeleton, Table, Text, Title } from '@mantine/core'
import { Trans, useTranslation } from 'react-i18next'
import { useEvaluation } from '../api/hooks'
import type { MetricsOut } from '../api/types'
import { formatNumber, formatPercent } from '../i18n/format'
import { ErrorHint } from '../scout/TeamColumn'
import { PageHeader } from '../shell/PageHeader'
import { tokens } from '../theme'

const pct = (value: number) => formatPercent(value, 1)
const ROWS: { key: 'pick' | 'ban' | 'all'; label: string }[] = [
  { key: 'pick', label: 'method.result.picks' },
  { key: 'ban', label: 'method.result.bans' },
  { key: 'all', label: 'method.result.all' },
]
const box = { border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden' } as const
const boxHeader = { borderBottom: `1px solid ${tokens.border}` } as const

const STEPS = ['comfort', 'next', 'simulation'] as const

// The settings the comfort explanation quotes; they match `ComfortParams` in backend/src/planner/profiles.py.
const COMFORT_SETTINGS = { days: 90, patchDiscount: 0.15, prior: 0.5 }

function Row({ label, model, baseline }: { label: string; model: MetricsOut; baseline: MetricsOut }) {
  return (
    <Table.Tr style={{ fontVariantNumeric: 'tabular-nums' }}>
      <Table.Th scope="row">{label}</Table.Th>
      <Table.Td ta="right">{formatNumber(model.steps)}</Table.Td>
      <Table.Td ta="right">{pct(model.top1)}</Table.Td>
      <Table.Td ta="right" fw={600} c={tokens.ours}>
        {pct(model.top5)}
      </Table.Td>
      <Table.Td ta="right" c="dimmed">{pct(baseline.top1)}</Table.Td>
      <Table.Td ta="right" c="dimmed">{pct(baseline.top5)}</Table.Td>
    </Table.Tr>
  )
}

/** How the numbers are made, and how well the next-action model does on games it never saw (spec F-5). */
export function MethodView() {
  const { t } = useTranslation()
  const evaluation = useEvaluation()
  const report = evaluation.data
  return (
    <>
      <PageHeader title={t('method.title')} subtitle={t('method.subtitle')} />
      <SimpleGrid cols={{ base: 1, md: 3 }} spacing="md">
        {STEPS.map((step) => (
          <Box key={step} p={16} style={box}>
            <Text c="dimmed" fz="xs">{t(`method.steps.${step}.tag`)}</Text>
            <Title order={2} fz={16} lh="24px" mt={4} mb={8}>{t(`method.steps.${step}.title`)}</Title>
            <Text c="dimmed">
              {t(`method.steps.${step}.body`, {
                days: COMFORT_SETTINGS.days,
                patchDiscount: formatPercent(COMFORT_SETTINGS.patchDiscount),
                prior: formatPercent(COMFORT_SETTINGS.prior),
              })}
            </Text>
          </Box>
        ))}
      </SimpleGrid>
      <Box component="section" aria-label={t('method.result.section')} style={box}>
        <Group gap={8} px={16} py={12} bg={tokens.boxHeader} style={boxHeader}>
          <Text fw={600}>{t('method.result.title')}</Text>
          {report && (
            <Text c="dimmed" fz="xs" ml="auto">
              {t('method.result.window', { cutoff: report.cutoff.slice(0, 10), games: report.test_games })}
            </Text>
          )}
        </Group>
        <Box p={16}>
          {evaluation.isPending && <Skeleton height={160} />}
          {evaluation.isError && <ErrorHint error={evaluation.error} />}
          {report === null && (
            <Alert color="yellow" variant="outline" title={t('method.result.noneTitle')}>
              <Trans i18nKey="method.result.noneHint" components={{ code: <Code /> }} />
            </Alert>
          )}
          {report && (
            <>
              <Group gap={32} mb={16} wrap="wrap">
                <div>
                  <Text fz={32} lh="48px" fw={600} c={tokens.ours}>{pct(report.model.all.top5)}</Text>
                  <Text c="dimmed">{t('method.result.modelTop5', { n: 5 })}</Text>
                </div>
                <div>
                  <Text fz={32} lh="48px" fw={600}>{pct(report.baseline.all.top5)}</Text>
                  <Text c="dimmed">{t('method.result.baselineTop5')}</Text>
                </div>
              </Group>
              <Table.ScrollContainer minWidth={560}>
                <Table aria-label={t('method.result.table')} style={{ '--table-border-color': tokens.borderMuted }}>
                  <Table.Thead bg={tokens.boxHeader}>
                    <Table.Tr c="dimmed" fz="xs">
                      <Table.Th fw={500}>{t('method.result.kind')}</Table.Th>
                      <Table.Th fw={500} ta="right">{t('method.result.steps')}</Table.Th>
                      <Table.Th fw={500} ta="right">{t('method.result.modelTop1Column', { n: 1 })}</Table.Th>
                      <Table.Th fw={500} ta="right">{t('method.result.modelTop5Column', { n: 5 })}</Table.Th>
                      <Table.Th fw={500} ta="right">{t('method.result.baselineTop1Column', { n: 1 })}</Table.Th>
                      <Table.Th fw={500} ta="right">{t('method.result.baselineTop5Column', { n: 5 })}</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {ROWS.map((row) => (
                      <Row key={row.key} label={t(row.label)} model={report.model[row.key]} baseline={report.baseline[row.key]} />
                    ))}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
              <Text c="dimmed" fz="xs" mt={8}>
                {t('method.result.tuned', { games: formatNumber(report.train_games) })}
                {report.skipped_games > 0 && ` ${t('method.result.skipped', { games: report.skipped_games })}`}
              </Text>
            </>
          )}
        </Box>
      </Box>
    </>
  )
}
