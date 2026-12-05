import { Box, Button, Group, Text, VisuallyHidden } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { useRole } from '../prefs/role'
import { tokens } from '../theme'
import { useGuide } from './GuideContext'

const ITEMS = ['guide.items.team', 'guide.items.opponent', 'guide.items.plan', 'guide.items.record']
const GREEN = '#238636'

const CheckIcon = () => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={tokens.success} strokeWidth={2} aria-hidden="true">
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
)
const OpenIcon = () => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={tokens.borderEmphasis} strokeWidth={2} aria-hidden="true">
    <circle cx="12" cy="12" r="8" />
  </svg>
)

/** The coach's setup checklist at the top of the sidebar; it ticks itself as the work is done. */
export function Checklist() {
  const { t } = useTranslation()
  const { state, hide } = useGuide()
  const role = useRole()
  if (role !== 'coach' || state.hidden) return null
  const done = state.steps.filter(Boolean).length
  const total = state.steps.length
  const complete = done === total
  return (
    <Box component="section" aria-label={t('guide.heading')} p={12} style={{ border: `1px solid ${tokens.border}`, borderRadius: 8, background: tokens.panel }}>
      <Group justify="space-between" gap={8} mb={8} wrap="nowrap">
        <Text fw={600} fz="sm">
          {complete ? t('guide.complete') : t('guide.heading')}
        </Text>
        <Text c="dimmed" fz="xs">
          {t('guide.progress', { done, total })}
        </Text>
      </Group>
      <Box
        role="progressbar"
        aria-label={t('guide.heading')}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        h={4}
        mb={8}
        style={{ borderRadius: 9999, background: tokens.track, overflow: 'hidden' }}
      >
        <Box h="100%" style={{ width: `${(done / total) * 100}%`, background: GREEN }} />
      </Box>
      {!complete && (
        <Box component="ul" m={0} p={0} style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {ITEMS.map((item, i) => (
            <Box component="li" key={item} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {state.steps[i] ? <CheckIcon /> : <OpenIcon />}
              <Text fz="sm" c={state.steps[i] ? 'dimmed' : undefined} td={state.steps[i] ? 'line-through' : undefined}>
                {t(item)}
                <VisuallyHidden>{` — ${t(state.steps[i] ? 'guide.stepDone' : 'guide.stepOpen')}`}</VisuallyHidden>
              </Text>
            </Box>
          ))}
        </Box>
      )}
      <Button variant="subtle" color="gray" size="compact-sm" mt={8} onClick={hide}>
        {t('guide.hide')}
      </Button>
    </Box>
  )
}
