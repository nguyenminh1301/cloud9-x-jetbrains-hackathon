import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as client from '../api/client'
import type { SeriesSummaryOut, TeamOut } from '../api/types'
import { GuideProvider, useGuide } from '../guide/GuideContext'
import { getRole } from '../prefs/role'
import { useSeries } from '../series/SeriesContext'
import { addTestCatalogue } from '../test/i18n'
import { renderWithProviders } from '../test/render'
import { StartView } from './StartView'

const team = (team_id: string, name: string): TeamOut => ({ team_id, name, league: 'LCS', games: 10, last_played: '2026-05-01T00:00:00Z' })
const series = (series_id: string, best_of: number, wins_a: number, wins_b: number): SeriesSummaryOut => ({
  series_id,
  league: 'LCS',
  event: null,
  started_at: '2026-05-02T18:00:00Z',
  best_of,
  team_a: 'c9',
  team_a_name: 'Cloud9 Kia',
  team_b: 'opp',
  team_b_name: 'Opponent',
  wins_a,
  wins_b,
})

let guide: ReturnType<typeof useGuide>
let live: ReturnType<typeof useSeries>
function Probe() {
  guide = useGuide()
  live = useSeries()
  return null
}
const mount = () =>
  renderWithProviders(
    <GuideProvider>
      <Probe />
      <StartView />
    </GuideProvider>,
  )

beforeEach(() => {
  window.location.hash = '#/start'
  vi.spyOn(client, 'getTeams').mockResolvedValue([team('c9', 'Cloud9 Kia'), team('opp', 'Opponent')])
  vi.spyOn(client, 'getSeriesList').mockImplementation((teamId) =>
    Promise.resolve(teamId === 'c9' ? [series('bo5', 5, 3, 1), series('bo3', 3, 2, 0)] : [series('bo3', 3, 2, 0), series('bo5', 5, 3, 1)]),
  )
})
afterEach(() => vi.restoreAllMocks())

test('shows both role cards and the featured series note', async () => {
  mount()
  expect(screen.getByRole('heading', { level: 1, name: 'Start' })).toBeInTheDocument()
  expect(screen.getByText('I play League or I\'m just curious')).toBeInTheDocument()
  expect(screen.getByText('I coach or analyse a team')).toBeInTheDocument()
  expect(await screen.findByText('Best of 5 · LCS')).toBeInTheDocument()
  expect(screen.getByText('4 steps')).toBeInTheDocument()
})

test('Start with Scout stores the coach role and opens Scout', async () => {
  const user = userEvent.setup()
  mount()
  await user.click(screen.getByRole('button', { name: 'Start with Scout' }))
  expect(getRole()).toBe('coach')
  expect(window.location.hash).toBe('#/scout')
})

test('Watch a real series stores the player role, requests the tour and opens the board', async () => {
  const user = userEvent.setup()
  mount()
  const button = screen.getByRole('button', { name: 'Watch a real series' })
  await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'))
  await user.click(button)
  expect(getRole()).toBe('player')
  expect(guide.pendingTour).toBe('bo5')
  expect(window.location.hash).toBe('#/board')
})

test('after the tour was seen, Watch a real series opens a plain replay until the guide is restarted', async () => {
  const user = userEvent.setup()
  mount()
  const button = screen.getByRole('button', { name: 'Watch a real series' })
  await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'))
  act(() => guide.finishTour())
  await user.click(button)
  expect(guide.pendingReplay).toBe('bo5')
  expect(guide.pendingTour).toBeNull()
  expect(window.location.hash).toBe('#/board')
  await user.click(screen.getByRole('button', { name: 'Restart the guide' }))
  expect(guide.state.tourSeen).toBe(false)
  await user.click(screen.getByRole('button', { name: 'Watch a real series' }))
  expect(guide.pendingTour).toBe('bo5')
  expect(guide.pendingReplay).toBeNull()
})

test('the player card is disabled with an error hint when the series list fails', async () => {
  vi.spyOn(client, 'getSeriesList').mockRejectedValue(new client.ApiError(503, 'down'))
  mount()
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  const watch = screen.getByRole('button', { name: 'Watch a real series' })
  expect(watch).toHaveAttribute('aria-disabled', 'true')
  expect(watch).toHaveAccessibleDescription('The series could not be loaded.')
  watch.focus()
  expect(watch).toHaveFocus()
  await userEvent.click(watch)
  expect(window.location.hash).toBe('#/start')
  expect(getRole()).toBeNull()
})

