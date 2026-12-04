import { Box, Group, Text } from '@mantine/core'
import type { RecommendationOut } from '../api/types'
import { ChampionIcon } from '../champions/ChampionIcon'
import { tokens } from '../theme'

const signed = new Intl.NumberFormat('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3, signDisplay: 'exceptZero' })

const KIND = {
  ban: { label: 'Ban', color: tokens.danger },
  take: { label: 'Take now', color: tokens.success },
  save: { label: 'Save', color: tokens.ours },
} as const

/** Ranked ban, take-now and save advice, each with the numbers behind it (spec F-6, §7.3.1). */
export function Recommendations({ items, nextGame }: { items: RecommendationOut[]; nextGame: number }) {
  return (
    <Box style={{ border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden', flex: '1 1 340px', minWidth: 0 }}>
      <Group gap={8} px={16} py={12} bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }}>
        <Text fw={600}>Recommended for game {nextGame}</Text>
      </Group>
      {items.length === 0 ? (
        <Text c="dimmed" px={16} py={12}>
          No ban, early pick or save beats playing your most comfortable champions right now.
        </Text>
      ) : (
        <Box component="ul" aria-label="Recommendations" m={0} p={0} style={{ listStyle: 'none' }}>
          {items.map((item) => {
            const kind = KIND[item.kind]
            return (
              <Box component="li" key={`${item.kind}-${item.champion_id}-${item.from_game ?? ''}`} px={16} py={12} style={{ borderBottom: `1px solid ${tokens.borderMuted}` }}>
                <Group gap={8} wrap="nowrap">
                  <Box
                    px={8}
                    h={20}
                    fz="xs"
                    fw={500}
                    style={{ display: 'inline-flex', alignItems: 'center', borderRadius: 9999, border: `1px solid ${kind.color}`, color: kind.color }}
                  >
                    {kind.label}
                  </Box>
                  <ChampionIcon name={item.name} size={22} />
                  <Text fw={600}>
                    {item.name}
                    {item.kind === 'save' && item.from_game ? ` for game ${item.from_game} or later` : ''}
                  </Text>
                  <Text ml="auto" fw={600} c={item.gain >= 0 ? tokens.success : tokens.danger} style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {signed.format(item.gain)}
                  </Text>
                </Group>
                {item.reasons.map((reason) => (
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
        Gain is the change in the expected comfort difference, summed over the games still to come, against playing comfort-first; 0.100 equals one role gaining 10 comfort points in one certain game.
      </Text>
    </Box>
  )
}
