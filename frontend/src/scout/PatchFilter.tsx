import { Anchor, Checkbox, Group, ScrollArea, Stack, Text, TextInput } from '@mantine/core'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMeta } from '../api/hooks'
import { FilterPill } from '../shell/FilterPill'
import { FILTER_OPTION_STYLES } from '../shell/filterOptionStyles'
import { summarize } from './summarize'
import { useScoutFilters } from './ScoutFiltersContext'

const RECENT_PATCHES = 3

/** Orders patch names such as "16.9" and "16.10" newest first by comparing their numeric parts. */
function newestFirst(patches: string[]): string[] {
  const parts = (patch: string) => patch.split('.').map((part) => Number.parseInt(part, 10) || 0)
  return [...patches].sort((a, b) => {
    const [pa, pb] = [parts(a), parts(b)]
    for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
      const diff = (pb[i] ?? 0) - (pa[i] ?? 0)
      if (diff !== 0) return diff
    }
    return 0
  })
}

/** The Patch pill: a search box, two quick picks and a scrollable checkbox list, newest patch first. */
export function PatchFilter() {
  const { t } = useTranslation()
  const meta = useMeta()
  const { patches, setPatches } = useScoutFilters()
  const [draft, setDraft] = useState<string[]>(patches)
  const [search, setSearch] = useState('')
  const all = newestFirst(meta.data?.patches ?? [])
  const needle = search.trim().toLowerCase()
  const visible = all.filter((patch) => patch.toLowerCase().includes(needle))
  return (
    <FilterPill
      label={t('scout.pill.patch')}
      title={t('scout.pill.titlePatch')}
      value={summarize(newestFirst(patches))}
      onClear={() => setPatches([])}
      onOpen={() => {
        setDraft(patches)
        setSearch('')
      }}
      onApply={() => setPatches(draft)}
    >
      <TextInput
        data-autofocus
        aria-label={t('scout.pill.searchPatches')}
        placeholder={t('scout.pill.searchPatches')}
        value={search}
        onChange={(event) => setSearch(event.currentTarget.value)}
      />
      <Group gap="md">
        <Anchor component="button" type="button" fz="xs" onClick={() => setDraft(all.slice(0, 1))}>
          {t('scout.pill.latestPatch')}
        </Anchor>
        <Anchor component="button" type="button" fz="xs" onClick={() => setDraft(all.slice(0, RECENT_PATCHES))}>
          {t('scout.pill.lastPatches', { count: RECENT_PATCHES })}
        </Anchor>
      </Group>
      <Checkbox.Group value={draft} onChange={setDraft} aria-label={t('scout.patches')}>
        <ScrollArea.Autosize mah={240} type="auto">
          <Stack gap={0}>
            {visible.map((patch) => (
              <Checkbox key={patch} value={patch} label={patch} styles={FILTER_OPTION_STYLES} />
            ))}
          </Stack>
        </ScrollArea.Autosize>
      </Checkbox.Group>
      {visible.length === 0 && (
        <Text c="dimmed" fz="sm">
          {t('scout.noPatches')}
        </Text>
      )}
    </FilterPill>
  )
}
