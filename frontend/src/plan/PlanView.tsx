import { Box, Group, SegmentedControl, Select, Skeleton, Text } from '@mantine/core'
import { useMemo } from 'react'
import { usePlan, useTeams } from '../api/hooks'
import type { PlanRequest } from '../api/types'
import { ErrorHint } from '../scout/TeamColumn'
import { hasRecording, isDecided, seriesRequest } from '../series/board'
import { useSeries } from '../series/SeriesContext'
import { PageHeader } from '../shell/PageHeader'
import { tokens } from '../theme'
import { ComfortMatrix } from './ComfortMatrix'
import { PrepBrief } from './PrepBrief'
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
  const { ours, opponent, bestOf, preset, board, asOf, setBestOf, setPreset } = useSeries()
  const teams = useTeams()
  const decided = isDecided(board)
  // Recorded games were checked against the current format and rules; changing either needs a restart on the board.
  const recording = hasRecording(board)
  const finishedPicks = board.games.filter((g) => g.winner).flatMap((g) => g.actions.filter((a) => a.action === 'pick')).length
  const lockNote =
    finishedPicks === 0
      ? 'No champions are locked yet. Picks entered on the series board will lock here.'
      : preset === 'off'
        ? 'Standard draft: picks from earlier games stay available.'
        : `${finishedPicks} champions picked in finished games are locked${preset === 'soft' ? ' for the team that picked them' : ''}${preset === 'hard-final-reset' ? ', until the last game resets them' : ''}.`
  // The plan follows the games recorded on the series board, and a replay's point in time.
  const request: PlanRequest | null = useMemo(
    () =>
      ours && opponent && !decided
        ? {
            preset,
            best_of: bestOf,
            us: ours,
            them: opponent,
            ...seriesRequest(board),
            ...(asOf ? { as_of: asOf } : {}),
          }
        : null,
    [ours, opponent, bestOf, preset, board, asOf, decided],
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
        disabled={recording}
        onChange={(v) => setBestOf(Number(v))}
        data={[
          { value: '1', label: 'Best of 1' },
          { value: '3', label: 'Best of 3' },
          { value: '5', label: 'Best of 5' },
        ]}
      />
      <Select aria-label="Rules" data={PRESETS} value={preset} onChange={(v) => v && setPreset(v)} allowDeselect={false} w={200} disabled={recording} />
    </>
  )
  return (
    <>
      <PageHeader title="Plan" subtitle="What to ban, take now or save, judged over the whole series." right={controls} />
      {!request ? (
        <Box p="xl" style={{ border: `1px dashed ${tokens.border}`, borderRadius: 6 }}>
          <Text c="dimmed">
            {decided ? 'The series is over: there are no games left to plan.' : 'Pick an opponent in Scout to plan the series.'}
          </Text>
        </Box>
      ) : teams.isError || plan.isError ? (
        <ErrorHint error={teams.error ?? plan.error} />
      ) : plan.isPending || !ourTeam || !theirTeam ? (
        <Skeleton height={420} />
      ) : (
        <>
          <SeriesBox ours={ourTeam} theirs={theirTeam} games={plan.data.games} lockNote={lockNote} />
          <Group align="flex-start" gap="md" wrap="wrap">
            <ComfortMatrix games={plan.data.games} />
            <Recommendations items={plan.data.recommendations} nextGame={plan.data.games[0]?.game_number ?? 1} />
          </Group>
          {/* A new plan request starts a new brief, so a brief never outlives the plan it describes. */}
          <PrepBrief key={JSON.stringify(request)} request={request} stale={plan.isPlaceholderData} />
          <Text c="dimmed" fz="xs">
            {plan.data.playouts} simulated series · {plan.data.seconds.toFixed(1)} s
          </Text>
        </>
      )}
    </>
  )
}
