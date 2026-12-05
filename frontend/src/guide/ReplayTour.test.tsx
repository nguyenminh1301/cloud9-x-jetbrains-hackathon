import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import * as client from '../api/client'
import type { ChampionOut, DraftNextRequest, ReplayGameOut, SeriesDetailOut, TeamOut } from '../api/types'
import { SeriesBoardView } from '../board/SeriesBoardView'
import * as ddragon from '../champions/ddragon'
import { MethodView } from '../method/MethodView'
import { useRoute } from '../shell/router'
import { renderWithProviders } from '../test/render'
import { GuideProvider, useGuide } from './GuideContext'

vi.mock('react-joyride', () => import('../test/joyride'))

const team = (team_id: string, name: string): TeamOut => ({ team_id, name, league: 'LCS', games: 10, last_played: '2026-05-01T00:00:00Z' })
const champions: ChampionOut[] = Array.from({ length: 48 }, (_, i) => ({ champion_id: `c${i}`, name: `Champ${String(i).padStart(2, '0')}` }))

const game = (n: number, offset: number): ReplayGameOut => ({
  game_number: n,
  blue_team_id: 'c9',
  red_team_id: 'opp',
  first_team_id: 'opp',
  winner_team_id: 'c9',
  actions: Array.from({ length: 20 }, (_, i) => ({ action: i < 6 ? ('ban' as const) : ('pick' as const), team_id: i % 2 ? 'c9' : 'opp', champion_id: `c${offset + i}` })),
})

const detail = (games: ReplayGameOut[], series_id = 's1', team_b_name = 'Opponent'): SeriesDetailOut => ({
  summary: { series_id, league: 'LCS', event: null, started_at: '2026-05-02T18:00:00Z', best_of: 3, team_a: 'c9', team_a_name: 'Cloud9 Kia', team_b: 'opp', team_b_name, wins_a: games.length, wins_b: 0 },
  as_of: '2026-05-02T18:00:00Z',
  games,
})

function draftNext(body: DraftNextRequest) {
  const done = body.current.actions.length
  if (done >= 20) return Promise.resolve({ step: null, legal: [], predictions: [] })
  return Promise.resolve({
    step: { seq: done + 1, action: done < 6 ? ('ban' as const) : ('pick' as const), team_id: body.current.first_team_id },
    legal: champions.map((c) => c.champion_id),
    predictions: [{ champion_id: 'c47', name: 'Champ47', probability: 0.2 }],
  })
}

let guide!: ReturnType<typeof useGuide>

/** Like the Start page: the player choice asks for the tour, then the board opens. */
function Harness({ tour }: { tour: boolean }) {
  guide = useGuide()
  const [page] = useRoute()
  const [open, setOpen] = useState(false)
  if (page === 'method') return <MethodView />
  // The Start page goes away when the board opens, taking the focused button with it.
  return open ? (
    <SeriesBoardView onOpenPlan={() => {}} />
  ) : (
    <button
      onClick={() => {
        if (tour) guide.requestTour('s1')
        setOpen(true)
      }}
    >
      Open board
    </button>
  )
}

interface MountOptions {
  tour?: boolean
  games?: ReplayGameOut[]
  failDetail?: boolean
  /** The next-step answer; the default answers at once. */
  draft?: typeof client.getDraftNext
  /** Hold the requested series' detail until `release` is called, and list a second series `s2`. */
  holdRequested?: boolean
}

let releaseRequested: () => void = () => {}

async function mount({ tour = true, games = [game(1, 0), game(2, 20)], failDetail = false, draft = draftNext, holdRequested = false }: MountOptions = {}) {
  vi.spyOn(ddragon, 'loadChampionIndex').mockResolvedValue(new Map())
  vi.spyOn(client, 'getTeams').mockResolvedValue([team('c9', 'Cloud9 Kia'), team('opp', 'Opponent')])
  vi.spyOn(client, 'getChampions').mockResolvedValue(champions)
  vi.spyOn(client, 'getDraftNext').mockImplementation(draft)
  vi.spyOn(client, 'getPlan').mockResolvedValue({ games: [], recommendations: [], playouts: 8, seconds: 0.1 })
  vi.spyOn(client, 'getEvaluation').mockResolvedValue(null)
  const other = detail([game(1, 0)], 's2', 'Second Opponent')
  vi.spyOn(client, 'getSeriesList').mockResolvedValue(holdRequested ? [detail(games).summary, other.summary] : [detail(games).summary])
  if (failDetail) vi.spyOn(client, 'getSeriesDetail').mockRejectedValue(new Error('series detail unavailable'))
  else if (holdRequested)
    vi.spyOn(client, 'getSeriesDetail').mockImplementation((id) =>
      id === 's2' ? Promise.resolve(other) : new Promise((resolve) => (releaseRequested = () => resolve(detail(games)))),
    )
  else vi.spyOn(client, 'getSeriesDetail').mockResolvedValue(detail(games))
  const user = userEvent.setup()
  renderWithProviders(
    <GuideProvider>
      <Harness tour={tour} />
    </GuideProvider>,
  )
  await user.click(screen.getByRole('button', { name: 'Open board' }))
  return user
}

