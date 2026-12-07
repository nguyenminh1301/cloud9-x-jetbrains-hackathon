import { Box, Text } from '@mantine/core'
import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { FlexPickOut, PickCountOut, PocketPickOut, TeamTendenciesOut } from '../api/types'
import { ChampionIcon } from '../champions/ChampionIcon'
import { useChampionName } from '../champions/localNames'
import { TendenciesSkeleton } from '../shell/skeletons'
import { tokens } from '../theme'

const MISSING = '–'
const numeric = { fontVariantNumeric: 'tabular-nums' } as const

function Champion({ name, size }: { name: string; size: number }) {
  const championName = useChampionName()
  return (
    <Box style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
      {/* The name follows the icon, so the icon would only make a screen reader say it twice. */}
      <Box aria-hidden style={{ display: 'inline-flex' }}>
        <ChampionIcon name={name} size={size} />
      </Box>
      <Text span fz="sm">
        {championName(name)}
      </Text>
    </Box>
  )
}

interface TendencyListProps<T> {
  title: string
  items: T[]
  /** A stable key for one entry. */
  keyOf: (item: T) => string
  /** The entry's main content, on the left. */
  label: (item: T) => ReactNode
  /** The entry's figure, on the right; an entry whose label already holds its figure leaves it out. */
  figure?: (item: T) => ReactNode
  gap: number
}

/** One titled list; an empty list shows a dash instead of an empty box. */
function TendencyList<T>({ title, items, keyOf, label, figure, gap }: TendencyListProps<T>) {
  const headingId = useId()
  return (
    <Box role="group" aria-labelledby={headingId} mt={gap} className="tendency-list">
      <Text id={headingId} fw={600} fz="sm" mb={4}>
        {title}
      </Text>
      {items.length === 0 ? (
        <Text c="dimmed" fz="sm">
          {MISSING}
        </Text>
      ) : (
        <Box
          component="ul"
          aria-labelledby={headingId}
          m={0}
          p={0}
          style={{ listStyle: 'none', display: 'flex', flexDirection: 'column' }}
        >
          {items.map((item) => (
            <Box
              component="li"
              key={keyOf(item)}
              py={4}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                borderBottom: `1px solid ${tokens.borderMuted}`,
              }}
            >
              {label(item)}
              {figure && (
                <Text span fz="sm" ta="right" style={numeric}>
                  {figure(item)}
                </Text>
              )}
            </Box>
          ))}
        </Box>
      )}
    </Box>
  )
}

interface DraftTendenciesProps {
  teamName: string
  tendencies: TeamTendenciesOut
  /** A tighter layout without the box padding and divider, for the printed dossier. */
  compact?: boolean
}

/** How a team drafts: its first picks (drafting first and second), last picks, flex picks and pocket picks. */
export function DraftTendencies({ teamName, tendencies, compact = false }: DraftTendenciesProps) {
  const { t } = useTranslation()
  const iconSize = compact ? 20 : 24
  const gap = compact ? 6 : 12

  const pickList = (title: string, items: PickCountOut[]) => (
    <TendencyList
      title={title}
      items={items}
      keyOf={(p) => p.champion_id}
      label={(p) => <Champion name={p.champion_name} size={iconSize} />}
      figure={(p) => t('common.rateOf', { taken: p.games, games: p.of })}
      gap={gap}
    />
  )

  const roleGames = (flex: FlexPickOut) =>
    flex.roles
      .map((r) => t('scout.tendencies.roleGames', { role: t(`common.role.${r.role}`, { defaultValue: r.role }), games: r.games }))
      .join(' · ')

  return (
    <Box
      component="section"
      aria-label={t('scout.tendencies.section', { team: teamName })}
      data-compact={compact ? 'true' : undefined}
      px={compact ? 0 : 16}
      py={compact ? 0 : 12}
      style={compact ? undefined : { borderBottom: `1px solid ${tokens.borderMuted}` }}
    >
      <Text fw={600} mb={compact ? 0 : 4} className="dossier-box-title">
        {t('scout.tendencies.title')}
      </Text>
      {tendencies.games === 0 && (
        <Text c="dimmed" fz="sm">
          {t('common.noGames')}
        </Text>
      )}
      {/* A plain block on screen; the printed dossier lays the lists out as a grid (see dossier.css). */}
      <Box className="tendency-lists">
        {pickList(t('scout.tendencies.firstPickFirst'), tendencies.first_picks_drafting_first)}
        {pickList(t('scout.tendencies.firstPickSecond'), tendencies.first_picks_drafting_second)}
        {pickList(t('scout.tendencies.lastPick'), tendencies.last_picks)}
        <TendencyList
          title={t('scout.tendencies.flexPicks')}
          items={tendencies.flex_picks}
          keyOf={(f) => f.champion_id}
          label={(f) => <Champion name={f.champion_name} size={iconSize} />}
          figure={roleGames}
          gap={gap}
        />
        <TendencyList<PocketPickOut>
          title={t('scout.tendencies.pocketPicks')}
          items={tendencies.pocket_picks}
          keyOf={(p) => `${p.player_id}-${p.champion_id}`}
          label={(p) => (
            <Box style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0, flexWrap: 'wrap' }}>
              <Text span fz="sm" fw={500}>
                {p.player_name}
              </Text>
              <Text span c="dimmed" fz="sm">
                ·
              </Text>
              <Champion name={p.champion_name} size={iconSize} />
              <Text span c="dimmed" fz="sm">
                ·
              </Text>
              <Text span fz="sm" style={numeric}>
                {t('scout.tendencies.pocketRecord', { wins: p.wins, games: p.games })}
              </Text>
            </Box>
          )}
          gap={gap}
        />
      </Box>
    </Box>
  )
}

/** The named box a screen reader finds while a team's tendencies load, marked busy until they arrive. */
export function DraftTendenciesLoading({ teamName, compact = false }: { teamName: string; compact?: boolean }) {
  const { t } = useTranslation()
  return <TendenciesSkeleton compact={compact} label={t('scout.tendencies.section', { team: teamName })} />
}
