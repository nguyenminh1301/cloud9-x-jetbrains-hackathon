import { Box, Group, Skeleton, VisuallyHidden, type BoxProps } from '@mantine/core'
import type { CSSProperties, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { tokens } from '../theme'

// Each skeleton mirrors the markup of the content it stands in for (same paddings, row heights and flex bases), so the
// page does not move when the data arrives. Heights are the rendered heights of the real rows at the default font size.

const ROW_RULE = `1px solid ${tokens.borderMuted}`

interface LoadingRegionProps extends BoxProps {
  /** Names the region for a screen reader, as the loaded section will be named. */
  label?: string
  component?: 'div' | 'section'
  style?: CSSProperties
  children: ReactNode
}

/** Wraps skeleton shapes: marked busy, with one hidden "Loading…" for a screen reader instead of the shapes. */
export function LoadingRegion({ label, component = 'div', children, ...rest }: LoadingRegionProps) {
  const { t } = useTranslation()
  return (
    <Box component={component} aria-busy="true" aria-label={label} {...rest}>
      <VisuallyHidden>{t('common.loading')}</VisuallyHidden>
      <Box aria-hidden>{children}</Box>
    </Box>
  )
}

/** A bordered box with a header strip, like the boxes of Scout, Plan and the dossier. */
export function BoxSkeleton({ headerWidth = 180, children, style }: { headerWidth?: number; children: ReactNode; style?: CSSProperties }) {
  return (
    <Box style={{ border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden', ...style }}>
      <Group px={16} py={12} h={49} bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }}>
        <Skeleton height={14} width={headerWidth} />
      </Group>
      {children}
    </Box>
  )
}

/** A row with a round icon and a bar, the shape of a champion entry. */
function IconRow({ icon, height, bar = '60%' }: { icon: number; height: number; bar?: string }) {
  return (
    <Group gap={8} wrap="nowrap" h={height} style={{ borderBottom: ROW_RULE }}>
      <Skeleton circle height={icon} width={icon} style={{ flex: 'none' }} />
      <Skeleton height={12} width={bar} />
    </Group>
  )
}

/** One role of a team: its title and the five champion rows the table starts with. */
function RolePoolSkeleton() {
  return (
    <Box px={16} py={12} style={{ borderBottom: ROW_RULE }}>
      <Group h={24} mb={4}>
        <Skeleton height={14} width={120} />
      </Group>
      <Box h={30} />
      {Array.from({ length: 5 }, (_, i) => (
        <IconRow key={i} icon={24} height={37} bar="70%" />
      ))}
      <Box h={26} />
    </Box>
  )
}

/** The role sections of a team column; `roles` follows the role filter. */
export function RolePoolsSkeleton({ roles = 5, label }: { roles?: number; label?: string }) {
  return (
    <LoadingRegion label={label}>
      {Array.from({ length: roles }, (_, i) => (
        <RolePoolSkeleton key={i} />
      ))}
    </LoadingRegion>
  )
}

/** The titled lists of draft tendencies; `compact` is the tighter dossier layout. */
export function TendenciesSkeleton({ compact = false, label }: { compact?: boolean; label?: string }) {
  const icon = compact ? 20 : 24
  return (
    <LoadingRegion component="section" label={label} px={compact ? 0 : 16} py={compact ? 0 : 12} style={compact ? undefined : { borderBottom: ROW_RULE }}>
      <Group h={24} mb={compact ? 0 : 4}>
        <Skeleton height={14} width={140} />
      </Group>
      {Array.from({ length: 5 }, (_, list) => (
        <Box key={list} mt={compact ? 6 : 12}>
          <Group h={21} mb={4}>
            <Skeleton height={12} width={110} />
          </Group>
          {Array.from({ length: 3 }, (_, i) => (
            <IconRow key={i} icon={icon} height={icon + 9} bar="50%" />
          ))}
        </Box>
      ))}
    </LoadingRegion>
  )
}

/** The first-objective rows and the by-champion table of the map tempo box. */
export function MapTempoSkeleton({ compact = false, label }: { compact?: boolean; label?: string }) {
  return (
    <LoadingRegion component="section" label={label} px={compact ? 0 : 16} py={compact ? 0 : 12} style={compact ? undefined : { borderBottom: ROW_RULE }}>
      <Group h={24} mb={4}>
        <Skeleton height={14} width={110} />
      </Group>
      {Array.from({ length: 8 }, (_, i) => (
        <Group key={i} justify="space-between" h={30} style={{ borderBottom: ROW_RULE }}>
          <Skeleton height={12} width={110} />
          <Skeleton height={12} width={60} />
        </Group>
      ))}
      <Group h={21} mt={12} mb={4}>
        <Skeleton height={12} width={130} />
      </Group>
      <Box h={30} />
      {Array.from({ length: 3 }, (_, i) => (
        <IconRow key={i} icon={24} height={37} bar="80%" />
      ))}
    </LoadingRegion>
  )
}

/** The fight map square with its legend, and the lines of text beside it. */
export function EarlyGameSkeleton({ compact = false, label }: { compact?: boolean; label?: string }) {
  const size = compact ? 180 : 240
  return (
    <LoadingRegion component="section" label={label} px={compact ? 0 : 16} py={compact ? 0 : 12} style={compact ? undefined : { borderBottom: ROW_RULE }}>
      <Group h={24} mb={4}>
        <Skeleton height={14} width={120} />
      </Group>
      <Box style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start', marginTop: 8 }}>
        <Box style={{ flex: 'none' }}>
          <Skeleton height={size} width={size} radius={0} />
          <Skeleton height={14} width={size * 0.7} mt={6} />
        </Box>
        <Box style={{ flex: '1 1 200px', minWidth: 0 }}>
          {Array.from({ length: 8 }, (_, i) => (
            <Group key={i} h={i % 4 === 0 ? 30 : 28}>
              <Skeleton height={12} width={i % 4 === 0 ? '90%' : '60%'} />
            </Group>
          ))}
        </Box>
      </Box>
    </LoadingRegion>
  )
}

/** Pills like the most-banned list. */
export function ChipsSkeleton({ count = 8 }: { count?: number }) {
  return (
    <LoadingRegion style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} height={24} width={88} radius={9999} style={{ display: 'inline-block' }} />
      ))}
    </LoadingRegion>
  )
}

