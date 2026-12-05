import type { TFunction } from 'i18next'
import type { ReasonItem } from '../api/types'
import i18n from './index'

const MINUS = '\u2212'

/** A ratio such as 0.456 as a percentage in the active language: "46%". */
export function formatPercent(value: number, digits = 0): string {
  return new Intl.NumberFormat(i18n.language, { style: 'percent', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)
}

/** The whole percent that `formatPercent` shows for a ratio, as a plain number for meters and bar widths. */
export function percentValue(value: number): number {
  const shown = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 0, useGrouping: false }).format(value)
  return Number(shown.replace('%', ''))
}

/** A number in the active language; `digits` fixes the number of decimals when given. */
export function formatNumber(value: number, digits?: number): string {
  const fixed = digits === undefined ? {} : { minimumFractionDigits: digits, maximumFractionDigits: digits }
  return new Intl.NumberFormat(i18n.language, fixed).format(value)
}

/** An ISO date or timestamp in the active language's medium date style. */
export function formatDate(iso: string): string {
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso)
  return new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone: 'UTC' }).format(date)
}

/** Rounds like Python's `round`: exact halves go to the even neighbour. */
function roundHalfToEven(value: number): number {
  const rounded = Math.round(value)
  return Math.abs(value % 1) === 0.5 && rounded % 2 !== 0 ? rounded - 1 : rounded
}

/**
 * One structured recommendation reason as a sentence. The change is rounded and signed exactly as the
 * backend words it: "<1%" when its size is under half a percent, and a minus sign (U+2212) unless it is above zero.
 */
export function reasonText(item: ReasonItem, t: TFunction): string {
  const role = String(item.role ?? '')
  const roleName = t(`common.roleInline.${role}`, { defaultValue: role })
  if (item.kind === 'exhausted') return t('plan.reason.exhausted', { role: roleName, used: item.used, of: item.of })
  const percent = Number(((item.change ?? 0) * 100).toFixed(9))
  const size = Math.abs(percent)
  const amount = size >= 0.5 ? `${roundHalfToEven(size)}%` : '<1%'
  return t(item.side === 'us' ? 'plan.reason.comfortOurs' : 'plan.reason.comfortTheirs', {
    role: roleName,
    game: item.game,
    change: `${percent > 0 ? '+' : MINUS}${amount}`,
  })
}
