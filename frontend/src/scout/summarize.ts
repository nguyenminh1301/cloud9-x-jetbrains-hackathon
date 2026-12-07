const SHOWN = 2

/** "LCK, LEC +1": the first leagues by name and a count of the rest. */
export function summarize(values: string[]): string | null {
  if (values.length === 0) return null
  const head = values.slice(0, SHOWN).join(', ')
  return values.length > SHOWN ? `${head} +${values.length - SHOWN}` : head
}
