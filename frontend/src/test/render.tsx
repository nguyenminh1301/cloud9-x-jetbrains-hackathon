import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { Providers, makeQueryClient } from '../providers'
import { SeriesProvider } from '../series/SeriesContext'

/** Render inside the app's providers with a fresh query cache per test. */
export function renderWithProviders(ui: ReactElement) {
  return render(
    <Providers client={makeQueryClient()} env="test">
      <SeriesProvider>{ui}</SeriesProvider>
    </Providers>,
  )
}
