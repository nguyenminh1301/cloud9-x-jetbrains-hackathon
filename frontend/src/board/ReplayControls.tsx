import { Box, Button, Group, Kbd, Select, Text } from '@mantine/core'
import { useEffect, useState } from 'react'
import { useSeriesDetail, useSeriesList, useTeams } from '../api/hooks'
import type { SeriesDetailOut } from '../api/types'
import { ErrorHint } from '../scout/TeamColumn'
import { useSeries } from '../series/SeriesContext'
import { tokens } from '../theme'
import { actionAt, gamesAt, seriesLabel, totalSteps } from './replay'

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)

/** Spec F-8 replay: pick a historical series and step through its draft, one recorded action at a time. */
export function ReplayControls({ names }: { names: Map<string, string> }) {
  const teams = useTeams()
  const [teamFilter, setTeamFilter] = useState<string | null>(null)
  const [seriesId, setSeriesId] = useState<string | null>(null)
  const list = useSeriesList(teamFilter)
  const detail = useSeriesDetail(seriesId)

  return (
    <Box style={{ border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden' }}>
      <Group gap="sm" px={16} py={10} bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }} wrap="wrap">
        <Select
          aria-label="Team filter"
          placeholder="Any team"
          searchable
          clearable
          w={220}
          data={(teams.data ?? []).map((t) => ({ value: t.team_id, label: t.name }))}
          value={teamFilter}
          onChange={(value) => {
            setTeamFilter(value)
            setSeriesId(null)
          }}
        />
        <Select
          aria-label="Historical series"
          placeholder="Choose a series to replay"
          searchable
          style={{ flex: '1 1 360px' }}
          data={(list.data ?? []).map((s) => ({ value: s.series_id, label: seriesLabel(s) }))}
          value={seriesId}
          onChange={setSeriesId}
          nothingFoundMessage="No replayable series"
        />
      </Group>
      <Box p={16}>
        {list.isError || detail.isError ? (
          <ErrorHint error={list.error ?? detail.error} />
        ) : detail.data ? (
          <Stepper key={detail.data.summary.series_id} detail={detail.data} names={names} />
        ) : (
          <Text c="dimmed" fz="sm">
            Replays use only games played before the series started, so the advice is what the planner would have said at
            the time.
          </Text>
        )}
      </Box>
    </Box>
  )
}

function Stepper({ detail, names }: { detail: SeriesDetailOut; names: Map<string, string> }) {
  const { loadReplay } = useSeries()
  const total = totalSteps(detail.games)
  const [step, setStep] = useState(0)
  const { summary } = detail

  useEffect(() => {
    loadReplay({ ours: summary.team_a, opponent: summary.team_b, bestOf: summary.best_of, asOf: detail.as_of, games: gamesAt(detail.games, step) })
  }, [detail, summary, step, loadReplay])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target) || event.ctrlKey || event.metaKey || event.altKey) return
      const moves: Record<string, (s: number) => number> = {
        ArrowRight: (s) => Math.min(s + 1, total),
        ArrowLeft: (s) => Math.max(s - 1, 0),
        Home: () => 0,
        End: () => total,
      }
      const move = moves[event.key]
      if (!move) return
      event.preventDefault()
      setStep(move)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [total])

  const upcoming = actionAt(detail.games, step)
  const teamName = (id: string) => (id === summary.team_a ? summary.team_a_name : summary.team_b_name)
  return (
    <Group gap="md" wrap="wrap">
      <Group gap={4}>
        <Button variant="default" size="xs" onClick={() => setStep(0)} disabled={step === 0} aria-label="First step">
          ⏮
        </Button>
        <Button variant="default" size="xs" onClick={() => setStep((s) => Math.max(s - 1, 0))} disabled={step === 0} aria-label="Previous step">
          ◀
        </Button>
        <Button variant="default" size="xs" onClick={() => setStep((s) => Math.min(s + 1, total))} disabled={step === total} aria-label="Next step">
          ▶
        </Button>
        <Button variant="default" size="xs" onClick={() => setStep(total)} disabled={step === total} aria-label="Last step">
          ⏭
        </Button>
      </Group>
      <Text fz="sm" aria-live="polite">
        Step {step} of {total}
      </Text>
      <Text fz="sm" c="dimmed">
        {upcoming
          ? `Next in the real draft (game ${upcoming.gameNumber}): ${teamName(upcoming.team_id)} ${upcoming.action === 'ban' ? 'bans' : 'picks'} ${names.get(upcoming.champion_id) ?? upcoming.champion_id}`
          : 'End of the series.'}
      </Text>
      <Text c="dimmed" fz="xs" ml="auto">
        <Kbd>←</Kbd> <Kbd>→</Kbd> step · <Kbd>Home</Kbd> <Kbd>End</Kbd> jump
      </Text>
    </Group>
  )
}
