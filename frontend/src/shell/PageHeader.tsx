import { Group, Text, Title } from '@mantine/core'
import type { ReactNode } from 'react'

/** A page title with its one-line purpose, and optional labels or actions on the right. */
export function PageHeader({ title, subtitle, right }: { title: string; subtitle: string; right?: ReactNode }) {
  return (
    <Group align="flex-start" gap="md" wrap="wrap">
      <div>
        <Title order={1} fz={20} lh="32px">
          {title}
        </Title>
        <Text c="dimmed">{subtitle}</Text>
      </div>
      {right && <Group ml="auto" gap="xs">{right}</Group>}
    </Group>
  )
}
