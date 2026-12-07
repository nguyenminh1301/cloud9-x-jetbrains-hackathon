import { Badge, Box, Button, Group, MultiSelect, Pill, Popover, Stack, UnstyledButton } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { SlidersHorizontal } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useMeta } from '../api/hooks'
import { formatDate } from '../i18n/format'
import { today, useScoutFilters } from './ScoutFiltersContext'

const DATE_FORMAT = 'll'

/** The Filters button with its popover: leagues, patches and the two date bounds of Scout's data window. */
export function FiltersButton() {
  const { t } = useTranslation()
  const meta = useMeta()
  const { leagues, setLeagues, patches, setPatches, since, setSince, asOf, setAsOf, activeCount } = useScoutFilters()
  return (
    <Popover width={340} position="bottom-start" trapFocus withinPortal={false} shadow="md">
      <Popover.Target>
        <Button variant="default" leftSection={<SlidersHorizontal size={16} strokeWidth={2} aria-hidden="true" />} rightSection={activeCount > 0 ? <Badge size="sm" circle aria-label={t('scout.activeFilters', { count: activeCount })}>{activeCount}</Badge> : undefined}>
          {t('scout.filters')}
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="sm">
          <MultiSelect
            label={t('scout.leagues')}
            placeholder={t('scout.allLeagues')}
            data={meta.data?.leagues ?? []}
            value={leagues}
            onChange={setLeagues}
            searchable
            clearable
            comboboxProps={{ withinPortal: false }}
          />
          <MultiSelect
            label={t('scout.patches')}
            placeholder={t('scout.allPatches')}
            data={meta.data?.patches ?? []}
            value={patches}
            onChange={setPatches}
            searchable
            clearable
            comboboxProps={{ withinPortal: false }}
          />
          <DatePickerInput
            label={t('scout.since')}
            value={since || null}
            onChange={(value) => setSince(value ?? '')}
            valueFormat={DATE_FORMAT}
            clearable
            maxDate={asOf || undefined}
            popoverProps={{ withinPortal: false }}
          />
          <DatePickerInput
            label={t('scout.asOf')}
            value={asOf || null}
            onChange={(value) => setAsOf(value ?? today())}
            valueFormat={DATE_FORMAT}
            minDate={since || undefined}
            popoverProps={{ withinPortal: false }}
          />
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}

/** The filters that are in effect, each as a chip that removes it, with a link that clears them all. */
export function ActiveFilters() {
  const { t } = useTranslation()
  const { leagues, setLeagues, patches, setPatches, since, setSince, asOf, setAsOf, reset, activeCount } = useScoutFilters()
  if (activeCount === 0) return null
  const chips: { key: string; label: string; remove: () => void }[] = []
  if (leagues.length > 0) chips.push({ key: 'leagues', label: leagues.join(', '), remove: () => setLeagues([]) })
  if (patches.length > 0) {
    const label = patches.length === 1 ? t('scout.chip.patch', { patch: patches[0] }) : t('scout.chip.patches', { patch: patches[0], more: patches.length - 1 })
    chips.push({ key: 'patches', label, remove: () => setPatches([]) })
  }
  if (since) chips.push({ key: 'since', label: t('scout.chip.since', { date: formatDate(since) }), remove: () => setSince('') })
  if (asOf && asOf !== today()) chips.push({ key: 'asOf', label: t('scout.chip.asOf', { date: formatDate(asOf) }), remove: () => setAsOf(today()) })
  return (
    <Group gap={8} role="group" aria-label={t('scout.activeFiltersLabel')}>
      {chips.map((chip) => (
        <Pill key={chip.key} withRemoveButton onRemove={chip.remove} // Pill hides its remove button from keyboards and screen readers by default; here it is the only way to drop a filter.
          removeButtonProps={{ 'aria-hidden': false, tabIndex: 0, 'aria-label': t('scout.removeFilter', { filter: chip.label }) }}>
          {chip.label}
        </Pill>
      ))}
      <Box>
        <UnstyledButton fz="xs" c="dimmed" td="underline" onClick={reset}>
          {t('scout.resetFilters')}
        </UnstyledButton>
      </Box>
    </Group>
  )
}
