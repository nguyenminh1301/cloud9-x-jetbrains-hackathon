import { Box, Button, Group, Kbd, SegmentedControl, Skeleton, Text, UnstyledButton } from '@mantine/core'
import { useEffect, useMemo, useState } from 'react'
import { useChampions, useDraftNext, usePlan, useTeams } from '../api/hooks'
import type { DraftNextRequest, PlanRequest } from '../api/types'
import { Recommendations } from '../plan/Recommendations'
import { ErrorHint } from '../scout/TeamColumn'
import { currentGame, DRAFT_LENGTH, hasRecording, isDecided, score, seriesRequest, unavailableReason } from '../series/board'
import { useSeries } from '../series/SeriesContext'
import { PageHeader } from '../shell/PageHeader'
import { tokens } from '../theme'
import { ChampionSearch } from './ChampionSearch'
import { DraftColumns } from './DraftColumns'
import { LikelyNext } from './LikelyNext'
import { ReplayControls } from './ReplayControls'

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)

/** Spec F-8: record a Fearless series as it is played, from the keyboard. */
export function SeriesBoardView({ onOpenPlan }: { onOpenPlan: () => void }) {
  const { ours, opponent, bestOf, preset, board, asOf, record, restart, leaveReplay } = useSeries()
  const [mode, setMode] = useState<'live' | 'replay'>(asOf ? 'replay' : 'live')
  const replay = mode === 'replay'
  const teams = useTeams()
  const champions = useChampions()
  const game = currentGame(board)
  const decided = isDecided(board)
  const draftDone = game !== null && game.actions.length >= DRAFT_LENGTH

  const request: DraftNextRequest | null = useMemo(() => {
    if (!ours || !opponent || !game || game.winner || draftDone) return null
    const { previous, current } = seriesRequest(board)
    if (!current) return null
    return { preset, best_of: bestOf, team_a: ours, team_b: opponent, previous, current, ...(asOf ? { as_of: asOf } : {}) }
  }, [ours, opponent, game, draftDone, board, preset, bestOf, asOf])
  const next = useDraftNext(request)
  // A stale answer from the previous step must not decide what is legal now.
  const fresh = next.data && !next.isPlaceholderData ? next.data : null
  const legal = useMemo(() => (fresh ? new Set(fresh.legal) : null), [fresh])

  // While stepping through a replay, plan only the step the viewer stops on.
  const settledBoard = useDebounced(board, 400)
  const planRequest: PlanRequest | null = useMemo(() => {
    if (!replay || !ours || !opponent || isDecided(settledBoard)) return null
    return { preset, best_of: bestOf, us: ours, them: opponent, ...seriesRequest(settledBoard), ...(asOf ? { as_of: asOf } : {}) }
  }, [replay, ours, opponent, settledBoard, preset, bestOf, asOf])
  const plan = usePlan(planRequest)

  const name = (teamId: string) => teams.data?.find((t) => t.team_id === teamId)?.name ?? teamId
  const names = useMemo(() => new Map((champions.data ?? []).map((c) => [c.champion_id, c.name])), [champions.data])

  // With no search box on screen (draft complete or series over), B/R record the winner and Backspace undoes.
  useEffect(() => {
    if (!game || !draftDone || replay) return
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target) || event.ctrlKey || event.metaKey || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 'backspace') record({ type: 'undo' })
      else if (key === 'b' && !game.winner) record({ type: 'win', team: game.blue })
      else if (key === 'r' && !game.winner) record({ type: 'win', team: game.red })
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [game, draftDone, replay, record])

  const header = (
    <PageHeader
      title="Series board"
      subtitle="Enter bans and picks as they happen; Fearless locks and the plan update."
      right={
        <>
          <SegmentedControl
            aria-label="Mode"
            size="sm"
            value={mode}
            onChange={(value) => {
              if (value === 'live') leaveReplay()
              setMode(value === 'replay' ? 'replay' : 'live')
            }}
            data={[
              { value: 'live', label: 'Live' },
              { value: 'replay', label: 'Replay' },
            ]}
          />
          {!replay && (
            <Button variant="subtle" color="gray" size="sm" onClick={restart} disabled={!hasRecording(board)}>
              Restart series
            </Button>
          )}
          <Button variant="default" size="sm" onClick={onOpenPlan} disabled={!game}>
            Open the updated plan
          </Button>
        </>
      }
    />
  )
  const replayControls = replay && <ReplayControls names={names} />
  if (!ours || !opponent || !game) {
    return (
      <>
        {header}
        {replayControls}
        {!replay && <Box p="xl" style={{ border: `1px dashed ${tokens.border}`, borderRadius: 6 }}>
          <Text c="dimmed">Pick both teams in Scout to record a series.</Text>
        </Box>}
      </>
    )
  }

  const wins = score(board)
  const actingTeam = fresh?.step?.team_id ?? null
  const side = (teamId: string) => ({ teamId, name: name(teamId), color: teamId === ours ? tokens.ours : tokens.theirs })
  const gameNumber = board.games.length

  return (
    <>
      {header}
      {replayControls}
      <Box component="ol" aria-label="Games" m={0} p={0} style={{ listStyle: 'none', display: 'flex', gap: 4, borderBottom: `1px solid ${tokens.border}` }}>
        {Array.from({ length: bestOf }, (_, i) => {
          const played = board.games[i]
          const note = played?.winner ? `won by ${name(played.winner)}` : played ? 'live' : ''
          const current = i === gameNumber - 1
          return (
            <Box component="li" key={i} px={12} py={8} aria-current={current ? 'step' : undefined} style={{ borderBottom: `2px solid ${current ? tokens.text : 'transparent'}` }}>
              <Text fz="sm" fw={current ? 600 : 400} style={{ whiteSpace: 'nowrap' }}>
                Game {i + 1}
              </Text>
              <Text fz="xs" c="dimmed">
                {note || ' '}
              </Text>
            </Box>
          )
        })}
        <Text ml="auto" fz="sm" c="dimmed" style={{ alignSelf: 'center' }}>
          {name(ours)} {wins.get(ours) ?? 0}–{wins.get(opponent) ?? 0} {name(opponent)}
        </Text>
      </Box>

      {teams.isError || champions.isError || next.isError ? <ErrorHint error={teams.error ?? champions.error ?? next.error} /> : null}

      <DraftColumns game={game} ours={side(ours)} theirs={side(opponent)} step={fresh?.step ?? null} names={names} />

      {replay ? (
        <Group align="flex-start" gap="md" wrap="wrap">
          {fresh?.step ? (
            <LikelyNext teamName={name(fresh.step.team_id)} color={fresh.step.team_id === ours ? tokens.ours : tokens.theirs} predictions={fresh.predictions} />
          ) : null}
          {plan.isError ? (
            <ErrorHint error={plan.error} />
          ) : plan.data && planRequest ? (
            <Recommendations items={plan.data.recommendations} nextGame={plan.data.games[0]?.game_number ?? gameNumber} />
          ) : planRequest ? (
            <Skeleton height={160} style={{ flex: '1 1 340px' }} />
          ) : null}
        </Group>
      ) : decided ? (
        <Box p="md" style={{ border: `1px solid ${tokens.border}`, borderRadius: 6 }}>
          <Text fw={600}>
            Series over: {name(game.winner as string)} wins {wins.get(game.winner as string)}–
            {[...wins.entries()].find(([t]) => t !== game.winner)?.[1] ?? 0}.
          </Text>
          <Text c="dimmed" fz="sm">
            <Kbd>Backspace</Kbd> undoes the result.
          </Text>
        </Box>
      ) : draftDone ? (
        <Box role="group" aria-labelledby="winner-prompt" p="md" style={{ border: `1px solid ${tokens.attention}`, borderRadius: 6 }}>
          <Text id="winner-prompt" fw={600} mb={8} aria-live="polite">
            Who won game {gameNumber}?
          </Text>
          <Group gap="sm">
            {/* The search box disappears with the twentieth action, so focus moves here. */}
            <Button variant="default" autoFocus onClick={() => record({ type: 'win', team: game.blue })}>
              <Kbd mr={8}>B</Kbd> {name(game.blue)} (blue)
            </Button>
            <Button variant="default" onClick={() => record({ type: 'win', team: game.red })}>
              <Kbd mr={8}>R</Kbd> {name(game.red)} (red)
            </Button>
            <Text c="dimmed" fz="sm">
              <Kbd>Backspace</Kbd> undoes the last pick.
            </Text>
          </Group>
        </Box>
      ) : (
        <>
          <Group gap="xs" fz="sm">
            <Text fw={600}>
              Step {game.actions.length + 1} · {fresh?.step?.action === 'pick' ? 'Pick' : fresh?.step ? 'Ban' : '…'}
            </Text>
            {actingTeam && <Text c="dimmed">{name(actingTeam)} {fresh?.step?.action === 'pick' ? 'picks' : 'bans'} next</Text>}
            <Text c="dimmed" ml="auto" fz="xs">
              <Kbd>Enter</Kbd> lock in · <Kbd>Backspace</Kbd> undo
            </Text>
          </Group>
          {game.actions.length === 0 && (
            <Group gap="xs">
              <UnstyledButton onClick={() => record({ type: 'swapSides' })} fz="sm" c="dimmed" td="underline">
                Swap sides
              </UnstyledButton>
              <UnstyledButton onClick={() => record({ type: 'swapFirst' })} fz="sm" c="dimmed" td="underline">
                Swap first drafter
              </UnstyledButton>
            </Group>
          )}
          <Group align="flex-start" gap="md" wrap="wrap">
            <Box style={{ flex: '1 1 320px' }}>
              {champions.data ? (
                <ChampionSearch
                  champions={champions.data}
                  legal={legal}
                  reason={(id) => unavailableReason(board, id)}
                  // Typing and undo stay live while the next step loads; only choosing waits for a fresh legal set.
                  disabled={false}
                  label={fresh?.step ? `${fresh.step.action === 'pick' ? 'Pick' : 'Ban'} for ${name(fresh.step.team_id)}` : 'Champion'}
                  onChoose={(id) =>
                    fresh?.step && record({ type: 'act', action: { action: fresh.step.action, team_id: fresh.step.team_id, champion_id: id } })
                  }
                  onUndo={() => record({ type: 'undo' })}
                />
              ) : (
                <Skeleton height={32} />
              )}
            </Box>
            {fresh?.step ? (
              <LikelyNext teamName={name(fresh.step.team_id)} color={fresh.step.team_id === ours ? tokens.ours : tokens.theirs} predictions={fresh.predictions} />
            ) : (
              <Skeleton height={160} style={{ flex: '1 1 260px' }} />
            )}
          </Group>
        </>
      )}
    </>
  )
}

function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}
