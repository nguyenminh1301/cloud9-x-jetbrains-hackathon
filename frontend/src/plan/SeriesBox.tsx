import { useId } from 'react'
import { Box, Group, Text, UnstyledButton } from '@mantine/core'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import type { GameOutlookOut, TeamOut } from '../api/types'
import { formatNumber } from '../i18n/format'
import { TeamAvatar } from '../shell/TeamAvatar'
import { tokens } from '../theme'

function note(game: GameOutlookOut, first: number, t: TFunction): string {
  if (game.game_number === first) return t('plan.series.next')
  if (game.p_played >= 0.999) return t('plan.series.willBePlayed')
  const value = game.p_played * 100
  return t('plan.series.chance', { value: formatNumber(value, Number.isInteger(value) ? 0 : 1) })
}

/** The series at a glance: both teams, every game still possible and how likely it is to be played. */
export function SeriesBox({
  ours,
  theirs,
  games,
  lockNote,
  selected,
  onSelect,
}: {
  ours: TeamOut
  theirs: TeamOut
  games: GameOutlookOut[]
  lockNote: string
  selected: number
  onSelect: (game: number) => void
}) {
  const { t } = useTranslation()
  const first = games[0]?.game_number ?? 1
  const hintId = useId()
  return (
    <Box style={{ border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden' }}>
      <Group gap={8} px={16} py={12} bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }}>
        <TeamAvatar name={ours.name} league={ours.league} ring={tokens.ours} decorative />
        <Text fw={600}>{ours.name}</Text>
        <Text c="dimmed">{t('common.vs')}</Text>
        <TeamAvatar name={theirs.name} league={theirs.league} ring={tokens.theirs} decorative />
        <Text fw={600}>{theirs.name}</Text>
      </Group>
      <Box
        component="ol"
        aria-label={t('common.games')}
        m={0}
        p={16}
        style={{ listStyle: 'none', display: 'grid', gridTemplateColumns: `repeat(${Math.max(games.length, 1)}, minmax(0, 1fr))`, gap: 8 }}
      >
        {games.map((game) => {
          const isSelected = game.game_number === selected
          return (
            <Box component="li" key={game.game_number}>
              <UnstyledButton
                type="button"
                aria-pressed={isSelected}
                aria-describedby={hintId}
                data-selected={isSelected ? 'true' : undefined}
                onClick={() => onSelect(game.game_number)}
                px={isSelected ? 11 : 12}
                py={isSelected ? 7 : 8}
                w="100%"
                style={{
                  display: 'block',
                  textAlign: 'left',
                  borderRadius: 6,
                  border: `${isSelected ? 2 : 1}px solid ${isSelected ? tokens.borderEmphasis : tokens.border}`,
                  background: isSelected ? tokens.boxHeader : 'transparent',
                }}
              >
                <Text fw={isSelected ? 800 : 600}>{t('plan.series.game', { n: game.game_number })}</Text>
                <Text c="dimmed" fz="xs" lh="xs">
                  {game.game_number === first && !isSelected && (
                    <span aria-hidden style={{ color: tokens.borderEmphasis }}>
                      {'● '}
                    </span>
                  )}
                  {note(game, first, t)}
                </Text>
              </UnstyledButton>
            </Box>
          )
        })}
      </Box>
      {games.length > 0 && (
        <Text id={hintId} c="dimmed" fz="xs" px={16} pb={4}>
          {t('plan.series.hint')}
        </Text>
      )}
      <Text c="dimmed" fz="xs" px={16} pb={12}>
        {lockNote}
      </Text>
    </Box>
  )
}
