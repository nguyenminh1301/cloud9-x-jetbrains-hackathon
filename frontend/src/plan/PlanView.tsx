import { Box, Button, Group, SegmentedControl, Select, Skeleton, Text } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { usePlan, useTeams } from '../api/hooks'
import { NextStep } from '../guide/NextStep'
import { formatNumber } from '../i18n/format'
import { ErrorHint } from '../scout/TeamColumn'
import { hasRecording } from '../series/board'
import { useSeries } from '../series/SeriesContext'
import { EmptyTeams } from '../shell/EmptyTeams'
import { focusNextPageHeading } from '../shell/arrival'
import { PageHeader } from '../shell/PageHeader'
import { useRoute } from '../shell/router'
import { tokens } from '../theme'
import { ComfortMatrix } from './ComfortMatrix'
import { PrepBrief } from './PrepBrief'
import { PRESETS } from './presets'
import { Recommendations } from './Recommendations'
import { SeriesBox } from './SeriesBox'
import { useBriefRequest, usePlanRequest } from './usePlanRequest'

/** Spec F-7: how both pools drain over the series, and what to ban, take now or save. */
export function PlanView() {
  const { t } = useTranslation()
  const { ours, opponent, bestOf, preset, board, setBestOf, setPreset } = useSeries()
  const [, setPage] = useRoute()
  // The button disappears with this page, so the dossier takes keyboard focus on its heading.
  const openDossier = () => {
    focusNextPageHeading()
    setPage('dossier')
  }
  const teams = useTeams()
  // Recorded games were checked against the current format and rules; changing either needs a restart on the board.
  const recording = hasRecording(board)
  const finishedPicks = board.games.filter((g) => g.winner).flatMap((g) => g.actions.filter((a) => a.action === 'pick')).length
  const lockNote =
    finishedPicks === 0
      ? t('plan.lock.none')
      : preset === 'off'
        ? t('plan.lock.standard')
        : t(preset === 'soft' ? 'plan.lock.soft' : preset === 'hard-final-reset' ? 'plan.lock.hardFinalReset' : 'plan.lock.hard', {
            picks: finishedPicks,
          })
  // The plan follows the games recorded on the series board, and a replay's point in time.
  const request = usePlanRequest()
  const plan = usePlan(request)
  const briefRequest = useBriefRequest(request)
  const byId = (id: string | null) => teams.data?.find((t) => t.team_id === id) ?? null
  const ourTeam = byId(ours)
  const theirTeam = byId(opponent)
  const controls = (
    <>
      <span title={!ours || !opponent ? t('dossier.needTeams') : undefined}>
        <Button variant="default" disabled={!ours || !opponent} onClick={openDossier}>
          {t('dossier.open')}
        </Button>
      </span>
      <SegmentedControl
        aria-label={t('plan.format')}
        value={String(bestOf)}
        disabled={recording}
        onChange={(v) => setBestOf(Number(v))}
        data={[
          { value: '1', label: t('plan.bestOf', { n: 1 }) },
          { value: '3', label: t('plan.bestOf', { n: 3 }) },
          { value: '5', label: t('plan.bestOf', { n: 5 }) },
        ]}
      />
      <Select
        aria-label={t('plan.rules')}
        data={PRESETS.map((p) => ({ value: p.value, label: t(p.label) }))}
        value={preset}
        onChange={(v) => v && setPreset(v)}
        allowDeselect={false}
        w={200}
        disabled={recording}
      />
    </>
  )
  return (
    <>
      <PageHeader title={t('plan.title')} subtitle={t('plan.subtitle')} right={controls} />
      {!ours || !opponent ? (
        <EmptyTeams />
      ) : !request ? (
        <Box p="xl" style={{ border: `1px dashed ${tokens.border}`, borderRadius: 6 }}>
          <Text c="dimmed">{t('plan.seriesOver')}</Text>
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
          {briefRequest && <PrepBrief key={JSON.stringify(briefRequest)} request={briefRequest} stale={plan.isPlaceholderData} />}
          <Text c="dimmed" fz="xs">
            {t('plan.simulated', { playouts: plan.data.playouts, seconds: formatNumber(plan.data.seconds, 1) })}
          </Text>
          <NextStep page="plan" />
        </>
      )}
    </>
  )
}
