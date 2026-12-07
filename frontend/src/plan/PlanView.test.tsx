import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'
import * as client from '../api/client'
import type { PlanOut, Role, TeamOut } from '../api/types'
import { ROLES } from '../api/types'
import * as ddragon from '../champions/ddragon'
import { ScoutView } from '../scout/ScoutView'
import { useSeries } from '../series/SeriesContext'
import { renderWithProviders } from '../test/render'
import { PlanView } from './PlanView'

const team = (team_id: string, name: string): TeamOut => ({ team_id, name, league: 'LCS', games: 10, last_played: '2026-05-01T00:00:00Z' })
const rows = (low: Partial<Record<Role, number>> = {}) =>
  (['us', 'them'] as const).flatMap((side) =>
    ROLES.map((role) => ({ side, role, avail: side === 'them' && role in low ? (low[role] as number) : 0.6 })),
  )

const plan: PlanOut = {
  games: [
    { game_number: 1, p_played: 1, rows: rows() },
    { game_number: 2, p_played: 1, rows: rows() },
    { game_number: 3, p_played: 1, rows: rows({ mid: 0.2 }) },
    { game_number: 4, p_played: 0.75, rows: rows({ mid: 0.1 }) },
    { game_number: 5, p_played: 0.375, rows: rows({ mid: 0.05 }) },
  ],
  recommendations: [
    { kind: 'ban', champion_id: 'c1', name: 'Taliyah', from_game: null, gain: 0.0381, reasons: ['Their mid comfort in game 4: −38%'], reason_items: [] },
    { kind: 'save', champion_id: 'c2', name: 'Gnar', from_game: 2, gain: 0.0213, reasons: ['Our top comfort in game 3: +12%'], reason_items: [] },
  ],
  playouts: 96,
  seconds: 1.1,
}

function WithOpponent({ id }: { id: string }) {
  const { setOpponent, setOurs } = useSeries()
  useEffect(() => {
    setOurs('c9')
    setOpponent(id)
  }, [id, setOpponent, setOurs])
  return <PlanView />
}

beforeEach(() => {
  vi.spyOn(ddragon, 'loadChampionIndex').mockResolvedValue(new Map())
  vi.spyOn(client, 'getHealth').mockResolvedValue({ status: 'ok', database: true })
  vi.spyOn(client, 'getTeams').mockResolvedValue([team('c9', 'Cloud9 Kia'), team('opp', 'Opponent')])
  vi.spyOn(client, 'getMeta').mockResolvedValue({ leagues: [], patches: [], first_game: null, last_game: null })
  vi.spyOn(client, 'getPlan').mockResolvedValue(plan)
  vi.spyOn(client, 'getPool').mockRejectedValue(new client.ApiError(503, 'not needed'))
  vi.spyOn(client, 'getBans').mockResolvedValue([])
})

afterEach(() => vi.restoreAllMocks())

test('shows busy placeholders for the series, matrix and advice while the plan loads', () => {
  vi.spyOn(client, 'getPlan').mockReturnValue(new Promise(() => {}))
  renderWithProviders(<WithOpponent id="opp" />)
  expect(document.querySelectorAll('[aria-busy="true"]').length).toBeGreaterThanOrEqual(3)
  expect(screen.queryByRole('list', { name: 'Games' })).toBeNull()
})

test('the comfort matrix note and the gain note sit behind toggles', async () => {
  const user = userEvent.setup()
  renderWithProviders(<WithOpponent id="opp" />)
  await screen.findByRole('list', { name: 'Games' })
  const toggle = screen.getByRole('button', { name: 'About these figures' })
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(screen.getByText(/Mean comfort of each role/)).not.toBeVisible()
  await user.click(toggle)
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await waitFor(() => expect(screen.getByText(/Mean comfort of each role/)).toBeVisible())
})

test('plan shows games with play chance', async () => {
  renderWithProviders(<WithOpponent id="opp" />)
  const games = await screen.findByRole('list', { name: 'Games' })
  expect(within(games).getAllByRole('listitem')).toHaveLength(5)
  expect(games).toHaveTextContent('75% chance')
  expect(games).toHaveTextContent('37.5% chance')
})

test('matrix marks low comfort', async () => {
  renderWithProviders(<WithOpponent id="opp" />)
  const matrix = await screen.findByRole('table', { name: 'Comfort left by role and game' })
  const theirMid = within(matrix).getByRole('row', { name: /Their mid/ })
  expect(within(theirMid).getByText('5%')).toHaveAttribute('data-low', 'true')
  expect(within(theirMid).getAllByText('60%')[0]).toHaveAttribute('data-low', 'false')
})

test('recommendations show kind gain and reasons', async () => {
  renderWithProviders(<WithOpponent id="opp" />)
  const list = await screen.findByRole('list', { name: 'Recommendations' })
  const [ban, save] = within(list).getAllByRole('listitem')
  expect(ban).toHaveTextContent('Ban')
  expect(ban).toHaveTextContent('Taliyah')
  expect(ban).toHaveTextContent('+0.038')
  expect(ban).toHaveTextContent('Their mid comfort in game 4: −38%')
  expect(save).toHaveTextContent('Save')
  expect(save).toHaveTextContent('Gnar for game 2 or later')
})

