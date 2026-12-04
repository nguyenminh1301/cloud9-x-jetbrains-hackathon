import { Box, Group, Text } from '@mantine/core'
import type { GameOutlookOut, TeamOut } from '../api/types'
import { tokens } from '../theme'

function note(game: GameOutlookOut, first: number): string {
  if (game.game_number === first) return 'Next game'
  if (game.p_played >= 0.999) return 'Will be played'
  const value = game.p_played * 100
  return `${Number.isInteger(value) ? value : value.toFixed(1)}% chance`
}

/** The series at a glance: both teams, every game still possible and how likely it is to be played. */
export function SeriesBox({ ours, theirs, games }: { ours: TeamOut; theirs: TeamOut; games: GameOutlookOut[] }) {
  const first = games[0]?.game_number ?? 1
  return (
    <Box style={{ border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden' }}>
      <Group gap={8} px={16} py={12} bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }}>
        <Box aria-hidden w={10} h={10} style={{ borderRadius: 2, background: tokens.ours }} />
        <Text fw={600}>{ours.name}</Text>
        <Text c="dimmed">vs</Text>
        <Box aria-hidden w={10} h={10} style={{ borderRadius: 2, background: tokens.theirs }} />
        <Text fw={600}>{theirs.name}</Text>
      </Group>
      <Box
        component="ol"
        aria-label="Games"
        m={0}
        p={16}
        style={{ listStyle: 'none', display: 'grid', gridTemplateColumns: `repeat(${Math.max(games.length, 1)}, minmax(0, 1fr))`, gap: 8 }}
      >
        {games.map((game) => (
          <Box
            component="li"
            key={game.game_number}
            px={12}
            py={8}
            style={{
              borderRadius: 6,
              border: `1px solid ${game.game_number === first ? tokens.borderEmphasis : tokens.border}`,
              background: game.game_number === first ? tokens.boxHeader : 'transparent',
            }}
          >
            <Text fw={600}>Game {game.game_number}</Text>
            <Text c="dimmed" fz="xs" lh="xs">
              {note(game, first)}
            </Text>
          </Box>
        ))}
      </Box>
      <Text c="dimmed" fz="xs" px={16} pb={12}>
        No champions are locked yet. Picks entered on the series board will lock here.
      </Text>
    </Box>
  )
}