afterEach(() => vi.restoreAllMocks())

test('a requested tour opens the board in Replay on the first step of game 2 and shows the first tour step', async () => {
  await mount()
  expect(screen.getByRole('radio', { name: 'Replay' })).toBeChecked()
  expect(await screen.findByRole('heading', { name: 'The draft so far' })).toBeInTheDocument()
  expect(screen.getByText('Step 20 of 40')).toBeInTheDocument()
  expect(screen.getByText(/The bans and picks of game 2/)).toBeInTheDocument()
  expect(screen.getByText('Step 1 of 4')).toBeInTheDocument()
})

test('a one-game series starts the tour on game 1', async () => {
  await mount({ games: [game(1, 0)] })
  expect(await screen.findByRole('heading', { name: 'The draft so far' })).toBeInTheDocument()
  expect(screen.getByText('Step 0 of 20')).toBeInTheDocument()
  expect(screen.getByText(/The bans and picks of game 1/)).toBeInTheDocument()
})

test('Next and Back move through the steps and the last step leads to the method page', async () => {
  const user = await mount()
  await screen.findByRole('heading', { name: 'The draft so far' })
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByRole('heading', { name: 'What comes next' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Back' }))
  expect(screen.getByRole('heading', { name: 'The draft so far' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Next' }))
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByRole('heading', { name: 'Fearless locks' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByRole('heading', { name: 'The plan at this moment' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'How the numbers are made' }))
  await waitFor(() => expect(window.location.hash).toBe('#/method'))
  expect(guide.state.tourSeen).toBe(true)
  expect(guide.activeTour).toBeNull()
  // The tour and the board are gone, so focus lands on the Method page's heading.
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Method' })))
})

test('every step finds its area while the predictions are still loading', async () => {
  const user = await mount({ draft: () => new Promise(() => {}) })
  await screen.findByRole('heading', { name: 'The draft so far' })
  for (const title of ['What comes next', 'Fearless locks', 'The plan at this moment']) {
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument()
  }
})

test('replay shortcuts wait while the tour is open and work again after it is skipped', async () => {
  const user = await mount()
  await screen.findByRole('heading', { name: 'The draft so far' })
  await user.keyboard('{End}')
  await user.keyboard('{ArrowRight}')
  expect(screen.getByText('Step 20 of 40')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Skip tour' }))
  await user.keyboard('{ArrowRight}')
  expect(await screen.findByText('Step 21 of 40')).toBeInTheDocument()
})

test('a tour whose series is replaced in the picker before it loads never opens over the other series', async () => {
  const user = await mount({ holdRequested: true })
  const picker = screen.getAllByLabelText('Historical series').find((el) => el.tagName === 'INPUT' && el.getAttribute('type') !== 'hidden') as HTMLInputElement
  await user.click(picker)
  await user.click(await screen.findByRole('option', { name: /Second Opponent/ }))
  expect(await screen.findByText('Step 0 of 20')).toBeInTheDocument()
  act(() => releaseRequested())
  await new Promise((resolve) => setTimeout(resolve, 100))
  expect(screen.getByText('Step 0 of 20')).toBeInTheDocument()
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
})

test('Skip tour ends the tour and remembers that it was seen', async () => {
  const user = await mount()
  await screen.findByRole('heading', { name: 'The draft so far' })
  await user.click(screen.getByRole('button', { name: 'Skip tour' }))
  expect(screen.queryByRole('heading', { name: 'The draft so far' })).not.toBeInTheDocument()
  expect(guide.state.tourSeen).toBe(true)
  expect(guide.activeTour).toBeNull()
  expect(JSON.parse(localStorage.getItem('fsp.guide') ?? 'null')?.tourSeen).toBe(true)
  // The control that opened the tour is gone, so focus returns to the page at the plan action.
  await waitFor(() => expect(screen.getByRole('button', { name: 'Open the updated plan' })).toHaveFocus())
})

test('Escape skips the tour', async () => {
  const user = await mount()
  await screen.findByRole('heading', { name: 'The draft so far' })
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('heading', { name: 'The draft so far' })).not.toBeInTheDocument()
  expect(guide.state.tourSeen).toBe(true)
})

test('opening the board without a requested tour shows no tour', async () => {
  await mount({ tour: false })
  expect(await screen.findByRole('radio', { name: 'Live' })).toBeChecked()
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
})

test('a series that fails to load shows the error and no tour', async () => {
  await mount({ failDetail: true })
  expect(await screen.findByText(/series detail unavailable/)).toBeInTheDocument()
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  expect(guide.state.tourSeen).toBe(false)
})
