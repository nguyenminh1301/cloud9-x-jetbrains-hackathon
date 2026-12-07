import { Box, Group, Text, VisuallyHidden } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import type { DraftNextOut } from '../api/types'
import { ChampionIcon } from '../champions/ChampionIcon'
import { useChampionName } from '../champions/localNames'
import { formatPercent } from '../i18n/format'
import { LikelyNextRowsSkeleton } from '../shell/skeletons'
import { tokens } from '../theme'

const SHOWN = 5

/**
 * The next-action model's top predictions for the team about to act (spec F-5). Without a team the box still
 * shows, empty or loading, so the replay board keeps the same layout between steps.
 */
export function LikelyNext({
  teamName,
  color,
  predictions,
  loading = false,
}: {
  teamName: string | null
  color: string
  predictions: DraftNextOut['predictions']
  loading?: boolean
}) {
  const { t } = useTranslation()
  const championName = useChampionName()
  const top = Math.max(...predictions.map((p) => p.probability), 0.0001)
  return (
    <Box component="section" aria-label={t('board.likely.section')} data-tour="likely" style={{ flex: '1 1 260px', border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden' }}>
      <Text fw={600} px={16} py={10} bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }}>
        {teamName ? t('board.likely.title', { team: teamName }) : t('board.likely.titleNoTeam')}
      </Text>
      <Box component="ol" m={0} p={12} style={{ listStyle: 'none', display: 'grid', gap: 8 }}>
        {predictions.slice(0, SHOWN).map((p) => (
          <Group component="li" key={p.champion_id} gap={8} wrap="nowrap">
            <ChampionIcon name={p.name} size={24} />
            <Text fz="sm" w={110} truncate>
              {championName(p.name)}
            </Text>
            <Box style={{ flex: 1, height: 6, borderRadius: 3, background: tokens.track }}>
              <Box style={{ width: `${(p.probability / top) * 100}%`, height: '100%', borderRadius: 3, background: color }} />
            </Box>
            <Text fz="sm" w={40} ta="right" c="dimmed">
              {formatPercent(p.probability)}
            </Text>
          </Group>
        ))}
        {predictions.length === 0 && loading && (
          <>
            <VisuallyHidden aria-live="polite">{t('board.likely.loading')}</VisuallyHidden>
            <Box aria-hidden aria-busy="true" style={{ display: 'grid', gap: 8 }}>
              <LikelyNextRowsSkeleton />
            </Box>
          </>
        )}
        {predictions.length === 0 && !loading && (
          <Text c="dimmed" fz="sm" aria-live="polite">
            {t('board.likely.none')}
          </Text>
        )}
      </Box>
    </Box>
  )
}
