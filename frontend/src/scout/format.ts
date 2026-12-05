import type { TFunction } from 'i18next'

/** Small formatting helpers shared by the scout tables. */

export function daysAgo(iso: string, asOf: string, t: TFunction): string {
  const days = Math.max(0, Math.round((Date.parse(asOf) - Date.parse(iso)) / 86_400_000))
  if (days === 0) return t('scout.pool.today')
  if (days < 60) return t('scout.pool.daysAgo', { days })
  return t('scout.pool.monthsAgo', { months: Math.round(days / 30) })
}

/** The role's name as a title, for example "Support". */
export const roleTitle = (role: string, t: TFunction) => t(`common.role.${role}`, { defaultValue: role })

/** The role's name inside a sentence, for example "support". */
export const roleInline = (role: string, t: TFunction) => t(`common.roleInline.${role}`, { defaultValue: role })

/** Game time in whole seconds as m:ss, for example 245.6 -> "4:06". */
export function clock(seconds: number): string {
  const total = Math.round(seconds)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
