import { Box, Group, Text } from '@mantine/core'
import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { RegionCountOut, TeamEarlyGameOut } from '../api/types'
import { formatPercent } from '../i18n/format'
import { EarlyGameSkeleton } from '../shell/skeletons'
import { tokens } from '../theme'
import { clock } from './format'

/** The first part of a game that the fight map covers, in minutes (the backend's FIGHT_WINDOW_S). */
const FIGHT_WINDOW_MINUTES = 15
/** The time before which the jungler's first gank is looked for, in seconds (the backend's GANK_WINDOW_S). */
const GANK_WINDOW_S = 480

const MISSING = '–'
const numeric = { fontVariantNumeric: 'tabular-nums' } as const
const DOT_OPACITY = 0.55
const DOT_RADIUS = 1.2

/** The regions in the order they are listed. The base is listed only when it has something to show. */
const REGIONS = ['top', 'mid', 'bot', 'jungle', 'base'] as const

const round = (value: number) => Math.round(value * 100) / 100

/** The map is a square drawn in a 100 by 100 box. The data has v pointing up, so the y axis is flipped here only. */
function FightMap({ points, size, label }: { points: TeamEarlyGameOut['points']; size: number; label: string }) {
  const line = { fill: 'none', strokeWidth: 0.8, strokeLinejoin: 'round', strokeLinecap: 'round' } as const
  return (
    <svg role="img" aria-label={label} viewBox="0 0 100 100" width={size} height={size} style={{ flex: 'none' }}>
      <rect data-part="outline" x={0.5} y={0.5} width={99} height={99} fill={tokens.panel} stroke={tokens.borderEmphasis} strokeWidth={1} />
      <line data-part="river" x1={0} y1={0} x2={100} y2={100} stroke={tokens.border} strokeWidth={3} opacity={0.6} />
      <polyline data-part="lane-top" points="0,100 0,0 100,0" stroke={tokens.muted} {...line} />
      <line data-part="lane-mid" x1={0} y1={100} x2={100} y2={0} stroke={tokens.muted} {...line} />
      <polyline data-part="lane-bot" points="0,100 100,100 100,0" stroke={tokens.muted} {...line} />
      <path data-part="base-ours" d="M 0 85 A 15 15 0 0 1 15 100" stroke={tokens.ours} {...line} strokeWidth={1.5} />
      <path data-part="base-theirs" d="M 100 15 A 15 15 0 0 1 85 0" stroke={tokens.theirs} {...line} strokeWidth={1.5} />
      {points.map((p, i) => (
        <circle
          key={i}
          data-kind={p.kind}
          cx={round(p.u * 100)}
          cy={round(100 - p.v * 100)}
          r={DOT_RADIUS}
          fill={p.kind === 'kill' ? tokens.ours : tokens.theirs}
          fillOpacity={DOT_OPACITY}
        />
      ))}
    </svg>
  )
}

function LegendItem({ color, children }: { color: string; children: ReactNode }) {
  return (
    <Group gap={6} wrap="nowrap">
      <Box aria-hidden w={10} h={10} style={{ borderRadius: '50%', background: color, opacity: 0.85 }} />
      <Text span fz="xs" c="dimmed">
        {children}
      </Text>
    </Group>
  )
}

interface ShareListProps {
  title: string
  rows: { region: string; figure: ReactNode }[]
}

/** A titled list of region shares; an empty one shows a dash instead of a list. */
function ShareList({ title, rows }: ShareListProps) {
  const { t } = useTranslation()
  const headingId = useId()
  return (
    <Box role="group" aria-labelledby={headingId} mt={8} className="tendency-list">
      <Text id={headingId} fw={600} fz="sm" mb={4}>
        {title}
      </Text>
      {rows.length === 0 ? (
        <Text c="dimmed" fz="sm">
          {MISSING}
        </Text>
      ) : (
        <Box component="ul" aria-labelledby={headingId} m={0} p={0} style={{ listStyle: 'none', display: 'flex', flexDirection: 'column' }}>
          {rows.map((row) => (
            <Box
              component="li"
              key={row.region}
              py={4}
              style={{ display: 'flex', justifyContent: 'space-between', gap: 12, borderBottom: `1px solid ${tokens.borderMuted}` }}
            >
              <Text span fz="sm">
                {t(`scout.earlyGame.region.${row.region}`, { defaultValue: row.region })}
              </Text>
              <Text span fz="sm" ta="right" style={numeric}>
                {row.figure}
              </Text>
            </Box>
          ))}
        </Box>
      )}
    </Box>
  )
}

/** The regions to list: the four lanes and the jungle always, the base only when it is not zero. */
function listed(counts: RegionCountOut[]): RegionCountOut[] {
  const byRegion = new Map(counts.map((c) => [c.region, c.count]))
  return REGIONS.filter((region) => region !== 'base' || (byRegion.get('base') ?? 0) > 0).map((region) => ({
    region,
    count: byRegion.get(region) ?? 0,
  }))
}

