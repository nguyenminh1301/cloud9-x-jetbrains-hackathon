/** Small formatting helpers shared by the scout tables. */

export const percent = (value: number) => `${Math.round(value * 100)}%`

export function daysAgo(iso: string, asOf: string): string {
  const days = Math.max(0, Math.round((Date.parse(asOf) - Date.parse(iso)) / 86_400_000))
  if (days === 0) return 'today'
  if (days < 60) return `${days} d ago`
  return `${Math.round(days / 30)} mo ago`
}

export const roleTitle = (role: string) => role.charAt(0).toUpperCase() + role.slice(1)
