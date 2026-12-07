import { Box, CloseButton, Combobox, Group, InputBase, ScrollArea, Text, useCombobox } from '@mantine/core'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TeamOut } from '../api/types'
import { TeamAvatar } from './TeamAvatar'

interface TeamPickerProps {
  teams: TeamOut[]
  value: string | null
  onChange: (teamId: string | null) => void
  label?: string
  /** The accessible name when no visible label is shown. */
  ariaLabel?: string
  placeholder?: string
  /** Offer a clear button; only where having no team is a meaningful choice. */
  clearable?: boolean
  /** A ring colour for the avatar in the field, such as the team's side colour. */
  ring?: string
  w?: number | string
}

const matches = (team: TeamOut, query: string) => {
  const needle = query.trim().toLowerCase()
  return !needle || team.name.toLowerCase().includes(needle) || (team.league ?? '').toLowerCase().includes(needle)
}

/** Picks a team by name or league, with its avatar in the field and the options. Typed text only filters; leaving the field shows the chosen team again. */
export function TeamPicker({ teams, value, onChange, label, ariaLabel, placeholder, clearable = false, ring, w }: TeamPickerProps) {
  const { t } = useTranslation()
  // null while the user is not typing, so the field shows the selected team rather than leftover text.
  const [query, setQuery] = useState<string | null>(null)
  const combobox = useCombobox({
    onDropdownClose: () => {
      setQuery(null)
      combobox.resetSelectedOption()
    },
  })
  const selected = teams.find((team) => team.team_id === value) ?? null
  const shown = useMemo(() => teams.filter((team) => matches(team, query ?? '')), [teams, query])

  const groups = useMemo(() => {
    const byLeague = new Map<string, TeamOut[]>()
    for (const team of shown) byLeague.set(team.league ?? '', [...(byLeague.get(team.league ?? '') ?? []), team])
    const named = [...byLeague.entries()].filter(([league]) => league !== '').sort(([a], [b]) => a.localeCompare(b))
    const other = byLeague.get('')
    return [...named.map(([league, list]) => ({ league, list })), ...(other ? [{ league: t('common.teamPicker.otherLeague'), list: other }] : [])].map(({ league, list }) => ({
      league,
      list: [...list].sort((a, b) => a.name.localeCompare(b.name)),
    }))
  }, [shown, t])

  const options = groups.map(({ league, list }) => (
    <Combobox.Group key={league} label={league}>
      {list.map((team) => (
        <Combobox.Option key={team.team_id} value={team.team_id} active={team.team_id === value} aria-label={team.league ? `${team.name} · ${team.league}` : team.name}>
          <Group gap={8} wrap="nowrap">
            <TeamAvatar name={team.name} league={team.league} size={20} decorative />
            <Text fz="sm" truncate style={{ flex: 1, minWidth: 0 }} title={team.name}>
              {team.name}
            </Text>
          </Group>
        </Combobox.Option>
      ))}
    </Combobox.Group>
  ))

  return (
    <Combobox
      store={combobox}
      withinPortal={false}
      width={320}
      position="bottom-start"
      middlewares={{ flip: true, shift: true }}
      onOptionSubmit={(id) => {
        onChange(id)
        combobox.closeDropdown()
      }}
    >
      <Combobox.Target>
        <InputBase
          label={label}
          aria-label={label ? undefined : ariaLabel}
          placeholder={placeholder}
          w={w}
          value={query ?? selected?.name ?? ''}
          onChange={(event) => {
            setQuery(event.currentTarget.value)
            combobox.openDropdown()
            combobox.selectFirstOption()
          }}
          onFocus={(event) => {
            event.currentTarget.select()
            combobox.openDropdown()
          }}
          onBlur={() => combobox.closeDropdown()}
          onClick={() => combobox.openDropdown()}
          role="combobox"
          autoComplete="off"
          leftSection={selected ? <TeamAvatar name={selected.name} league={selected.league} size={20} ring={ring} decorative /> : undefined}
          rightSection={
            clearable && selected ? (
              <CloseButton
                size="sm"
                aria-label={t('common.clear')}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onChange(null)
                  setQuery(null)
                }}
              />
            ) : (
              <Combobox.Chevron />
            )
          }
          rightSectionPointerEvents={clearable && selected ? 'all' : 'none'}
        />
      </Combobox.Target>
      <Combobox.Dropdown>
        <Combobox.Options>
          <ScrollArea.Autosize mah={280} type="scroll">
            {options.length > 0 ? options : (
              <Box px={8} py={6}>
                <Combobox.Empty>{t('common.teamPicker.nothingFound')}</Combobox.Empty>
              </Box>
            )}
          </ScrollArea.Autosize>
        </Combobox.Options>
      </Combobox.Dropdown>
    </Combobox>
  )
}
