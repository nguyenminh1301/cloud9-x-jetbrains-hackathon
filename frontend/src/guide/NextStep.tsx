import { Button, Group, Text } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { useSeries } from '../series/SeriesContext'
import { BoardIcon } from '../shell/icons'
import { useRoute, type Page } from '../shell/router'
import { tokens } from '../theme'

const STEPS = {
  scout: { text: 'nextStep.scoutText', button: 'nextStep.scoutButton', to: 'plan' },
  plan: { text: 'nextStep.planText', button: 'nextStep.planButton', to: 'board' },
} as const satisfies Record<string, { text: string; button: string; to: Page }>

/** The bar at the end of Scout and Plan that points to the next page once both teams are chosen. */
export function NextStep({ page }: { page: keyof typeof STEPS }) {
  const { t } = useTranslation()
  const { ours, opponent } = useSeries()
  const [, setPage] = useRoute()
  if (!ours || !opponent) return null
  const step = STEPS[page]
  return (
    <Group
      justify="space-between"
      wrap="nowrap"
      gap="md"
      px={16}
      py={12}
      style={{ border: `1px solid ${tokens.border}`, borderRadius: 6, background: '#161618' }}
    >
      <Group gap={12} wrap="nowrap" c={tokens.ours}>
        <BoardIcon />
        <Text fz="sm" c={tokens.text}>
          {t(step.text)}
        </Text>
      </Group>
      <Button onClick={() => setPage(step.to)}>{t(step.button)}</Button>
    </Group>
  )
}
