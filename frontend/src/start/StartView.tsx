import { useMediaQuery } from '@mantine/hooks'
import { Box, Button, Group, NativeSelect, SimpleGrid, Text, Title } from '@mantine/core'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useSeriesList, useTeams } from '../api/hooks'
import { useGuide } from '../guide/GuideContext'
import i18n, { LOCALES, LOCALE_NAMES, setLocale, type Locale } from '../i18n'
import { setRole } from '../prefs/role'
import { ErrorHint } from '../scout/TeamColumn'
import { BoardIcon, ScoutIcon } from '../shell/icons'
import { RecentSeriesSkeleton } from '../shell/skeletons'
import { PageHeader } from '../shell/PageHeader'
import { useRoute } from '../shell/router'
import { tokens } from '../theme'
import { DEFAULT_TEAM, pickFeatured } from './featured'
import { RecentSeries } from './RecentSeries'

const RECENT_COUNT = 8
const CHECKLIST_STEPS = 4

interface CardProps {
  icon: ReactNode
  title: string
  body: string
  action: string
  note: string
  onAction: () => void
  disabled?: boolean
  noteId?: string
}

function RoleCard({ icon, title, body, action, note, onAction, disabled, noteId }: CardProps) {
  return (
    <Box style={{ border: `1px solid ${tokens.border}`, borderRadius: 8, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <Box p={20} style={{ flex: 1 }}>
        <Box
          w={32}
          h={32}
          mb={12}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${tokens.border}`, borderRadius: 6, background: tokens.boxHeader }}
        >
          {icon}
        </Box>
        <Title order={3} fz="md" mb={4}>
          {title}
        </Title>
        <Text c="dimmed" fz="sm">
          {body}
        </Text>
      </Box>
      <Group gap="md" px={20} py={12} wrap="wrap" bg={tokens.boxHeader} style={{ borderTop: `1px solid ${tokens.border}` }}>
        {/* Unavailable stays focusable so keyboard users find it and its explanation; it just does nothing. */}
        <Button
          onClick={disabled ? undefined : onAction}
          aria-disabled={disabled || undefined}
          data-disabled={disabled || undefined}
          aria-describedby={disabled ? noteId : undefined}
        >
          {action}
        </Button>
        <Text c="dimmed" fz="xs" id={noteId}>
          {note}
        </Text>
      </Group>
    </Box>
  )
}

/** The page a new visitor lands on: who are you, in which language, and where to begin. */
export function StartView() {
  const { t } = useTranslation()
  const [, setPage] = useRoute()
  const guide = useGuide()
  const teams = useTeams()
  const teamId = teams.data?.find((team) => team.name === DEFAULT_TEAM)?.team_id ?? null
  const wide = useMediaQuery('(min-width: 900px)')
  const own = useSeriesList(teamId)
  const all = useSeriesList(null)

  // Without the default team there are no own series; the unfiltered list would otherwise stand in for them.
  const ownSeries = teamId === null ? [] : (own.data ?? [])
  const ownFailed = teamId !== null && own.isError
  const ownLoading = teams.isPending || (teamId !== null && own.isPending)
  const playerLoading = ownLoading || all.isPending
  const playerFailed = teams.isError || ownFailed || all.isError
  const featured = playerFailed || playerLoading ? null : pickFeatured(ownSeries, all.data ?? [])
  const noSeries = !playerFailed && !playerLoading && featured === null

  const chooseCoach = () => {
    setRole('coach')
    setPage('scout')
  }
  const watchSeries = () => {
    if (!featured) return
    setRole('player')
    // The tour runs once; after that the featured series opens as a plain replay until the guide is restarted.
    if (guide.state.tourSeen) guide.openReplay(featured.series_id)
    else guide.requestTour(featured.series_id)
    setPage('board')
  }
  const replay = (seriesId: string) => {
    guide.openReplay(seriesId)
    setPage('board')
  }

  const note = featured
    ? featured.league
      ? t('start.player.note', { n: featured.best_of, league: featured.league })
      : t('start.player.noteNoLeague', { n: featured.best_of })
    : playerFailed
      ? t('start.player.failed')
      : noSeries
        ? t('start.player.empty')
        : ''

  return (
    <>
      <PageHeader title={t('start.title')} subtitle={t('start.subtitle')} />
      <Group justify="space-between" align="flex-end" wrap="wrap">
        <Title order={2} fz="lg">
          {t('start.question')}
        </Title>
        <NativeSelect
          label={t('start.language')}
          value={i18n.language}
          data={LOCALES.map((locale) => ({ value: locale, label: LOCALE_NAMES[locale] }))}
          onChange={(event) => setLocale(event.currentTarget.value as Locale)}
        />
      </Group>
      <SimpleGrid cols={wide ? 2 : 1} spacing="md">
        <RoleCard
          icon={<BoardIcon />}
          title={t('start.player.title')}
          body={t('start.player.body', { team: DEFAULT_TEAM })}
          action={t('start.player.action')}
          note={note}
          onAction={watchSeries}
          disabled={featured === null}
          noteId="start-player-note"
        />
        <RoleCard
          icon={<ScoutIcon />}
          title={t('start.coach.title')}
          body={t('start.coach.body')}
          action={t('start.coach.action')}
          note={t('start.coach.note', { n: CHECKLIST_STEPS })}
          onAction={chooseCoach}
        />
      </SimpleGrid>
      {playerFailed && <ErrorHint error={teams.error ?? (ownFailed ? own.error : null) ?? all.error} />}
      <Group gap={4}>
        <Text c="dimmed" fz="sm">
          {t('start.remembered')}
        </Text>
        <Button variant="subtle" size="compact-sm" onClick={guide.restart}>
          {t('start.restart')}
        </Button>
      </Group>
      {all.isPending ? (
        <RecentSeriesSkeleton rows={RECENT_COUNT} />
      ) : all.data && all.data.length > 0 ? (
        <RecentSeries series={all.data.slice(0, RECENT_COUNT)} onReplay={replay} />
      ) : (
        all.data && <Text c="dimmed">{t('start.recent.empty')}</Text>
      )}
    </>
  )
}
