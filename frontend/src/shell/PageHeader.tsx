import { Group, Text, Title } from '@mantine/core'
import { useEffect, useRef, type ReactNode } from 'react'
import { takeHeadingFocus } from './arrival'
import './PageHeader.css'

/** A page title with its one-line purpose, and optional labels or actions on the right. */
export function PageHeader({ title, subtitle, right }: { title: string; subtitle: string; right?: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (takeHeadingFocus()) heading.current?.focus()
  }, [])
  return (
    <Group align="flex-start" gap="md" wrap="wrap">
      <div>
        <Title ref={heading} order={1} fz={20} lh="32px" tabIndex={-1} className="page-heading">
          {title}
        </Title>
        <Text c="dimmed">{subtitle}</Text>
      </div>
      {right && <Group ml="auto" gap="xs">{right}</Group>}
    </Group>
  )
}