/** A table body: `rows` rows of `rowHeight` with a header strip, for lists such as the players and recent series. */
export function TableRowsSkeleton({ rows, rowHeight, label }: { rows: number; rowHeight: number; label?: string }) {
  return (
    <LoadingRegion label={label}>
      <Box h={30} />
      {Array.from({ length: rows }, (_, i) => (
        <Group key={i} gap={12} wrap="nowrap" h={rowHeight} style={{ borderBottom: ROW_RULE }}>
          <Skeleton circle height={20} width={20} style={{ flex: 'none' }} />
          <Skeleton height={12} width="40%" />
          <Skeleton height={12} width="15%" ml="auto" />
        </Group>
      ))}
    </LoadingRegion>
  )
}

/** A whole team column of Scout while the team list loads. */
export function TeamColumnSkeleton({ roles }: { roles: number }) {
  return (
    <Box style={{ border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden', alignSelf: 'start' }}>
      <Group gap={8} px={16} py={12} h={49} bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }}>
        <Skeleton circle height={24} width={24} />
        <Skeleton height={14} width={140} />
      </Group>
      <RolePoolsSkeleton roles={roles} />
      <MapTempoSkeleton />
      <TendenciesSkeleton />
      <EarlyGameSkeleton />
    </Box>
  )
}

/** The recent-series table of the Start page. */
export function RecentSeriesSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <LoadingRegion style={{ border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden' }}>
      <Box h={41} bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }} />
      <Box h={37} />
      {Array.from({ length: rows }, (_, i) => (
        <Group key={i} gap={12} wrap="nowrap" h={45} px={16} style={{ borderTop: ROW_RULE }}>
          <Skeleton height={12} width="35%" />
          <Skeleton height={12} width="10%" />
          <Skeleton height={12} width="12%" />
          <Skeleton height={28} width={72} ml="auto" />
        </Group>
      ))}
    </LoadingRegion>
  )
}