interface EarlyGameProps {
  teamName: string
  earlyGame: TeamEarlyGameOut
  /** A smaller map and a tighter layout without the box padding and divider, for the printed dossier. */
  compact?: boolean
}

/** Where a team fights in the first minutes, and how its jungler opens: a fight map and the lines behind it. */
export function EarlyGame({ teamName, earlyGame, compact = false }: EarlyGameProps) {
  const { t } = useTranslation()
  const empty = earlyGame.games === 0
  // The counts are the totals of the window; the dots may be a sample of them (points_total counts kills and deaths).
  const killTotal = earlyGame.kill_regions.reduce((sum, r) => sum + r.count, 0)
  const deaths = Math.max(earlyGame.points_total - killTotal, 0)
  const shown = earlyGame.points.length
  const sampled = shown < earlyGame.points_total
  const time = (seconds: number | null) => (seconds === null ? MISSING : clock(seconds))
  const ganks = earlyGame.first_gank_games
  const gankWindow = clock(GANK_WINDOW_S)

  const gankRows = ganks === 0 ? [] : listed(earlyGame.first_gank).map((r) => ({
    region: r.region,
    figure: t('common.rateOf', { taken: r.count, games: ganks }),
  }))
  const killRows = killTotal === 0 ? [] : listed(earlyGame.kill_regions).map((r) => ({
    region: r.region,
    figure: (
      <>
        {formatPercent(r.count / killTotal)}
        <Text span c="dimmed" fz="xs" ml={6}>
          {t('common.rateOf', { taken: r.count, games: killTotal })}
        </Text>
      </>
    ),
  }))

  return (
    <Box
      component="section"
      aria-label={t('scout.earlyGame.section', { team: teamName })}
      data-compact={compact ? 'true' : undefined}
      px={compact ? 0 : 16}
      py={compact ? 0 : 12}
      style={compact ? undefined : { borderBottom: `1px solid ${tokens.borderMuted}` }}
    >
      <Text fw={600} mb={4} className="dossier-box-title">
        {t('scout.earlyGame.title')}
      </Text>
      {empty && (
        <Text c="dimmed" fz="sm">
          {t('common.noGames')}
        </Text>
      )}
      {/* Wraps on screen, where the column is narrow; the printed dossier keeps the map beside the lines (dossier.css). */}
      <Box className="early-game-body" style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start', marginTop: 8 }}>
        <Box className="early-game-map" style={{ flex: 'none' }}>
          <FightMap
            points={earlyGame.points}
            size={compact ? 180 : 240}
            label={t(sampled ? 'scout.earlyGame.mapSampled' : 'scout.earlyGame.map', {
              kills: t('scout.earlyGame.killCount', { count: killTotal }),
              deaths: t('scout.earlyGame.deathCount', { count: deaths }),
              minutes: FIGHT_WINDOW_MINUTES,
              shown,
              total: earlyGame.points_total,
            })}
          />
          <Group gap={16} mt={6}>
            <LegendItem color={tokens.ours}>{t('scout.earlyGame.kills')}</LegendItem>
            <LegendItem color={tokens.theirs}>{t('scout.earlyGame.deaths')}</LegendItem>
          </Group>
          {sampled && (
            <Text c="dimmed" fz="xs" mt={4}>
              {t('scout.earlyGame.sampled', { shown, total: earlyGame.points_total })}
            </Text>
          )}
        </Box>
        <Box className="early-game-lines" style={{ flex: '1 1 200px', minWidth: 0 }}>
          <Text fz="sm" style={numeric}>
            {empty
              ? t('scout.earlyGame.firstBloodNone', { value: MISSING })
              : t('scout.earlyGame.firstBlood', {
                  taken: earlyGame.first_blood.taken,
                  count: earlyGame.first_blood.games,
                  time: time(earlyGame.first_blood_time_s),
                })}
          </Text>
          <ShareList title={t('scout.earlyGame.firstGank', { time: gankWindow })} rows={gankRows} />
          <Text c="dimmed" fz="sm" mt={4} style={numeric}>
            {t('scout.earlyGame.median', { time: time(earlyGame.first_gank_time_s) })}
          </Text>
          <Text fz="sm" mt={4} style={numeric}>
            {empty
              ? t('scout.earlyGame.noGankNone', { time: gankWindow, value: MISSING })
              : t('scout.earlyGame.noGank', { time: gankWindow, count: earlyGame.no_early_gank })}
          </Text>
          <ShareList title={t('scout.earlyGame.killRegions', { minutes: FIGHT_WINDOW_MINUTES })} rows={killRows} />
        </Box>
      </Box>
    </Box>
  )
}

/** The named box a screen reader finds while a team's early game loads, marked busy until it arrives. */
export function EarlyGameLoading({ teamName, compact = false }: { teamName: string; compact?: boolean }) {
  const { t } = useTranslation()
  return <EarlyGameSkeleton compact={compact} label={t('scout.earlyGame.section', { team: teamName })} />
}
