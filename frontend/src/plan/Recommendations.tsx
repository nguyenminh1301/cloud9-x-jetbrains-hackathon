import { Box, Group, Text } from '@mantine/core'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import type { RecommendationOut } from '../api/types'
import { ChampionIcon } from '../champions/ChampionIcon'
import { useChampionName } from '../champions/localNames'
import i18n from '../i18n'
import { formatNumber, reasonText } from '../i18n/format'
import { tokens } from '../theme'

const signedGain = (gain: number) =>
  new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 3, maximumFractionDigits: 3, signDisplay: 'exceptZero' }).format(gain)

const KIND = {
  ban: { label: 'plan.recs.ban', color: tokens.danger },
  take: { label: 'plan.recs.take', color: tokens.success },
  save: { label: 'plan.recs.save', color: tokens.ours },
} as const

const KNOWN_REASONS = ['comfort', 'exhausted']

/** The reasons as sentences in the active language; a kind this version cannot render keeps the server's English text. */
function reasonLines(item: RecommendationOut, t: TFunction): string[] {
  const items = item.reason_items ?? []
  if (items.length === 0) return item.reasons
  return items.map((reason, i) => (KNOWN_REASONS.includes(reason.kind) ? reasonText(reason, t) : (item.reasons[i] ?? '')))
}

/** Ranked ban, take-now and save advice, each with the numbers behind it (spec F-6, §7.3.1). */
export function Recommendations({ items, nextGame }: { items: RecommendationOut[]; nextGame: number }) {
  const { t } = useTranslation()
  const championName = useChampionName()
  return (
    <Box style={{ border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden', flex: '1 1 340px', minWidth: 0 }}>
      <Group gap={8} px={16} py={12} bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }}>
        <Text fw={600} className="dossier-box-title">
          {t('plan.recs.title', { game: nextGame })}
        </Text>
      </Group>
      {items.length === 0 ? (
        <Text c="dimmed" px={16} py={12}>
          {t('plan.recs.empty')}
        </Text>
      ) : (
        <Box component="ul" aria-label={t('plan.recs.list')} m={0} p={0} style={{ listStyle: 'none' }}>
          {items.map((item) => {
            const kind = KIND[item.kind]
            return (
              <Box component="li" className="recommendation" key={`${item.kind}-${item.champion_id}-${item.from_game ?? ''}`} px={16} py={12} style={{ borderBottom: `1px solid ${tokens.borderMuted}` }}>
                <Group gap={8} wrap="nowrap">
                  <Box
                    px={8}
                    h={20}
                    fz="xs"
                    fw={500}
                    style={{ display: 'inline-flex', alignItems: 'center', borderRadius: 9999, border: `1px solid ${kind.color}`, color: kind.color }}
                  >
                    {t(kind.label)}
                  </Box>
                  <ChampionIcon name={item.name} size={22} />
                  <Text fw={600}>
                    {item.kind === 'save' && item.from_game ? t('plan.recs.saveFrom', { name: championName(item.name), game: item.from_game }) : championName(item.name)}
                  </Text>
                  <Text ml="auto" fw={600} c={item.gain >= 0 ? tokens.success : tokens.danger} style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {signedGain(item.gain)}
                  </Text>
                </Group>
                {reasonLines(item, t).map((reason) => (
                  <Text key={reason} c="dimmed" mt={4}>
                    {reason}
                  </Text>
                ))}
              </Box>
            )
          })}
        </Box>
      )}
      <Text c="dimmed" fz="xs" px={16} py={12}>
        {t('plan.recs.gainNote', { unit: formatNumber(0.1, 3), points: formatNumber(10) })}
      </Text>
    </Box>
  )
}
