import { Checkbox, Stack } from '@mantine/core'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMeta } from '../api/hooks'
import { FilterPill } from '../shell/FilterPill'
import { FILTER_OPTION_STYLES } from '../shell/filterOptionStyles'
import { summarize } from './summarize'
import { useScoutFilters } from './ScoutFiltersContext'

/** The League pill: a checkbox list of every league in the data. */
export function LeagueFilter() {
  const { t } = useTranslation()
  const meta = useMeta()
  const { leagues, setLeagues } = useScoutFilters()
  const [draft, setDraft] = useState<string[]>(leagues)
  return (
    <FilterPill
      label={t('scout.pill.league')}
      title={t('scout.pill.titleLeague')}
      value={summarize(leagues)}
      onClear={() => setLeagues([])}
      onOpen={() => setDraft(leagues)}
      onApply={() => setLeagues(draft)}
    >
      <Checkbox.Group value={draft} onChange={setDraft} aria-label={t('scout.leagues')}>
        <Stack gap={0}>
          {(meta.data?.leagues ?? []).map((league) => (
            <Checkbox key={league} value={league} label={league} styles={FILTER_OPTION_STYLES} />
          ))}
        </Stack>
      </Checkbox.Group>
    </FilterPill>
  )
}
