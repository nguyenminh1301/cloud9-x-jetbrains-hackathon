import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import * as client from './api/client'
import { setRole } from './prefs/role'
import { writePersistedSeries } from './prefs/persistedSeries'
import { renderShell } from './test/render'

beforeEach(() => {
  setRole('coach')
  vi.spyOn(client, 'getTeams').mockResolvedValue([])
  vi.spyOn(client, 'getMeta').mockResolvedValue({ leagues: [], patches: [], first_game: null, last_game: null })
})

afterEach(() => vi.restoreAllMocks())

test('renders the navigation and the Riot notice', () => {
  renderShell(<App />)
  expect(screen.getByRole('img', { name: 'Fearless Series Planner' })).toHaveAttribute('src', '/fearless-horizontal-dark.svg')
  expect(screen.getByRole('button', { name: 'Scout' })).toHaveAttribute('aria-current', 'page')
  expect(screen.getByText(/created under Riot Games' "Legal Jibber Jabber" policy/)).toBeInTheDocument()
})

test('navigates to the method page', async () => {
  vi.spyOn(client, 'getEvaluation').mockResolvedValue(null)
  const user = userEvent.setup()
  renderShell(<App />)
  await user.click(screen.getByRole('button', { name: 'Method' }))
  expect(await screen.findByRole('heading', { name: 'Method' })).toBeInTheDocument()
})

test('a new visitor lands on the Start page', () => {
  localStorage.clear()
  renderShell(<App />)
  expect(screen.getByRole('button', { name: 'Start' })).toHaveAttribute('aria-current', 'page')
  expect(screen.getByRole('heading', { name: 'Start' })).toBeInTheDocument()
})

test('unknown stored team is dropped and stays unselected in Scout', async () => {
  const user = userEvent.setup()
  const teams = ['known', 'other'].map((id) => ({ team_id: id, name: id, league: 'LCS', games: 1, last_played: '2026-05-01T00:00:00Z' }))
  vi.mocked(client.getTeams).mockResolvedValue(teams)
  for (const name of ['getPool', 'getBans', 'getMacro', 'getTendencies', 'getEarlyGame'] as const) vi.spyOn(client, name).mockRejectedValue(new client.ApiError(503, 'offline'))
  window.location.hash = '#/scout'
  writePersistedSeries({ ours: 'gone', opponent: 'known', bestOf: 3, preset: 'hard', games: [] })
  renderShell(<App />)
  await vi.waitFor(() => expect(JSON.parse(localStorage.getItem('fsp.series') ?? '{}')).toMatchObject({ ours: null, opponent: 'known' }))
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(JSON.parse(localStorage.getItem('fsp.series') ?? '{}')).toMatchObject({ ours: null, opponent: 'known' })
  await user.click(screen.getByRole('button', { name: 'Plan' }))
  expect(await screen.findByText('Choose both teams first')).toBeInTheDocument()
})

test('a repaired empty selection stays empty in Scout after a reload', async () => {
  const teams = [{ team_id: 'known', name: 'Known', league: 'LCS', games: 1, last_played: '2026-05-01T00:00:00Z' }]
  vi.mocked(client.getTeams).mockResolvedValue(teams)
  for (const name of ['getPool', 'getBans', 'getMacro', 'getTendencies', 'getEarlyGame'] as const) vi.spyOn(client, name).mockRejectedValue(new client.ApiError(503, 'offline'))
  window.location.hash = '#/scout'
  writePersistedSeries({ ours: 'gone', opponent: null, bestOf: 3, preset: 'hard', games: [] })
  const first = renderShell(<App />)
  await vi.waitFor(() => expect(JSON.parse(localStorage.getItem('fsp.series') ?? '{}').ours).toBeNull())
  first.unmount()
  renderShell(<App />)
  await screen.findByRole('heading', { name: 'Scout' })
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(JSON.parse(localStorage.getItem('fsp.series') ?? '{}')).toMatchObject({ ours: null, opponent: null })
})

test('a coach sees the setup checklist above the navigation and a player does not', () => {
  const { unmount } = renderShell(<App />)
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  expect(screen.getByText('Get set up')).toBeInTheDocument()
  unmount()
  setRole('player')
  renderShell(<App />)
  expect(screen.queryByText('Get set up')).not.toBeInTheDocument()
})

test('each page names the browser tab', async () => {
  const user = userEvent.setup()
  window.location.hash = '#/scout'
  renderShell(<App />)
  expect(document.title).toBe('Scout · Fearless Series Planner')
  vi.spyOn(client, 'getEvaluation').mockResolvedValue(null)
  await user.click(screen.getByRole('button', { name: 'Method' }))
  expect(document.title).toBe('Method · Fearless Series Planner')
})

test('the skip link moves focus to the main content', async () => {
  const user = userEvent.setup()
  window.location.hash = '#/scout'
  renderShell(<App />)
  await user.click(screen.getByRole('button', { name: 'Skip to the main content' }))
  expect(screen.getByRole('main')).toHaveFocus()
})

test('Plan explains a missing database instead of asking for teams that cannot be chosen', async () => {
  vi.mocked(client.getTeams).mockRejectedValue(new client.ApiError(503, 'database not found'))
  window.location.hash = '#/plan'
  renderShell(<App />)
  expect(await screen.findByRole('alert')).toHaveTextContent(/planner setup/)
  expect(screen.queryByText('Choose both teams first')).toBeNull()
})
