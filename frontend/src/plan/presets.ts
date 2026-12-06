/** The rule presets with their catalogue keys, in the order the rules menu lists them. */
export const PRESETS = [
  { value: 'hard', label: 'plan.presets.hard' },
  { value: 'hard-final-reset', label: 'plan.presets.hardFinalReset' },
  { value: 'soft', label: 'plan.presets.soft' },
  { value: 'off', label: 'plan.presets.off' },
]

/** The catalogue key naming a preset; an unknown preset is shown as it was stored. */
export const presetLabelKey = (preset: string): string | null => PRESETS.find((p) => p.value === preset)?.label ?? null
