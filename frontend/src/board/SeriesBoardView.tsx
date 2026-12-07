import { Badge, Box, Button, Group, Kbd, SegmentedControl, Text, Tooltip, UnstyledButton } from '@mantine/core'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { useChampions, useDraftNext, usePlan, useSeriesDetail, useTeams } from '../api/hooks'
import type { DraftNextRequest, PlanRequest } from '../api/types'
import { useOptionalGuide } from '../guide/GuideContext'
import { ReplayTour } from '../guide/ReplayTour'
import { Recommendations } from '../plan/Recommendations'
import { ErrorHint } from '../scout/TeamColumn'
import { currentGame, DRAFT_LENGTH, hasRecording, isDecided, score, seriesRequest, unavailableReason } from '../series/board'
import { useSeries } from '../series/SeriesContext'
import { EmptyTeams } from '../shell/EmptyTeams'
import { PageHeader } from '../shell/PageHeader'
import { TeamAvatar } from '../shell/TeamAvatar'
import { RecommendationsSkeleton, SearchFieldSkeleton } from '../shell/skeletons'
import { tokens } from '../theme'
import { ChampionSearch } from './ChampionSearch'
import { DraftColumns } from './DraftColumns'
import { LikelyNext } from './LikelyNext'
import { ReplayControls, ROW_HEIGHT } from './ReplayControls'

