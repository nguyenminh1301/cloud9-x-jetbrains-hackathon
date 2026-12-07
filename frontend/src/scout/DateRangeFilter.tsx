import { Box, Radio, Stack } from '@mantine/core'
import { DatePicker, type DatesRangeValue } from '@mantine/dates'
import dayjs from 'dayjs'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDate } from '../i18n/format'
import { FilterPill } from '../shell/FilterPill'
import { FILTER_OPTION_STYLES } from '../shell/filterOptionStyles'
import { today, useScoutFilters } from './ScoutFiltersContext'

const ISO = 'YYYY-MM-DD'

type Preset = 'last30' | 'last90' | 'last6Months' | 'allTime' | 'custom'

const PRESET_LABELS: Record<Preset, [string, number?]> = {
  last30: ['scout.pill.lastDays', 30],
  last90: ['scout.pill.lastDays', 90],
  last6Months: ['scout.pill.lastMonths', 6],
  allTime: ['scout.pill.allTime'],
  custom: ['scout.pill.custom'],
}

const PRESETS: { value: Exclude<Preset, 'custom'>; since: () => string }[] = [
  { value: 'last30', since: () => dayjs().subtract(30, 'day').format(ISO) },
  { value: 'last90', since: () => dayjs().subtract(90, 'day').format(ISO) },
  { value: 'last6Months', since: () => dayjs().subtract(6, 'month').format(ISO) },
  { value: 'allTime', since: () => '' },
]

/** The preset that produces exactly this window, or Custom when none does. */
function presetOf(since: string, asOf: string): Preset {
  if (asOf === today()) {
    const match = PRESETS.find((preset) => preset.since() === since)
    if (match) return match.value
  }
  return 'custom'
}

/**
 * The Date range pill: preset radios and, for Custom, an inline range calendar. The range end is the "as of"
 * cutoff (today when empty) and the start is the "since" bound (none when empty).
 */
export function DateRangeFilter() {
  const { t } = useTranslation()
  const { since, setSince, asOf, setAsOf } = useScoutFilters()
  const [preset, setPreset] = useState<Preset>('allTime')
  const [range, setRange] = useState<DatesRangeValue<string>>([null, null])
  const end = asOf || today()
  const set = Boolean(since) || end !== today()
  const value = !set ? null : since ? `${formatDate(since)} – ${formatDate(end)}` : t('scout.pill.until', { date: formatDate(end) })
  const presetLabel = (option: Preset) => {
    const [key, count] = PRESET_LABELS[option]
    return count === undefined ? t(key) : t(key, { count })
  }
  const choose = (next: Preset) => {
    setPreset(next)
    if (next === 'custom') return
    // A preset is also what the calendar shows if the visitor switches to Custom afterwards.
    const from = PRESETS.find((p) => p.value === next)?.since() ?? ''
    setRange([from || null, from ? today() : null])
  }
  const apply = () => {
    if (preset === 'custom') {
      setSince(range[0] ?? '')
      setAsOf(range[1] ?? today())
      return
    }
    setSince(PRESETS.find((p) => p.value === preset)?.since() ?? '')
    setAsOf(today())
  }
  return (
    <FilterPill
      label={t('scout.pill.date')}
      title={t('scout.pill.titleDate')}
      value={value}
      width={set || preset === 'custom' ? 320 : 280}
      onClear={() => {
        setSince('')
        setAsOf(today())
      }}
      onOpen={() => {
        setPreset(presetOf(since, end))
        setRange([since || null, end !== today() || since ? end : null])
      }}
      onApply={apply}
    >
      <Radio.Group value={preset} onChange={(next) => choose(next as Preset)} aria-label={t('scout.pill.titleDate')}>
        <Stack gap={0}>
          {[...PRESETS.map((p) => p.value), 'custom' as const].map((option) => (
            <Radio key={option} value={option} label={presetLabel(option)} styles={FILTER_OPTION_STYLES} />
          ))}
        </Stack>
      </Radio.Group>
      {preset === 'custom' && (
        <Box role="group" aria-label={t('scout.pill.customRange')}>
          <DatePicker type="range" value={range} onChange={setRange} maxDate={today()} />
        </Box>
      )}
    </FilterPill>
  )
}
