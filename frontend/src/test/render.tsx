import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { initI18n } from '../i18n'
import { BriefProvider } from '../plan/BriefContext'
import { Providers, makeQueryClient } from '../providers'
import { ScoutFiltersProvider } from '../scout/ScoutFiltersContext'
import { SeriesProvider } from '../series/SeriesContext'

/** Render inside the app's providers, in English, with a fresh query cache per test. */
export function renderWithProviders(ui: ReactElement, client = makeQueryClient()) {
  initI18n('en')
  return render(
    <Providers client={client} env="test">
      <SeriesProvider>
        <ScoutFiltersProvider>
          <BriefProvider>{ui}</BriefProvider>
        </ScoutFiltersProvider>
      </SeriesProvider>
    </Providers>,
  )
}

/** Render only the providers a component needs, for components such as App that own their SeriesProvider. */
export function renderShell(ui: ReactElement) {
  initI18n('en')
  return render(
    <Providers client={makeQueryClient()} env="test">
      {ui}
    </Providers>,
  )
}
