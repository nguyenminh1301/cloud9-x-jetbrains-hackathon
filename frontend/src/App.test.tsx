import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import * as client from './api/client'
import { renderWithProviders } from './test/render'

beforeEach(() => {
  vi.spyOn(client, 'getTeams').mockResolvedValue([])
  vi.spyOn(client, 'getMeta').mockResolvedValue({ leagues: [], patches: [], first_game: null, last_game: null })
})

afterEach(() => vi.restoreAllMocks())

test('renders the navigation and the Riot notice', () => {
  renderWithProviders(<App />)
  expect(screen.getByText('Fearless Series Planner')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Scout' })).toHaveAttribute('aria-current', 'page')
  expect(screen.getByText(/created under Riot Games' "Legal Jibber Jabber" policy/)).toBeInTheDocument()
})

test('navigates to the method page', async () => {
  vi.spyOn(client, 'getEvaluation').mockResolvedValue(null)
  const user = userEvent.setup()
  renderWithProviders(<App />)
  await user.click(screen.getByRole('button', { name: 'Method' }))
  expect(await screen.findByRole('heading', { name: 'Method' })).toBeInTheDocument()
})
