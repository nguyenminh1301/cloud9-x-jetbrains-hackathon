import { Avatar } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { loadChampionIndex, normaliseName } from './ddragon'
import { useChampionName } from './localNames'

function initials(name: string): string {
  const letters = name
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase())
  return letters.slice(0, 2).join('')
}

/**
 * A champion's square icon from its English name, or its initials when the icon is unknown or the CDN is unreachable.
 * Every use sits next to the champion's name in text, so the icon is hidden from assistive technology.
 */
export function ChampionIcon({ name, size = 28 }: { name: string; size?: number }) {
  const championName = useChampionName()
  const { data: index } = useQuery({
    queryKey: ['ddragon-index'],
    queryFn: () => loadChampionIndex(),
    staleTime: Infinity,
  })
  const src = index?.get(normaliseName(name))
  return (
    <Avatar src={src ?? null} alt="" aria-hidden="true" title={championName(name)} size={size} radius="sm" color="gray">
      {initials(name)}
    </Avatar>
  )
}
