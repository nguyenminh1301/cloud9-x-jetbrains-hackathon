import { Alert, Box, Code, Group, SimpleGrid, Skeleton, Table, Text, Title } from '@mantine/core'
import { useEvaluation } from '../api/hooks'
import type { MetricsOut } from '../api/types'
import { ErrorHint } from '../scout/TeamColumn'
import { PageHeader } from '../shell/PageHeader'
import { tokens } from '../theme'

const pct = (value: number) => `${(value * 100).toFixed(1)}%`
const ROWS: { key: 'pick' | 'ban' | 'all'; label: string }[] = [
  { key: 'pick', label: 'Picks' },
  { key: 'ban', label: 'Bans' },
  { key: 'all', label: 'All steps' },
]
const box = { border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden' } as const
const boxHeader = { borderBottom: `1px solid ${tokens.border}` } as const

const STEPS = [
  {
    tag: 'Comfort',
    title: 'How at home a player is on a champion',
    body: 'Grows with games played. Recent games and recent patches count more: half weight every 90 days, 15% less per newer patch. Win rate is pulled toward 50% so a few games never look decisive. Only games before the chosen date count, so a replay never sees the future.',
  },
  {
    tag: 'Next action',
    title: 'What the opponent does next',
    body: "For every legal champion: the team's comfort in the roles it still has to fill (for bans, its habits and the other team's comfort), plus how often the league and everyone pick or ban it.",
  },
  {
    tag: 'Simulation',
    title: 'What each choice costs over the series',
    body: 'Simulated series under Fearless locks show how a ban, an early pick or a save changes the comfort both teams keep in later games. Each later game counts by the chance it is played.',
  },
]

function Row({ label, model, baseline }: { label: string; model: MetricsOut; baseline: MetricsOut }) {
  return (
    <Table.Tr style={{ fontVariantNumeric: 'tabular-nums' }}>
      <Table.Th scope="row">{label}</Table.Th>
      <Table.Td ta="right">{model.steps.toLocaleString('en-US')}</Table.Td>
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
  const evaluation = useEvaluation()
  const report = evaluation.data
  return (
    <>
      <PageHeader title="Method" subtitle="How the numbers are made, and how well the predictions hold up on games the model never saw." />
      <SimpleGrid cols={{ base: 1, md: 3 }} spacing="md">
        {STEPS.map((s) => (
          <Box key={s.tag} p={16} style={box}>
            <Text c="dimmed" fz="xs">{s.tag}</Text>
            <Title order={2} fz={16} lh="24px" mt={4} mb={8}>{s.title}</Title>
            <Text c="dimmed">{s.body}</Text>
          </Box>
        ))}
      </SimpleGrid>
      <Box component="section" aria-label="Hold-out result" style={box}>
        <Group gap={8} px={16} py={12} bg={tokens.boxHeader} style={boxHeader}>
          <Text fw={600}>Does it predict real drafts?</Text>
          {report && (
            <Text c="dimmed" fz="xs" ml="auto">
              Tuned before {report.cutoff.slice(0, 10)} · scored on {report.test_games} games after it
            </Text>
          )}
        </Group>
        <Box p={16}>
          {evaluation.isPending && <Skeleton height={160} />}
          {evaluation.isError && <ErrorHint error={evaluation.error} />}
          {report === null && (
            <Alert color="yellow" variant="outline" title="No evaluation yet">
              Run <Code>uv run planner evaluate</Code> in backend/.
            </Alert>
          )}
          {report && (
            <>
              <Group gap={32} mb={16} wrap="wrap">
                <div>
                  <Text fz={32} lh="48px" fw={600} c={tokens.ours}>{pct(report.model.all.top5)}</Text>
                  <Text c="dimmed">of real picks and bans were in the model's top 5</Text>
                </div>
                <div>
                  <Text fz={32} lh="48px" fw={600}>{pct(report.baseline.all.top5)}</Text>
                  <Text c="dimmed">for a baseline that ranks by popularity</Text>
                </div>
              </Group>
              <Table.ScrollContainer minWidth={560}>
                <Table aria-label="Next-action model against the popularity baseline" style={{ '--table-border-color': tokens.borderMuted }}>
                  <Table.Thead bg={tokens.boxHeader}>
                    <Table.Tr c="dimmed" fz="xs">
                      <Table.Th />
                      <Table.Th fw={500} ta="right">Steps</Table.Th>
                      <Table.Th fw={500} ta="right">Model top-1</Table.Th>
                      <Table.Th fw={500} ta="right">Model top-5</Table.Th>
                      <Table.Th fw={500} ta="right">Baseline top-1</Table.Th>
                      <Table.Th fw={500} ta="right">Baseline top-5</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {ROWS.map((row) => (
                      <Row key={row.key} label={row.label} model={report.model[row.key]} baseline={report.baseline[row.key]} />
                    ))}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
              <Text c="dimmed" fz="xs" mt={8}>
                Tuned on {report.train_games.toLocaleString('en-US')} earlier games.
                {report.skipped_games > 0 && ` ${report.skipped_games} games were skipped because their draft order was not recorded correctly.`}
              </Text>
            </>
          )}
        </Box>
      </Box>
    </>
  )
}
