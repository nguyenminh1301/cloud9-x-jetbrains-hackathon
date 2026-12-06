import { useEffect, useState, type ComponentType } from 'react'
import type { Controls, Props, TooltipRenderProps } from 'react-joyride'

// jsdom cannot position a floating tooltip, so tests replace react-joyride with this stand-in. It keeps the
// step index, renders the tour's own tooltip component for the current step and reports the end of the tour
// through `onEvent` the way the library does: a `tour:end` event whose status is `finished` or `skipped`.
// The real library silently skips a step whose target never appears; the stand-in fails the test instead.
export const STATUS = { FINISHED: 'finished', SKIPPED: 'skipped', RUNNING: 'running' } as const
export const EVENTS = { TOUR_END: 'tour:end' } as const

const TARGET_WAIT_MS = 1000

function findTarget(target: Props['steps'][number]['target']): Element | null {
  if (typeof target === 'string') return document.querySelector(target)
  if (typeof target === 'function') return target()
  if (target instanceof HTMLElement) return target
  return target?.current ?? null
}

export function Joyride({ run = false, steps, tooltipComponent, onEvent }: Props) {
  const [index, setIndex] = useState(0)
  const [ended, setEnded] = useState(false)
  const [found, setFound] = useState<number | null>(null)
  const active = run && !ended && Boolean(tooltipComponent)
  const step = steps[index]

  useEffect(() => {
    if (!active) return
    const started = Date.now()
    let timer: ReturnType<typeof setTimeout>
    const look = () => {
      if (findTarget(step.target)) return setFound(index)
      if (Date.now() - started > TARGET_WAIT_MS) throw new Error(`Tour step ${index + 1} has no target: ${String(step.target)}`)
      timer = setTimeout(look, 20)
    }
    look()
    return () => clearTimeout(timer)
  }, [active, index, step])

  if (!active || found !== index) return null
  const Tooltip = tooltipComponent as ComponentType<TooltipRenderProps>
  const end = (status: 'finished' | 'skipped') => {
    setEnded(true)
    onEvent?.({ type: 'tour:end', status, index, size: steps.length } as never, controls)
  }
  const isLastStep = index === steps.length - 1
  const controls = {
    next: () => (isLastStep ? end('finished') : setIndex(index + 1)),
    prev: () => setIndex(Math.max(index - 1, 0)),
    skip: () => end('skipped'),
    close: () => end('skipped'),
  } as unknown as Controls
  const button = (action: string, onClick: () => void) => ({ 'aria-label': action, 'data-action': action, onClick, role: 'button', title: action })
  return (
    <Tooltip
      backProps={button('back', controls.prev)}
      closeProps={button('close', () => controls.close())}
      primaryProps={button('primary', () => controls.next())}
      skipProps={button('skip', () => controls.skip())}
      tooltipProps={{ 'aria-modal': true, role: 'alertdialog' }}
      controls={controls}
      continuous
      index={index}
      isLastStep={isLastStep}
      size={steps.length}
      step={step as never}
    />
  )
}
