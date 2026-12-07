import { ActionIcon, Box, Button, Group, Kbd, Select, Text, Tooltip } from '@mantine/core'
import { Info } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { useSeriesDetail, useSeriesList, useTeams } from '../api/hooks'
import type { SeriesDetailOut } from '../api/types'
import { useChampionName } from '../champions/localNames'
import { ErrorHint } from '../scout/TeamColumn'
import { useSeries } from '../series/SeriesContext'
import { TeamPicker } from '../shell/TeamPicker'
import { tokens } from '../theme'
import { actionAt, gamesAt, seriesLabel, totalSteps } from './replay'

/** Height of each of the two rows (controls, then the stepper) the board's mode slot is made of. */
export const ROW_HEIGHT = 48

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)

/** Spec F-8 replay: pick a historical series and step through its draft, one recorded action at a time. */
export function ReplayControls({
  names,
  initialSeriesId = null,
  initialStep = 0,
  openAtSecondGame = false,
  shortcuts = true,
}: {
  names: Map<string, string>
  initialSeriesId?: string | null
  /** The step to open `initialSeriesId` at, when a replay is being resumed. */
  initialStep?: number
  /** Open `initialSeriesId` at the first step of game 2 (game 1 when it has one game), as a fresh tour does. */
  openAtSecondGame?: boolean
  /** Whether the arrow, Home and End keys step the replay; off while something modal, such as the tour, is open. */
  shortcuts?: boolean
}) {
  const { t } = useTranslation()
  const teams = useTeams()
  const [teamFilter, setTeamFilter] = useState<string | null>(null)
  const [seriesId, setSeriesId] = useState<string | null>(initialSeriesId)
  // The step to resume at stays with this session, so a detail that arrives late still opens at it.
  const [resume, setResume] = useState<{ seriesId: string | null; step: number; secondGame?: boolean }>({
    seriesId: initialSeriesId,
    step: initialStep,
    secondGame: openAtSecondGame,
  })
  const list = useSeriesList(teamFilter)
  const detail = useSeriesDetail(seriesId)

  // A resumed series may be missing from the (capped) list, so the loaded summary supplies its option.
  const options = (list.data ?? []).map((s) => ({ value: s.series_id, label: seriesLabel(s, t) }))
  const active = detail.data?.summary
  const seriesOptions = active && !options.some((o) => o.value === active.series_id) ? [...options, { value: active.series_id, label: seriesLabel(active, t) }] : options

  return (
    <>
      <Group gap="sm" px={16} h={ROW_HEIGHT} wrap="nowrap" bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }}>
        {/* A team is chosen here, so it gets the team picker; the series list below picks a series, not a team. */}
        <TeamPicker
          ariaLabel={t('board.replayControls.teamFilter')}
          placeholder={t('board.replayControls.anyTeam')}
          clearable
          w={200}
          teams={teams.data ?? []}
          value={teamFilter}
          onChange={(value) => {
            setTeamFilter(value)
            setSeriesId(null)
            setResume({ seriesId: null, step: 0 })
          }}
        />
        <Select
          aria-label={t('board.replayControls.series')}
          placeholder={t('board.replayControls.choose')}
          searchable
          style={{ flex: '1 1 0', minWidth: 0 }}
          styles={{ input: { textOverflow: 'ellipsis' } }}
          data={seriesOptions}
          value={seriesId}
          onChange={(value) => {
            setSeriesId(value)
            setResume({ seriesId: null, step: 0 })
          }}
          nothingFoundMessage={t('board.replayControls.none')}
        />
        <Tooltip label={t('board.replayControls.intro')} multiline w={280} events={{ hover: true, focus: true, touch: true }}>
          <ActionIcon variant="subtle" color="gray" aria-label={t('board.replayControls.intro')} style={{ flex: '0 0 auto' }}>
            <Info size={16} strokeWidth={2} aria-hidden />
          </ActionIcon>
        </Tooltip>
      </Group>
      <Box px={16} h={ROW_HEIGHT} style={{ display: 'flex', alignItems: 'center', overflow: 'hidden' }}>
        {list.isError || detail.isError ? (
          <ErrorHint error={list.error ?? detail.error} />
        ) : detail.data ? (
          <Stepper
            key={detail.data.summary.series_id}
            detail={detail.data}
            names={names}
            shortcuts={shortcuts}
            startStep={detail.data.summary.series_id !== resume.seriesId ? 0 : resume.secondGame ? secondGameStart(detail.data) : resume.step}
          />
        ) : null}
      </Box>
    </>
  )
}

/** The step at which game 2 starts, or 0 when the series has a single game. */
const secondGameStart = (detail: SeriesDetailOut) => (detail.games.length > 1 ? detail.games[0].actions.length : 0)

function Stepper({ detail, names, startStep, shortcuts }: { detail: SeriesDetailOut; names: Map<string, string>; startStep: number; shortcuts: boolean }) {
  const { t } = useTranslation()
  const championName = useChampionName()
  const { loadReplay, setReplayView } = useSeries()
  const total = totalSteps(detail.games)
  const [step, setStep] = useState(() => Math.min(startStep, total))
  const { summary } = detail

  useEffect(() => setReplayView({ seriesId: summary.series_id, step }), [summary.series_id, step, setReplayView])

  useEffect(() => {
    loadReplay({ ours: summary.team_a, opponent: summary.team_b, bestOf: summary.best_of, asOf: detail.as_of, games: gamesAt(detail.games, step) })
  }, [detail, summary, step, loadReplay])

  useEffect(() => {
    if (!shortcuts) return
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
  }, [total, shortcuts])

  const upcoming = actionAt(detail.games, step)
  const teamName = (id: string) => (id === summary.team_a ? summary.team_a_name : summary.team_b_name)
  return (
    <Group gap="md" wrap="nowrap" data-tour="plan" style={{ width: '100%', minWidth: 0 }}>
      <Group gap={4} wrap="nowrap" style={{ flex: '0 0 auto' }}>
        <Button variant="default" size="xs" onClick={() => setStep(0)} disabled={step === 0} aria-label={t('board.replayControls.first')}>
          ⏮
        </Button>
        <Button variant="default" size="xs" onClick={() => setStep((s) => Math.max(s - 1, 0))} disabled={step === 0} aria-label={t('board.replayControls.previous')}>
          ◀
        </Button>
        <Button variant="default" size="xs" onClick={() => setStep((s) => Math.min(s + 1, total))} disabled={step === total} aria-label={t('board.replayControls.next')}>
          ▶
        </Button>
        <Button variant="default" size="xs" onClick={() => setStep(total)} disabled={step === total} aria-label={t('board.replayControls.last')}>
          ⏭
        </Button>
      </Group>
      <Text fz="sm" aria-live="polite" style={{ flex: '0 0 auto' }}>
        {t('board.replayControls.stepOf', { step, total })}
      </Text>
      <Text fz="sm" c="dimmed" truncate style={{ flex: '1 1 0', minWidth: 0 }}>
        {upcoming
          ? t(upcoming.action === 'ban' ? 'board.replayControls.nextBan' : 'board.replayControls.nextPick', {
              game: upcoming.gameNumber,
              team: teamName(upcoming.team_id),
              champion: championName(names.get(upcoming.champion_id) ?? upcoming.champion_id),
            })
          : t('board.replayControls.end')}
      </Text>
      <Text c="dimmed" fz="xs" ml="auto" visibleFrom="lg" style={{ flex: '0 0 auto' }}>
        <Trans i18nKey="board.replayControls.keys" components={{ kbd: <Kbd /> }} />
      </Text>
    </Group>
  )
}