test('opponent chosen in scout carries to plan', async () => {
  const user = userEvent.setup()
  renderWithProviders(
    <>
      <ScoutView />
      <PlanView />
    </>,
  )
  await screen.findByRole('heading', { name: 'Cloud9 Kia' })
  const opponentInput = screen.getAllByLabelText('Opponent').find((el) => el.tagName === 'INPUT') as HTMLElement
  await user.click(opponentInput)
  await user.click(await screen.findByRole('option', { name: /Opponent/ }))
  await screen.findByRole('list', { name: 'Recommendations' })
  expect(client.getPlan).toHaveBeenCalledWith(expect.objectContaining({ us: 'c9', them: 'opp', best_of: 5, preset: 'hard' }))
})

test('plan without teams shows empty state', async () => {
  renderWithProviders(<PlanView />)
  expect(await screen.findByText('Choose both teams first')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Go to Scout' })).toBeInTheDocument()
  expect(client.getPlan).not.toHaveBeenCalled()
})

test('choosing the opponent as our team clears the opponent', async () => {
  function Swap() {
    const { setOurs, setOpponent, ours, opponent } = useSeries()
    useEffect(() => {
      setOpponent('opp')
    }, [setOpponent])
    return (
      <button type="button" onClick={() => setOurs('opp')}>
        {`${ours}-${opponent}`}
      </button>
    )
  }
  const user = userEvent.setup()
  renderWithProviders(<Swap />)
  await user.click(await screen.findByRole('button', { name: 'null-opp' }))
  expect(screen.getByRole('button')).toHaveTextContent('opp-null')
})

test('plan ends with a bar that opens the series board', async () => {
  const user = userEvent.setup()
  renderWithProviders(<WithOpponent id="opp" />)
  await user.click(await screen.findByRole('button', { name: 'Open series board' }))
  await vi.waitFor(() => expect(window.location.hash).toBe('#/board'))
})

test('clicking a game card moves the highlight in the comfort table', async () => {
  const user = userEvent.setup()
  renderWithProviders(<WithOpponent id="opp" />)
  const matrix = await screen.findByRole('table', { name: 'Comfort left by role and game' })
  const marked = () => within(matrix).getAllByRole('columnheader').filter((h) => h.hasAttribute('data-selected'))
  expect(marked().map((h) => h.textContent)).toEqual(['Game 1'])
  await user.click(screen.getByRole('button', { name: /Game 4/ }))
  expect(marked().map((h) => h.textContent)).toEqual(['Game 4'])
  expect(screen.getByRole('button', { name: /Game 4/ })).toHaveAttribute('aria-pressed', 'true')
})

async function selectGame4() {
  const user = userEvent.setup()
  renderWithProviders(<WithOpponent id="opp" />)
  const matrix = await screen.findByRole('table', { name: 'Comfort left by role and game' })
  await user.click(screen.getByRole('button', { name: /Game 4/ }))
  return { user, matrix }
}
const markedHeaders = (matrix: HTMLElement) =>
  within(matrix).getAllByRole('columnheader').filter((h) => h.hasAttribute('data-selected')).map((h) => h.textContent)

test('the selected game card and its table column cells carry the selection mark', async () => {
  const { matrix } = await selectGame4()
  expect(screen.getByRole('button', { name: /Game 4/ })).toHaveAttribute('data-selected')
  expect(screen.getByRole('button', { name: /Game 1/ })).not.toHaveAttribute('data-selected')
  const cells = within(matrix).getAllByRole('cell').filter((c) => c.hasAttribute('data-selected'))
  expect(cells.length).toBeGreaterThan(0)
})

test('changing the format returns the selection to the next game', async () => {
  const { user, matrix } = await selectGame4()
  expect(markedHeaders(matrix)).toEqual(['Game 4'])
  await user.click(screen.getByRole('radio', { name: 'Best of 3' }))
  await vi.waitFor(() => expect(markedHeaders(matrix)).toEqual(['Game 1']))
  expect(screen.getByRole('button', { name: /Game 1/ })).toHaveAttribute('aria-pressed', 'true')
})

test('changing the rules preset returns the selection to the next game', async () => {
  const { user, matrix } = await selectGame4()
  await user.click(screen.getByRole('combobox', { name: 'Rules' }))
  await user.click(await screen.findByRole('option', { name: 'Soft Fearless' }))
  await vi.waitFor(() => expect(markedHeaders(matrix)).toEqual(['Game 1']))
})

test('the selection hint is described by the game buttons', async () => {
  renderWithProviders(<WithOpponent id="opp" />)
  const button = await screen.findByRole('button', { name: /Game 1/ })
  expect(button).toHaveAccessibleDescription('Select a game to highlight it in the comfort table')
})