/** The short fade and slide used when the board changes mode; only opacity and transform move. */
const fade = {
  initial: { opacity: 0, y: 4 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
  transition: { duration: 0.15, ease: 'easeOut' as const },
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)

/** Spec F-8: record a Fearless series as it is played, from the keyboard. */
export function SeriesBoardView({ onOpenPlan }: { onOpenPlan: () => void }) {
  const { t } = useTranslation()
  const { ours, opponent, bestOf, preset, board, asOf, record, restart, leaveReplay } = useSeries()
  const guide = useOptionalGuide()
  // Board entry decides the mode once, in this order: a fresh request from the Start page (consumed here), the
  // replay still loaded from an earlier visit (same series and step), an accepted tour whose series never loaded
  // (its starting step), else Live. Everything stays in memory; the saved live series is never touched.
  const { replayView } = useSeries()
  const [entry] = useState(() => {
    const requested = guide?.pendingReplay ?? guide?.pendingTour ?? null
    // A tour starting afresh opens on game 2, where the Fearless locks from game 1 already apply.
    if (requested) return { seriesId: requested, step: 0, secondGame: !guide?.pendingReplay }
    // Only a replay that is still loaded resumes; a team or format change since then has ended it.
    if (replayView && asOf !== null) return { ...replayView, secondGame: false }
    if (guide?.activeTour) return { seriesId: guide.activeTour, step: 0, secondGame: true }
    return null
  })
  // The entry seeds only the first replay session of this visit: a later switch from Live back to Replay starts empty.
  const seed = useRef({ seriesId: entry?.seriesId ?? null, step: entry?.step ?? 0, secondGame: entry?.secondGame ?? false })
  const clearReplay = guide?.clearReplay
  const beginTour = guide?.beginTour
  useEffect(() => {
    // A requested tour becomes the active one, so a later visit reopens it even before its series has loaded.
    clearReplay?.()
    beginTour?.()
    seed.current = { seriesId: null, step: 0, secondGame: false }
  }, [clearReplay, beginTour])
  const [mode, setMode] = useState<'live' | 'replay'>(entry ? 'replay' : 'live')
  useEffect(() => {
    // A loaded replay that cannot be resumed (its series is unknown) would sit beside an empty picker.
    if (!entry && asOf) leaveReplay()
    // Runs once, on arrival at the board.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const replay = mode === 'replay'
  // The tour runs over its own series once that series has loaded; a series that fails to load starts no tour.
  const tourSeries = replay ? (guide?.activeTour ?? null) : null
  const tourDetail = useSeriesDetail(tourSeries)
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
  // The step being entered is the exact request, so a change of games, actions or who drafts first is a new step.
  const draftStep = useMemo(() => JSON.stringify(request), [request])

  // While stepping through a replay, plan only the step the viewer stops on.
  const settledBoard = useDebounced(board, 400)
  const planRequest: PlanRequest | null = useMemo(() => {
    if (!replay || !ours || !opponent || isDecided(settledBoard)) return null
    return { preset, best_of: bestOf, us: ours, them: opponent, ...seriesRequest(settledBoard), ...(asOf ? { as_of: asOf } : {}) }
  }, [replay, ours, opponent, settledBoard, preset, bestOf, asOf])
  const plan = usePlan(planRequest)

  const name = (teamId: string) => teams.data?.find((t) => t.team_id === teamId)?.name ?? teamId
  const league = (teamId: string) => teams.data?.find((t) => t.team_id === teamId)?.league ?? null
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
      title={t('board.title')}
      subtitle={t('board.subtitle')}
      right={
        <>
          <SegmentedControl
            aria-label={t('board.mode')}
            size="sm"
            value={mode}
            // A Live click ends any replay or tour, even when Live is already selected, so it is handled on click.
            onClick={(event) => {
              const target = event.target
              if (target instanceof HTMLInputElement && target.value === 'live') {
                guide?.cancelTour()
                leaveReplay()
              }
            }}
            onChange={(value) => setMode(value === 'replay' ? 'replay' : 'live')}
            data={[
              { value: 'live', label: t('board.live') },
              { value: 'replay', label: t('board.replay') },
            ]}
          />
          {/* Always rendered, so the mode switch and the actions beside it never move; a replay cannot be restarted. */}
          <Tooltip label={t('board.restartInReplay')} disabled={!replay}>
            <span style={{ display: 'inline-flex' }}>
              <Button variant="subtle" color="gray" size="sm" onClick={restart} disabled={replay || !hasRecording(board)}>
                {t('board.restart')}
              </Button>
            </span>
          </Tooltip>
          <Button variant="default" size="sm" onClick={onOpenPlan} disabled={!game} data-tour="plan">
            {t('board.openPlan')}
          </Button>
        </>
      }
    />
  )
  // The tour opens only once the board shows the series it was asked for: the player may pick another one first.
  const tourOpen = tourSeries !== null && tourDetail.isSuccess && asOf !== null && replayView?.seriesId === tourSeries
  const teamsChosen = Boolean(ours && opponent && game)
  // Live and Replay fill one frame of two fixed-height rows, so switching modes moves nothing below it.
  const replaySlot = (
    <AnimatePresence mode="wait" initial={false}>
      {replay ? (
        <motion.div key="picker" {...fade}>
          <Box data-testid="mode-slot" style={{ border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden' }}>
            <ReplayControls
              names={names}
              initialSeriesId={seed.current.seriesId}
              initialStep={seed.current.step}
              openAtSecondGame={seed.current.secondGame}
              shortcuts={!tourOpen}
            />
          </Box>
        </motion.div>
      ) : !teamsChosen ? (
        <motion.div key="empty" {...fade}>
          <EmptyTeams />
        </motion.div>
      ) : (
        <motion.div key="live" {...fade}>
          <Box data-testid="mode-slot" style={{ border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden' }}>
            <Group gap="sm" px={16} h={ROW_HEIGHT} wrap="nowrap" bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }}>
              <Badge variant="dot" color="red" size="sm" style={{ flex: '0 0 auto' }}>
                {t('board.live')}
              </Badge>
              <Text fz="sm" truncate>
                {t('board.liveStatus', { game: board.games.length })}
              </Text>
            </Group>
            <Group px={16} h={ROW_HEIGHT} wrap="nowrap">
              <Text c="dimmed" fz="sm" truncate>
                {t('board.liveHint')}
              </Text>
            </Group>
          </Box>
        </motion.div>
      )}
    </AnimatePresence>
  )
  if (!ours || !opponent || !game) {
    return (
      <>
        {header}
        {replaySlot}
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
      {replaySlot}
      {guide && (
        <ReplayTour
          run={tourOpen}
          game={gameNumber}
          onDone={guide.finishTour}
        />
      )}
      <Box data-tour="locks" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 16, borderBottom: `1px solid ${tokens.border}` }}>
        <Box component="ol" aria-label={t('board.games')} m={0} p={0} style={{ listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {Array.from({ length: bestOf }, (_, i) => {
          const played = board.games[i]
          const note = played?.winner ? t('board.wonBy', { team: name(played.winner) }) : played ? t('board.liveGame') : ''
          const current = i === gameNumber - 1
          return (
            <Box component="li" key={i} px={12} py={8} aria-current={current ? 'step' : undefined} style={{ borderBottom: `2px solid ${current ? tokens.text : 'transparent'}` }}>
              <Text fz="sm" fw={current ? 600 : 400} style={{ whiteSpace: 'nowrap' }}>
                {t('board.game', { n: i + 1 })}
              </Text>
              <Text fz="xs" c="dimmed">
                {note || ' '}
              </Text>
            </Box>
          )
        })}
        </Box>
        <Group ml="auto" gap={8} wrap="nowrap" style={{ alignSelf: 'center' }}>
          <TeamAvatar name={name(ours)} league={league(ours)} size={20} ring={tokens.ours} decorative />
          <Text fz="sm" c="dimmed">
            {t('board.score', { ours: name(ours), oursWins: wins.get(ours) ?? 0, theirsWins: wins.get(opponent) ?? 0, theirs: name(opponent) })}
          </Text>
          <TeamAvatar name={name(opponent)} league={league(opponent)} size={20} ring={tokens.theirs} decorative />
        </Group>
      </Box>

      {teams.isError || champions.isError || next.isError ? <ErrorHint error={teams.error ?? champions.error ?? next.error} /> : null}

      <DraftColumns game={game} ours={side(ours)} theirs={side(opponent)} step={fresh?.step ?? null} names={names} loading={champions.isPending} />

      {/* The part below the draft changes with the mode; it fades while the columns above stay where they are. */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={replay ? 'replay' : 'live'} {...fade} style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          {replay ? (
            <Group align="flex-start" gap="md" wrap="wrap">
              {/* Always on screen in replay, loading or empty, so the layout and the tour's second step stay put. */}
              <LikelyNext
                teamName={fresh?.step ? name(fresh.step.team_id) : null}
                color={fresh?.step?.team_id === ours ? tokens.ours : tokens.theirs}
                predictions={fresh?.predictions ?? []}
                loading={!fresh && request !== null && !next.isError}
              />
              {plan.isError ? (
                <ErrorHint error={plan.error} />
              ) : plan.data && planRequest ? (
                <Recommendations items={plan.data.recommendations} nextGame={plan.data.games[0]?.game_number ?? gameNumber} />
              ) : planRequest ? (
                <RecommendationsSkeleton />
              ) : null}
            </Group>
          ) : decided ? (
            <Box p="md" style={{ border: `1px solid ${tokens.border}`, borderRadius: 6 }}>
              <Text fw={600}>
                {t('board.seriesOver', {
                  team: name(game.winner as string),
                  won: wins.get(game.winner as string),
                  lost: [...wins.entries()].find(([teamId]) => teamId !== game.winner)?.[1] ?? 0,
                })}
              </Text>
              <Text c="dimmed" fz="sm">
                <Trans i18nKey="board.undoResult" components={{ kbd: <Kbd /> }} />
              </Text>
            </Box>
          ) : draftDone ? (
            <Box role="group" aria-labelledby="winner-prompt" p="md" style={{ border: `1px solid ${tokens.attention}`, borderRadius: 6 }}>
              <Text id="winner-prompt" fw={600} mb={8} aria-live="polite">
                {t('board.winnerPrompt', { n: gameNumber })}
              </Text>
              <Group gap="sm">
                {/* The search box disappears with the twentieth action, so focus moves here. */}
                <Button variant="default" autoFocus onClick={() => record({ type: 'win', team: game.blue })}>
                  <Trans i18nKey="board.blueWinner" values={{ team: name(game.blue) }} components={{ kbd: <Kbd mr={8} /> }} />
                </Button>
                <Button variant="default" onClick={() => record({ type: 'win', team: game.red })}>
                  <Trans i18nKey="board.redWinner" values={{ team: name(game.red) }} components={{ kbd: <Kbd mr={8} /> }} />
                </Button>
                <Text c="dimmed" fz="sm">
                  <Trans i18nKey="board.undoPick" components={{ kbd: <Kbd /> }} />
                </Text>
              </Group>
            </Box>
          ) : (
            <>
              <Group gap="xs" fz="sm">
                <Text fw={600}>
                  {t('board.step', {
                    n: game.actions.length + 1,
                    action: fresh?.step?.action === 'pick' ? t('board.actionPick') : fresh?.step ? t('board.actionBan') : t('board.actionPending'),
                  })}
                </Text>
                {actingTeam && <Text c="dimmed">{t(fresh?.step?.action === 'pick' ? 'board.picksNext' : 'board.bansNext', { team: name(actingTeam) })}</Text>}
                <Text c="dimmed" ml="auto" fz="xs">
                  <Trans i18nKey="board.keys" components={{ kbd: <Kbd /> }} />
                </Text>
              </Group>
              {game.actions.length === 0 && (
                <Group gap="xs">
                  <UnstyledButton onClick={() => record({ type: 'swapSides' })} fz="sm" c="dimmed" td="underline">
                    {t('board.swapSides')}
                  </UnstyledButton>
                  <UnstyledButton onClick={() => record({ type: 'swapFirst' })} fz="sm" c="dimmed" td="underline">
                    {t('board.swapFirst')}
                  </UnstyledButton>
                </Group>
              )}
              <Group align="flex-start" gap="md" wrap="wrap">
                <Box style={{ flex: '1 1 320px' }}>
                  {champions.data ? (
                    <ChampionSearch
                      champions={champions.data}
                      legal={legal}
                      reason={(id) => unavailableReason(board, id, t)}
                      pending={request !== null && fresh === null && !next.isError}
                      step={draftStep}
                      // Typing and undo stay live while the next step loads; only choosing waits for a fresh legal set.
                      disabled={false}
                      label={fresh?.step ? t(fresh.step.action === 'pick' ? 'board.pickFor' : 'board.banFor', { team: name(fresh.step.team_id) }) : t('common.champion')}
                      onChoose={(id) =>
                        fresh?.step && record({ type: 'act', action: { action: fresh.step.action, team_id: fresh.step.team_id, champion_id: id } })
                      }
                      onUndo={() => record({ type: 'undo' })}
                    />
                  ) : (
                    <SearchFieldSkeleton />
                  )}
                </Box>
                {fresh?.step ? (
                  <LikelyNext teamName={name(fresh.step.team_id)} color={fresh.step.team_id === ours ? tokens.ours : tokens.theirs} predictions={fresh.predictions} />
                ) : (
                  <LikelyNext teamName={null} color={tokens.theirs} predictions={[]} loading />
                )}
              </Group>
            </>
          )}
        </motion.div>
      </AnimatePresence>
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
