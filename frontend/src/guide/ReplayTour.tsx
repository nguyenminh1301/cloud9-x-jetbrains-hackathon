import { Box, Button, Group, Text, UnstyledButton } from '@mantine/core'
import { useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { EVENTS, Joyride, STATUS, type EventData, type Step, type TooltipRenderProps } from 'react-joyride'
import { focusNextPageHeading } from '../shell/arrival'
import { useRoute } from '../shell/router'
import { tokens } from '../theme'

const PANEL = tokens.popover
const BODY = tokens.popoverText
const ACCENT = tokens.ours

/**
 * The four areas of the replay board the tour points at, in order. The replay board has no champion search, so
 * the Fearless locks step points at the strip of games; the plan step anchors on the open-plan button, the one
 * `data-tour="plan"` element that is a button (the replay step controls carry the same marker).
 */
const TARGETS = ['[data-tour="draft"]', '[data-tour="likely"]', '[data-tour="locks"]', 'button[data-tour="plan"]'] as const

/** The tour's popover: step counter and "Skip tour" on top, then title and text, then Back and Next. */
function TourStep({ index, size, isLastStep, step, backProps, primaryProps, skipProps, tooltipProps, controls }: TooltipRenderProps) {
  const { t } = useTranslation()
  // Esc skips the whole tour, so the library's own Esc handling (which only closes the step) is turned off.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') controls.skip('button_skip')
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [controls])
  return (
    <Box
      {...tooltipProps}
      aria-labelledby="replay-tour-title"
      aria-describedby="replay-tour-body"
      w={340}
      p={16}
      style={{ background: PANEL, border: `1px solid ${ACCENT}`, borderRadius: 8, boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5)' }}
    >
      <Group justify="space-between" mb={8}>
        <Text fz="xs" fw={600} c={ACCENT}>
          {t('tour.progress', { n: index + 1, total: size })}
        </Text>
        <UnstyledButton data-action={skipProps['data-action']} onClick={skipProps.onClick} fz="xs" c={tokens.muted}>
          {t('tour.skip')}
        </UnstyledButton>
      </Group>
      <Text id="replay-tour-title" component="h2" m={0} fz={16} fw={600} c={tokens.text}>
        {step.title}
      </Text>
      <Text id="replay-tour-body" fz="sm" mt={6} c={BODY}>
        {step.content}
      </Text>
      <Group justify="space-between" mt={16}>
        {index > 0 ? (
          <Button variant="default" size="xs" data-action={backProps['data-action']} onClick={backProps.onClick}>
            {t('tour.back')}
          </Button>
        ) : (
          <span />
        )}
        <Button size="xs" data-action={primaryProps['data-action']} onClick={primaryProps.onClick}>
          {isLastStep ? t('tour.method') : t('tour.next')}
        </Button>
      </Group>
    </Box>
  )
}

/**
 * The player's tour of a replayed series: four steps over the draft, the likely next champions, the Fearless
 * locks and the plan. Finishing or skipping calls `onDone`; finishing also opens the Method page.
 */
export function ReplayTour({ run, game, onDone }: { run: boolean; /** The game the replay shows. */ game: number; onDone: () => void }) {
  const { t } = useTranslation()
  const [, setPage] = useRoute()
  const steps: Step[] = useMemo(
    () =>
      TARGETS.map((target, i) => ({
        target,
        title: t(`tour.${i + 1}.title`),
        content: t(`tour.${i + 1}.body`, { game }),
        placement: 'auto' as const,
      })),
    [t, game],
  )
  // Each step's focus trap hands focus back to the previous step's button, which is gone once the tour ends,
  // so a skipped tour returns focus to what had it before the tour, or else to the board's plan action.
  const returnTo = useRef<Element | null>(null)
  useEffect(() => {
    if (run) returnTo.current = document.activeElement
  }, [run])
  const restoreFocus = () => {
    const before = returnTo.current
    const target = before instanceof HTMLElement && before.isConnected && before !== document.body ? before : document.querySelector<HTMLElement>('button[data-tour="plan"]')
    setTimeout(() => target?.focus(), 0)
  }
  const onEvent = (data: EventData) => {
    if (data.type !== EVENTS.TOUR_END) return
    if (data.status === STATUS.FINISHED) {
      onDone()
      focusNextPageHeading()
      setPage('method')
    } else if (data.status === STATUS.SKIPPED) {
      onDone()
      restoreFocus()
    }
  }
  return (
    <Joyride
      run={run}
      continuous
      steps={steps}
      onEvent={onEvent}
      tooltipComponent={TourStep}
      options={{
        buttons: ['back', 'skip', 'primary'],
        overlayClickAction: false,
        blockTargetInteraction: true,
        dismissKeyAction: false,
        skipBeacon: true,
        targetWaitTimeout: 5000,
        overlayColor: 'rgba(0, 0, 0, 0.55)',
        spotlightRadius: 6,
        spotlightPadding: 6,
        zIndex: 300,
        arrowColor: PANEL,
      }}
      styles={{ spotlight: { stroke: ACCENT, strokeWidth: 2 } }}
    />
  )
}
