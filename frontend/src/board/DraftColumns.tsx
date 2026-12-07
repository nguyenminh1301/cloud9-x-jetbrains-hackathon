import { Box, Group, Skeleton, Text } from '@mantine/core'
import { motion } from 'motion/react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { DraftNextOut } from '../api/types'
import { ChampionIcon } from '../champions/ChampionIcon'
import { useChampionName } from '../champions/localNames'
import type { BoardGame } from '../series/board'
import { tokens } from '../theme'

const SLOTS = 5

interface Side {
  teamId: string
  name: string
  color: string
}

function Slot({ label, number, champion, next, compact = false, loading = false }: { label: string; number: number; champion: string | null; next: boolean; compact?: boolean; loading?: boolean }) {
  const championName = useChampionName()
  // A slot filled after it first appeared fades in; one already filled on arrival (or in a replay jump) is shown at once.
  const filledOnArrival = useRef(champion)
  const fadeIn = champion !== null && champion !== filledOnArrival.current
  return (
    <Group
      gap={8}
      h={40}
      px={8}
      wrap="nowrap"
      data-next={next}
      style={{
        border: `1px solid ${next ? tokens.attention : tokens.borderMuted}`,
        background: next ? '#2b2410' : 'transparent',
        borderRadius: 6,
      }}
    >
      <motion.div
        key={champion ?? 'empty'}
        initial={fadeIn ? { opacity: 0 } : false}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.18, ease: 'easeOut' }}
        style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}
      >
        {champion && loading ? (
          // The champion's name is still being fetched; the slot keeps its size.
          <Skeleton circle height={24} width={24} style={{ flex: 'none' }} />
        ) : champion ? (
          <ChampionIcon name={champion} size={24} />
        ) : (
          !compact && <Box w={24} />
        )}
        {/* Ban slots are narrow: they show the icon alone, or the ban number while empty. */}
        {(!compact || !champion) && !(champion && loading) && (
          <Text fz="sm" c={champion ? undefined : 'dimmed'} truncate aria-label={compact ? label : undefined}>
            {champion ? championName(champion) : compact ? number : label}
          </Text>
        )}
      </motion.div>
    </Group>
  )
}

function Column({ side, game, step, names, loading }: { side: Side; game: BoardGame; step: DraftNextOut['step']; names: Map<string, string>; loading: boolean }) {
  const { t } = useTranslation()
  const mine = game.actions.filter((a) => a.team_id === side.teamId)
  const bans = mine.filter((a) => a.action === 'ban').map((a) => names.get(a.champion_id) ?? a.champion_id)
  const picks = mine.filter((a) => a.action === 'pick').map((a) => names.get(a.champion_id) ?? a.champion_id)
  const nextBan = step?.team_id === side.teamId && step.action === 'ban' ? bans.length : -1
  const nextPick = step?.team_id === side.teamId && step.action === 'pick' ? picks.length : -1
  const blue = game.blue === side.teamId
  const first = game.first === side.teamId
  const sideLabel = t(blue ? (first ? 'board.draft.blueFirst' : 'board.draft.blue') : first ? 'board.draft.redFirst' : 'board.draft.red')
  return (
    <Box
      component="section"
      aria-label={t('board.draft.section', { team: side.name })}
      style={{ flex: '1 1 260px', border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden' }}
    >
      <Group gap={8} px={16} py={10} bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }}>
        <Box aria-hidden w={10} h={10} style={{ borderRadius: 2, background: side.color }} />
        <Text fw={600}>{side.name}</Text>
        <Text c="dimmed" fz="sm" ml="auto">
          {sideLabel}
        </Text>
      </Group>
      <Box p={12} style={{ display: 'grid', gap: 6 }}>
        <Text c="dimmed" fz="xs">
          {t('board.draft.bans')}
        </Text>
        <Box style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 6 }}>
          {Array.from({ length: SLOTS }, (_, i) => (
            <Slot key={i} label={t('board.draft.banSlot', { n: i + 1 })} number={i + 1} champion={bans[i] ?? null} next={i === nextBan} compact loading={loading} />
          ))}
        </Box>
        <Text c="dimmed" fz="xs" mt={6}>
          {t('board.draft.picks')}
        </Text>
        {Array.from({ length: SLOTS }, (_, i) => (
          <Slot key={i} label={t('board.draft.pickSlot', { n: i + 1 })} number={i + 1} champion={picks[i] ?? null} next={i === nextPick} loading={loading} />
        ))}
      </Box>
    </Box>
  )
}

/** Both teams' bans and picks for one game; the slot to fill next is outlined. */
export function DraftColumns({
  game,
  ours,
  theirs,
  step,
  names,
  loading = false,
}: {
  game: BoardGame
  ours: Side
  theirs: Side
  step: DraftNextOut['step']
  names: Map<string, string>
  /** The champion names are still loading, so filled slots show a placeholder instead of an id. */
  loading?: boolean
}) {
  return (
    <Group align="stretch" gap="md" wrap="wrap" data-tour="draft">
      <Column side={ours} game={game} step={step} names={names} loading={loading} />
      <Column side={theirs} game={game} step={step} names={names} loading={loading} />
    </Group>
  )
}
