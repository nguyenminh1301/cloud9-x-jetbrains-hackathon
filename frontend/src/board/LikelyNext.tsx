import { Box, Group, Text } from '@mantine/core'
import type { DraftNextOut } from '../api/types'
import { ChampionIcon } from '../champions/ChampionIcon'
import { tokens } from '../theme'

const SHOWN = 5

/** The next-action model's top predictions for the team about to act (spec F-5). */
export function LikelyNext({ teamName, color, predictions }: { teamName: string; color: string; predictions: DraftNextOut['predictions'] }) {
  const top = Math.max(...predictions.map((p) => p.probability), 0.0001)
  return (
    <Box component="section" aria-label="Likely next" style={{ flex: '1 1 260px', border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden' }}>
      <Text fw={600} px={16} py={10} bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }}>
        Most likely next for {teamName}
      </Text>
      <Box component="ol" m={0} p={12} style={{ listStyle: 'none', display: 'grid', gap: 8 }}>
        {predictions.slice(0, SHOWN).map((p) => (
          <Group component="li" key={p.champion_id} gap={8} wrap="nowrap">
            <ChampionIcon name={p.name} size={24} />
            <Text fz="sm" w={110} truncate>
              {p.name}
            </Text>
            <Box style={{ flex: 1, height: 6, borderRadius: 3, background: tokens.track }}>
              <Box style={{ width: `${(p.probability / top) * 100}%`, height: '100%', borderRadius: 3, background: color }} />
            </Box>
            <Text fz="sm" w={40} ta="right" c="dimmed">
              {Math.round(p.probability * 100)}%
            </Text>
          </Group>
        ))}
        {predictions.length === 0 && (
          <Text c="dimmed" fz="sm">
            No prediction for this step.
          </Text>
        )}
      </Box>
    </Box>
  )
}
