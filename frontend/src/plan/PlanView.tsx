import { Box, Group, SegmentedControl, Select, Skeleton, Text } from '@mantine/core'
import { useMemo } from 'react'
import { usePlan, useTeams } from '../api/hooks'
import type { PlanRequest } from '../api/types'
import { ErrorHint } from '../scout/TeamColumn'
import { useSeries } from '../series/SeriesContext'
import { PageHeader } from '../shell/PageHeader'
import { tokens } from '../theme'
import { ComfortMatrix } from './ComfortMatrix'
import { Recommendations } from './Recommendations'
import { SeriesBox } from './SeriesBox'

const PRESETS = [
  { value: 'hard', label: 'Hard Fearless' },
  { value: 'hard-final-reset', label: 'Hard, last game reset' },
  { value: 'soft', label: 'Soft Fearless' },
  { value: 'off', label: 'Standard draft' },
]

/** Spec F-7: how both pools drain over the series, and what to ban, take now or save. */
export function PlanView() {
  const { ours, opponent, bestOf, preset, setBestOf, setPreset } = useSeries()
  const teams = useTeams()
  const request: PlanRequest | null = useMemo(
    () =>
      ours && opponent
        ? { preset, best_of: bestOf, us: ours, them: opponent, previous: [], winners: [], current: null }
        : null,
    [ours, opponent, bestOf, preset],
  )
  const plan = usePlan(request)
  const byId = (id: string | null) => teams.data?.find((t) => t.team_id === id) ?? null
  const ourTeam = byId(ours)
  const theirTeam = byId(opponent)
  const controls = (
    <>
      <SegmentedControl
        aria-label="Format"
        value={String(bestOf)}
        onChange={(v) => setBestOf(v === '3' ? 3 : 5)}
        data={[{ value: '3', label: 'Best of 3' }, { value: '5', label: 'Best of 5' }]}
      />
      <Select aria-label="Rules" data={PRESETS} value={preset} onChange={(v) => v && setPreset(v)} allowDeselect={false} w={200} />
    </>
  )
  return (
    <>
      <PageHeader title="Plan" subtitle="What to ban, take now or save, judged over the whole series." right={controls} />
      {!request ? (
        <Box p="xl" style={{ border: `1px dashed ${tokens.border}`, borderRadius: 6 }}>
          <Text c="dimmed">Pick an opponent in Scout to plan the series.</Text>
        </Box>
      ) : teams.isError || plan.isError ? (
        <ErrorHint error={teams.error ?? plan.error} />
      ) : plan.isPending || !ourTeam || !theirTeam ? (
        <Skeleton height={420} />
      ) : (
        <>
          <SeriesBox ours={ourTeam} theirs={theirTeam} games={plan.data.games} />
          <Group align="flex-start" gap="md" wrap="wrap">
            <ComfortMatrix games={plan.data.games} />
            <Recommendations items={plan.data.recommendations} nextGame={plan.data.games[0]?.game_number ?? 1} />
          </Group>
          <Text c="dimmed" fz="xs">
            {plan.data.playouts} simulated series · {plan.data.seconds.toFixed(1)} s
          </Text>
        </>
      )}
    </>
  )
}