test('Recent series lists the newest eight and Replay opens the board without a tour', async () => {
  const many = Array.from({ length: 10 }, (_, i) => series(`s${i}`, 3, 2, 0))
  vi.spyOn(client, 'getSeriesList').mockResolvedValue(many)
  const user = userEvent.setup()
  mount()
  const buttons = await screen.findAllByRole('button', { name: /^Replay/ })
  expect(buttons).toHaveLength(8)
  const row = buttons[2].closest('tr') as HTMLElement
  expect(within(row).getByText('Cloud9 Kia')).toBeInTheDocument()
  expect(within(row).getByText('2–0')).toBeInTheDocument()
  expect(within(row).getByText('May 2, 2026')).toBeInTheDocument()
  await user.click(buttons[2])
  expect(guide.pendingReplay).toBe('s2')
  expect(guide.pendingTour).toBeNull()
  expect(window.location.hash).toBe('#/board')
})

test('Restart the guide clears the guide', async () => {
  const user = userEvent.setup()
  mount()
  act(() => guide.hide())
  expect(guide.state.hidden).toBe(true)
  await user.click(screen.getByRole('button', { name: 'Restart the guide' }))
  expect(guide.state.hidden).toBe(false)
  expect(live).toBeDefined()
})

test('the language select switches the heading once the catalogue is available', async () => {
  addTestCatalogue('vi', { start: { title: 'Bắt đầu' } })
  const user = userEvent.setup()
  mount()
  await user.selectOptions(screen.getByLabelText('Language'), 'Tiếng Việt')
  expect(await screen.findByRole('heading', { level: 1, name: 'Bắt đầu' })).toBeInTheDocument()
})

test('without the default team the newest series stands in, not an older long Bo5', async () => {
  vi.spyOn(client, 'getTeams').mockResolvedValue([team('opp', 'Opponent')])
  vi.spyOn(client, 'getSeriesList').mockResolvedValue([series('newest-bo3', 3, 2, 0), series('older-bo5', 5, 3, 1)])
  const user = userEvent.setup()
  mount()
  const button = screen.getByRole('button', { name: 'Watch a real series' })
  await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'))
  await user.click(button)
  expect(guide.pendingTour).toBe('newest-bo3')
})

test('empty lists explain themselves and Scout still works', async () => {
  vi.spyOn(client, 'getSeriesList').mockResolvedValue([])
  const user = userEvent.setup()
  mount()
  await waitFor(() => expect(screen.getAllByText('No series are available yet.')).toHaveLength(2))
  expect(screen.getByRole('button', { name: 'Watch a real series' })).toHaveAttribute('aria-disabled', 'true')
  await user.click(screen.getByRole('button', { name: 'Start with Scout' }))
  expect(window.location.hash).toBe('#/scout')
})

test('a failing team series list keeps the recent rows usable', async () => {
  vi.spyOn(client, 'getSeriesList').mockImplementation((teamId) =>
    teamId === 'c9' ? Promise.reject(new client.ApiError(503, 'down')) : Promise.resolve([series('any', 3, 2, 0)]),
  )
  const user = userEvent.setup()
  mount()
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Watch a real series' })).toHaveAttribute('aria-disabled', 'true')
  await user.click(await screen.findByRole('button', { name: /^Replay/ }))
  expect(guide.pendingReplay).toBe('any')
})

test('the cards stack below 900 pixels and sit side by side from 900 pixels', async () => {
  const columns = (width: number) => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) => ({ matches: query === '(min-width: 900px)' && width >= 900, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }) as unknown as MediaQueryList,
    )
    const { container, unmount } = mount()
    const cls = (container.querySelector('.mantine-SimpleGrid-root') as HTMLElement).className.split(' ').find((c) => c.startsWith('__m__')) ?? ''
    const css = Array.from(document.querySelectorAll('style')).map((el) => el.textContent ?? '').join('')
    const value = new RegExp(`${cls}[^}]*--sg-cols:\\s*(\\d)`).exec(css)?.[1] ?? ''
    unmount()
    return value
  }
  expect(columns(899)).toBe('1')
  expect(columns(900)).toBe('2')
})
