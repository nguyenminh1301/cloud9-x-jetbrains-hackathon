import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../test/render'
import { NarrowBanner } from './NarrowBanner'

const mockWidth = (narrow: boolean) =>
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) => ({ matches: narrow, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }) as unknown as MediaQueryList,
  )

afterEach(() => vi.restoreAllMocks())

test('narrow banner dismiss lasts the session', async () => {
  mockWidth(true)
  const user = userEvent.setup()
  const first = renderWithProviders(<NarrowBanner />)
  expect(screen.getByText(/built for a desktop browser/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Dismiss' }))
  expect(screen.queryByText(/built for a desktop browser/)).not.toBeInTheDocument()
  first.unmount()
  renderWithProviders(<NarrowBanner />)
  expect(screen.queryByText(/built for a desktop browser/)).not.toBeInTheDocument()
})

test('wide screens show no banner', () => {
  mockWidth(false)
  renderWithProviders(<NarrowBanner />)
  expect(screen.queryByText(/built for a desktop browser/)).not.toBeInTheDocument()
})
