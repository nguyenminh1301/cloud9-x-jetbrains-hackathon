import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as client from '../api/client'
import type { ChampionOut, PlanOut, ReplayGameOut, SeriesDetailOut, TeamOut } from '../api/types'
import * as ddragon from '../champions/ddragon'
import { renderWithProviders } from '../test/render'
import { SeriesBoardView } from './SeriesBoardView'

const team = (team_id: string, name: string): TeamOut => ({ team_id, name, league: 'LCS', games: 10, last_played: '2026-05-01T00:00:00Z' })
const champions: ChampionOut[] = Array.from({ length: 40 }, (_, i) => ({ champion_id: `c${i}`, name: `Champ${String(i).padStart(2, '0')}` }))
const game = (n: number, blue: string, red: string, winner: string): ReplayGameOut => ({
  game_number: n,
  blue_team_id: blue,
  red_team_id: red,
  first_team_id: red,
  winner_team_id: winner,
  actions: Array.from({ length: 20 }, (_, i) => ({ action: i < 6 ? 'ban' : 'pick', team_id: i % 2 ? blue : red, champion_id: `c${(n - 1) * 20 + i}` })),
})
const summary = {
  series_id: 's1', league: 'LCS', event: null, started_at: '2026-05-02T18:00:00Z', best_of: 3,
  team_a: 'c9', team_a_name: 'Cloud9 Kia', team_b: 'opp', team_b_name: 'Opponent', wins_a: 2, wins_b: 0,
}
const detail: SeriesDetailOut = { summary, as_of: '2026-05-02T18:00:00Z', games: [game(1, 'c9', 'opp', 'c9'), game(2, 'opp', 'c9', 'c9')] }
const plan: PlanOut = {
  games: [{ game_number: 1, p_played: 1, rows: [] }],
  recommendations: [{ kind: 'ban', champion_id: 'c30', name: 'Champ30', from_game: null, gain: 0.02, reasons: ['Their mid comfort in game 2: −20%'], reason_items: [] }],
  playouts: 8,
  seconds: 0.1,
}

beforeEach(() => {
  vi.spyOn(ddragon, 'loadChampionIndex').mockResolvedValue(new Map())
  vi.spyOn(client, 'getTeams').mockResolvedValue([team('c9', 'Cloud9 Kia'), team('opp', 'Opponent')])
  vi.spyOn(client, 'getChampions').mockResolvedValue(champions)
  vi.spyOn(client, 'getSeriesList').mockResolvedValue([summary])
  vi.spyOn(client, 'getSeriesDetail').mockResolvedValue(detail)
  vi.spyOn(client, 'getDraftNext').mockResolvedValue({ step: { seq: 1, action: 'ban', team_id: 'opp' }, legal: [], predictions: [] })
  vi.spyOn(client, 'getPlan').mockResolvedValue(plan)
})

afterEach(() => vi.restoreAllMocks())

async function openReplay(user: ReturnType<typeof userEvent.setup>) {
  renderWithProviders(<SeriesBoardView onOpenPlan={() => {}} />)
  await user.click(screen.getByRole('radio', { name: 'Replay' }))
  const input = (await screen.findAllByLabelText('Historical series')).find(
    (element) => element.tagName === 'INPUT' && element.getAttribute('type') !== 'hidden',
  )
  await user.click(input as HTMLElement)
  await user.click(await screen.findByRole('option', { name: /Cloud9 Kia vs Opponent · 2–0/ }))
  await screen.findByText('Step 0 of 40')
}

test('loading a series shows its teams at step 0 and the first real action', async () => {
  const user = userEvent.setup()
  await openReplay(user)
  expect(screen.getByText(/Next in the real draft \(game 1\): Opponent bans Champ00/)).toBeInTheDocument()
  expect(await screen.findByRole('region', { name: 'Cloud9 Kia draft' })).toBeInTheDocument()
})

test('the right arrow records the next real action and the plan is asked as of the series start', async () => {
  const user = userEvent.setup()
  await openReplay(user)
  await user.click(document.body)
  await user.keyboard('{ArrowRight}')
  expect(await screen.findByText('Step 1 of 40')).toBeInTheDocument()
  const opponent = screen.getByRole('region', { name: 'Opponent draft' })
  expect(await within(opponent).findAllByTitle('Champ00')).not.toHaveLength(0)
  await waitFor(() => expect(client.getPlan).toHaveBeenCalled())
  const body = vi.mocked(client.getPlan).mock.calls.at(-1)?.[0]
  expect(body?.as_of).toBe('2026-05-02T18:00:00Z')
  expect(await screen.findByText('Champ30')).toBeInTheDocument()
})

test('End shows every game with its winner', async () => {
  const user = userEvent.setup()
  await openReplay(user)
  await user.click(document.body)
  await user.keyboard('{End}')
  expect(await screen.findByText('Step 40 of 40')).toBeInTheDocument()
  const games = screen.getByRole('list', { name: 'Games' })
  expect(within(games).getAllByText('won by Cloud9 Kia')).toHaveLength(2)
  expect(screen.getByText('End of the series.')).toBeInTheDocument()
})
