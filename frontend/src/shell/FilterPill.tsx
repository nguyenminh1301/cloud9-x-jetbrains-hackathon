import { Box, Button, Group, Popover, Stack, Text, UnstyledButton, VisuallyHidden } from '@mantine/core'
import { ChevronDown, CirclePlus, CircleX } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { tokens } from '../theme'

interface FilterPillProps {
  /** The filter's name, shown on the pill: "League". */
  label: string
  /** The popover heading: "Filter by league". */
  title: string
  /** What the filter is set to, already shortened; null or empty when the filter is unset. */
  value: string | null
  /** Clears only this filter; the clear button exists while the filter is set. */
  onClear: () => void
  /** Commits the popover's draft. The popover closes afterwards. */
  onApply: () => void
  /** Called when the popover opens, so the filter can restart its draft from the committed value. */
  onOpen?: () => void
  /** The popover's width in pixels. */
  width?: number
  children: ReactNode
}

/**
 * A filter shown as a pill that opens its own popover. Unset it is a dashed "+ Label" pill; set it shows a clear
 * button, the label and the value. The popover holds a draft that only changes the real filter on Apply.
 */
export function FilterPill({ label, title, value, onClear, onApply, onOpen, width = 280, children }: FilterPillProps) {
  const { t } = useTranslation()
  const [opened, setOpened] = useState(false)
  const set = Boolean(value)
  const toggle = () => {
    if (!opened) onOpen?.()
    setOpened(!opened)
  }
  const apply = () => {
    onApply()
    setOpened(false)
  }
  return (
    <Popover opened={opened} onChange={setOpened} width={width} position="bottom-start" trapFocus returnFocus withinPortal shadow="md">
      <Group
        gap={0}
        wrap="nowrap"
        h={32}
        style={{
          border: `1px ${set ? 'solid' : 'dashed'} ${opened ? tokens.borderEmphasis : tokens.border}`,
          borderRadius: 999,
          maxWidth: '100%',
          overflow: 'hidden',
        }}
      >
        {set && (
          <UnstyledButton
            onClick={onClear}
            aria-label={t('scout.pill.clear', { filter: label })}
            h="100%"
            pl={10}
            pr={6}
            c={tokens.muted}
            style={{ display: 'flex', alignItems: 'center' }}
          >
            <CircleX size={16} strokeWidth={2} aria-hidden="true" />
          </UnstyledButton>
        )}
        <Popover.Target>
          <UnstyledButton
            onClick={toggle}
            aria-haspopup="dialog"
            aria-expanded={opened}
            h="100%"
            pl={set ? 0 : 10}
            pr={10}
            fz="sm"
            style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}
          >
            {!set && <CirclePlus size={16} strokeWidth={2} aria-hidden="true" color={tokens.muted} />}
            <Text component="span" fz="sm" c={tokens.muted} style={{ whiteSpace: 'nowrap' }}>
              {label}
            </Text>
            {set && (
              <>
                <Box component="span" aria-hidden="true" w={1} h={16} bg={tokens.border} />
                <VisuallyHidden>:</VisuallyHidden>
                <Text component="span" fz="sm" fw={500} c={tokens.ours} truncate="end" maw={180}>
                  {value}
                </Text>
                <ChevronDown size={16} strokeWidth={2} aria-hidden="true" color={tokens.muted} />
              </>
            )}
          </UnstyledButton>
        </Popover.Target>
      </Group>
      <Popover.Dropdown p="sm" style={{ maxWidth: 'calc(100vw - 32px)' }}>
        <Stack gap="sm" role="dialog" aria-label={title}>
          <Text fw={600} fz="sm">
            {title}
          </Text>
          {children}
          <Button fullWidth onClick={apply}>
            {t('scout.pill.apply')}
          </Button>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}