/** The series box of the Plan page: both teams and one card for each game still possible. */
export function SeriesBoxSkeleton({ games }: { games: number }) {
  return (
    <LoadingRegion style={{ border: `1px solid ${tokens.border}`, borderRadius: 6, overflow: 'hidden' }}>
      <Group px={16} py={12} h={49} bg={tokens.boxHeader} style={{ borderBottom: `1px solid ${tokens.border}` }}>
        <Skeleton height={14} width={260} />
      </Group>
      <Box p={16} style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(games, 1)}, minmax(0, 1fr))`, gap: 8 }}>
        {Array.from({ length: Math.max(games, 1) }, (_, i) => (
          <Skeleton key={i} height={60} />
        ))}
      </Box>
      <Box h={30} />
    </LoadingRegion>
  )
}

/** The comfort matrix: a header row and one row for each role of both teams. */
export function ComfortMatrixSkeleton({ games }: { games: number }) {
  return (
    <BoxSkeleton headerWidth={240} style={{ flex: '999 1 520px', minWidth: 0 }}>
      <LoadingRegion px={16} pb={12}>
        <Box h={30} />
        {Array.from({ length: 10 }, (_, i) => (
          <Group key={i} gap={12} wrap="nowrap" h={33} style={{ borderBottom: ROW_RULE }}>
            <Skeleton height={12} width={110} style={{ flex: 'none' }} />
            {Array.from({ length: Math.max(games, 1) }, (_, g) => (
              <Skeleton key={g} height={6} style={{ flex: 1 }} />
            ))}
          </Group>
        ))}
        <Box h={26} />
      </LoadingRegion>
    </BoxSkeleton>
  )
}

/** Ranked advice: a header and a few recommendation rows of a pill, a champion and a figure. */
export function RecommendationsSkeleton({ items = 3 }: { items?: number }) {
  return (
    <BoxSkeleton headerWidth={200} style={{ flex: '1 1 340px', minWidth: 0 }}>
      <LoadingRegion>
        {Array.from({ length: items }, (_, i) => (
          <Box key={i} px={16} py={12} style={{ borderBottom: ROW_RULE }}>
            <Group gap={8} wrap="nowrap" h={24}>
              <Skeleton height={20} width={44} radius={9999} style={{ flex: 'none' }} />
              <Skeleton circle height={22} width={22} style={{ flex: 'none' }} />
              <Skeleton height={12} width="35%" />
              <Skeleton height={12} width={48} ml="auto" />
            </Group>
            <Skeleton height={12} width="80%" mt={10} />
          </Box>
        ))}
        <Box h={42} />
      </LoadingRegion>
    </BoxSkeleton>
  )
}

/** Five champion rows with a probability bar, the body of the "likely next" box. */
export function LikelyNextRowsSkeleton() {
  return (
    <>
      {Array.from({ length: 5 }, (_, i) => (
        <Group key={i} gap={8} wrap="nowrap" h={24}>
          <Skeleton circle height={24} width={24} style={{ flex: 'none' }} />
          <Skeleton height={12} width={110} style={{ flex: 'none' }} />
          <Skeleton height={6} style={{ flex: 1 }} />
          <Skeleton height={12} width={40} style={{ flex: 'none' }} />
        </Group>
      ))}
    </>
  )
}

/** The champion search box of the series board, one input tall. */
export function SearchFieldSkeleton() {
  return (
    <LoadingRegion>
      <Skeleton height={32} />
    </LoadingRegion>
  )
}

/** The dossier's page body while the two teams load: three boxes in place of its sections. */
export function DossierSkeleton() {
  return (
    <LoadingRegion style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <BoxSkeleton headerWidth={160}>
        <Box h={220} />
      </BoxSkeleton>
      <BoxSkeleton headerWidth={120}>
        <Box h={56} />
      </BoxSkeleton>
      <BoxSkeleton headerWidth={150}>
        <Box h={300} />
      </BoxSkeleton>
    </LoadingRegion>
  )
}
