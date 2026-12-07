import { Badge, Box, Button, Chip, Combobox, Group, Pill, PillsInput, Popover, ScrollArea, Stack, Text, UnstyledButton, useCombobox } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { CalendarDays, SlidersHorizontal } from 'lucide-react'
import { useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useMeta } from '../api/hooks'
import { formatDate } from '../i18n/format'
import { tokens } from '../theme'
import { today, useScoutFilters } from './ScoutFiltersContext'

const DATE_FORMAT = 'll'

const SHOWN_PATCHES = 3

/** The popover is as dark as an input, so its fields get the page's panel colour and border to stay visible. */
const FIELD_STYLES = { input: { background: tokens.panel, borderColor: tokens.border, borderRadius: 6, minHeight: 32 } }

/** A searchable multi-select for patches that shows its first few picks as pills and the rest as "+n", and never opens by itself. */
function PatchSelect({ options, value, onChange, onOpenChange }: { options: string[]; value: string[]; onChange: (patches: string[]) => void; onOpenChange: (open: boolean) => void }) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const combobox = useCombobox({
    onDropdownOpen: () => onOpenChange(true),
    onDropdownClose: () => {
      combobox.resetSelectedOption()
      onOpenChange(false)
    },
  })
  const needle = search.trim().toLowerCase()
  const visible = options.filter((patch) => !value.includes(patch) && patch.toLowerCase().includes(needle))
  const toggle = (patch: string) => {
    onChange(value.includes(patch) ? value.filter((p) => p !== patch) : [...value, patch])
    setSearch('')
  }
  return (
    <Combobox store={combobox} withinPortal={false} onOptionSubmit={toggle}>
      <Combobox.DropdownTarget>
        <PillsInput label={t('scout.patches')} styles={FIELD_STYLES} onClick={() => combobox.openDropdown()}>
          <Pill.Group>
            {value.slice(0, SHOWN_PATCHES).map((patch) => (
              <Pill key={patch} withRemoveButton onRemove={() => toggle(patch)} removeButtonProps={{ 'aria-hidden': false, tabIndex: 0, 'aria-label': t('scout.removeFilter', { filter: patch }) }}>
                {patch}
              </Pill>
            ))}
            {value.length > SHOWN_PATCHES && <Pill>{`+${value.length - SHOWN_PATCHES}`}</Pill>}
            <Combobox.EventsTarget>
              <PillsInput.Field
                role="combobox"
                value={search}
                placeholder={value.length === 0 ? t('scout.allPatches') : undefined}
                onChange={(event) => {
                  setSearch(event.currentTarget.value)
                  combobox.openDropdown()
                  combobox.updateSelectedOptionIndex()
                }}
                onFocus={() => combobox.openDropdown()}
                onBlur={() => combobox.closeDropdown()}
                onKeyDown={(event) => {
                  if (event.key === 'Backspace' && search === '' && value.length > 0) onChange(value.slice(0, -1))
                }}
              />
            </Combobox.EventsTarget>
          </Pill.Group>
        </PillsInput>
      </Combobox.DropdownTarget>
      <Combobox.Dropdown>
        <Combobox.Options>
          <ScrollArea.Autosize mah={200} type="scroll">
            {visible.map((patch) => (
              <Combobox.Option key={patch} value={patch}>
                {patch}
              </Combobox.Option>
            ))}
            {visible.length === 0 && <Combobox.Empty>{t('scout.noPatches')}</Combobox.Empty>}
          </ScrollArea.Autosize>
        </Combobox.Options>
      </Combobox.Dropdown>
    </Combobox>
  )
}

/** The Filters button with its popover: leagues, patches and the two date bounds of Scout's data window. */
export function FiltersButton() {
  const { t } = useTranslation()
  const meta = useMeta()
  const { leagues, setLeagues, patches, setPatches, since, setSince, asOf, setAsOf, reset, activeCount } = useScoutFilters()
  const [opened, setOpened] = useState(false)
  // Escape closes the popover unless an inner list or calendar is open, in which case that one closes first.
  const [innerOpen, setInnerOpen] = useState({ patches: false, since: false, asOf: false })
  const track = (name: keyof typeof innerOpen) => (open: boolean) => setInnerOpen((current) => ({ ...current, [name]: open }))
  const closeOnEscape = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape' && !Object.values(innerOpen).some(Boolean)) setOpened(false)
  }
  return (
    <Popover opened={opened} onChange={setOpened} width={360} position="bottom-start" trapFocus returnFocus closeOnEscape={false} withinPortal={false} shadow="md">
      <Popover.Target>
        <Button variant="default" onClick={() => setOpened((open) => !open)} leftSection={<SlidersHorizontal size={16} strokeWidth={2} aria-hidden="true" />} rightSection={activeCount > 0 ? <Badge size="sm" circle aria-label={t('scout.activeFilters', { count: activeCount })}>{activeCount}</Badge> : undefined}>
          {t('scout.filters')}
        </Button>
      </Popover.Target>
      <Popover.Dropdown style={{ maxWidth: 'calc(100vw - 32px)' }}>
        <Stack gap="sm" onKeyDownCapture={closeOnEscape}>
          <Group justify="space-between" wrap="nowrap">
            <Text fw={600} fz="sm" tabIndex={-1} data-autofocus style={{ outline: 'none' }}>
              {t('scout.dataWindow')}
            </Text>
            {activeCount > 0 && (
              <UnstyledButton fz="xs" c="dimmed" td="underline" onClick={reset}>
                {t('scout.resetWindow')}
              </UnstyledButton>
            )}
          </Group>
          <Chip.Group multiple value={leagues} onChange={setLeagues}>
            <Stack gap={6} role="group" aria-label={t('scout.leagues')}>
              <Text fz="sm" fw={500}>
                {t('scout.leagues')}
              </Text>
              <Group gap={6}>
                {(meta.data?.leagues ?? []).map((league) => (
                  <Chip key={league} value={league} size="xs" variant="outline">
                    {league}
                  </Chip>
                ))}
              </Group>
            </Stack>
          </Chip.Group>
          <PatchSelect onOpenChange={track('patches')} options={meta.data?.patches ?? []} value={patches} onChange={setPatches} />
          <DatePickerInput
            label={t('scout.since')}
            placeholder={t('scout.anyDate')}
            value={since || null}
            onChange={(value) => setSince(value ?? '')}
            valueFormat={DATE_FORMAT}
            styles={FIELD_STYLES}
            leftSection={<CalendarDays size={16} aria-hidden="true" />}
            clearable
            maxDate={asOf || undefined}
            popoverProps={{ withinPortal: false, onChange: track('since') }}
          />
          <DatePickerInput
            label={t('scout.asOf')}
            value={asOf || null}
            onChange={(value) => setAsOf(value ?? today())}
            valueFormat={DATE_FORMAT}
            styles={FIELD_STYLES}
            leftSection={<CalendarDays size={16} aria-hidden="true" />}
            minDate={since || undefined}
            popoverProps={{ withinPortal: false, onChange: track('asOf') }}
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
