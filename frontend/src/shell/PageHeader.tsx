import { Group, Text, Title, UnstyledButton } from '@mantine/core'
import { ArrowLeft } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { takeHeadingFocus } from './arrival'
import './PageHeader.css'

/** The page this one was opened from: a breadcrumb above the title that leads back to it. */
export interface PageParent {
  /** The parent page's name, shown in the breadcrumb. */
  label: string
  /** Accessible name of the back button, such as "Back to Scout". */
  backLabel: string
  onBack: () => void
}

/** A page title with its one-line purpose, optional parent breadcrumb, and optional labels or actions on the right. */
export function PageHeader({ title, subtitle, right, parent }: { title: string; subtitle: string; right?: ReactNode; parent?: PageParent }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (takeHeadingFocus()) heading.current?.focus()
  }, [])
  return (
    <Group align="flex-start" gap="md" wrap="wrap">
      <div>
        {parent && (
          <nav aria-label={parent.label} className="page-breadcrumb">
            <UnstyledButton className="page-breadcrumb-back" aria-label={parent.backLabel} onClick={parent.onBack} fz="xs" c="dimmed">
              <ArrowLeft size={14} strokeWidth={2} aria-hidden="true" />
              {parent.label}
            </UnstyledButton>
            <Text span c="dimmed" fz="xs" aria-hidden="true">
              ›
            </Text>
            <Text span c="dimmed" fz="xs" aria-current="page">
              {title}
            </Text>
          </nav>
        )}
        <Title ref={heading} order={1} fz={20} lh="32px" tabIndex={-1} className="page-heading">
          {title}
        </Title>
        <Text c="dimmed">{subtitle}</Text>
      </div>
      {right && <Group ml="auto" gap="xs">{right}</Group>}
    </Group>
  )
}
