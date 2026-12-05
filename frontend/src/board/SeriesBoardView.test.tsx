import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, useState } from 'react'
import * as client from '../api/client'
import type { ChampionOut, DraftNextRequest, PlanOut, TeamOut } from '../api/types'
import * as ddragon from '../champions/ddragon'
import { PlanView } from '../plan/PlanView'
import { useSeries } from '../series/SeriesContext'
import { renderWithProviders } from '../test/render'
import { SeriesBoardView } from './SeriesBoardView'

const team = (team_id: string, name: string): TeamOut => ({ team_id, name, league: 'LCS', games: 10, last_played: '2026-05-01T00:00:00Z' })
const champions: ChampionOut[] = Array.from({ length: 24 }, (_, i) => ({ champion_id: `c${i}`, name: `Champ${String(i).padStart(2, '0')}` }))
const BANS = new Set([0, 1, 2, 3, 4, 5, 12, 13, 14, 15])
const plan: PlanOut = { games: [], recommendations: [], playouts: 8, seconds: 0.1 }

// A stand-in for the API: alternating drafters, every unused champion legal.
function draftNext(body: DraftNextRequest) {
  const done = body.current.actions.length
  if (done >= 20) return Promise.resolve({ step: null, legal: [], predictions: [] })
  const used = new Set(body.current.actions.map((a) => a.champion_id))
  const team_id = done % 2 === 0 ? body.current.first_team_id : body.current.first_team_id === body.team_a ? body.team_b : body.team_a
  return Promise.resolve({
    step: { seq: done + 1, action: BANS.has(done) ? ('ban' as const) : ('pick' as const), team_id },
    legal: champions.map((c) => c.champion_id).filter((id) => !used.has(id)),
    predictions: [{ champion_id: 'c23', name: 'Champ23', probability: 0.2 }],
  })
}

function Harness() {
  const { setOurs, setOpponent } = useSeries()
  const [page, setPage] = useState<'board' | 'plan'>('board')
  useEffect(() => {
    setOurs('c9')
    setOpponent('opp')
  }, [setOurs, setOpponent])
  return page === 'board' ? <SeriesBoardView onOpenPlan={() => setPage('plan')} /> : <PlanView />
}

beforeEach(() => {
  vi.spyOn(ddragon, 'loadChampionIndex').mockResolvedValue(new Map())
  vi.spyOn(client, 'getTeams').mockResolvedValue([team('c9', 'Cloud9 Kia'), team('opp', 'Opponent')])
  vi.spyOn(client, 'getChampions').mockResolvedValue(champions)
  vi.spyOn(client, 'getDraftNext').mockImplementation(draftNext)
  vi.spyOn(client, 'getPlan').mockResolvedValue(plan)
})

afterEach(() => vi.restoreAllMocks())

async function lockIn(user: ReturnType<typeof userEvent.setup>, name: string) {
  const input = await screen.findByRole('combobox')
  await waitFor(() => expect(input).not.toBeDisabled())
  await user.type(input, name)
  await waitFor(() => expect(screen.getByRole('option', { name: new RegExp(`${name}.*Available`) })).toHaveAttribute('aria-selected', 'true'))
  await user.keyboard('{Enter}')
}

test('typing a champion and pressing Enter records the ban for the team drafting first', async () => {
  const user = userEvent.setup()
  renderWithProviders(<Harness />)
  await lockIn(user, 'Champ07')
  const opponent = await screen.findByRole('region', { name: 'Opponent draft' })
  expect(await within(opponent).findAllByTitle('Champ07')).not.toHaveLength(0)
})

test('Backspace in an empty search undoes the last action', async () => {
  const user = userEvent.setup()
  renderWithProviders(<Harness />)
  await lockIn(user, 'Champ07')
  const opponent = await screen.findByRole('region', { name: 'Opponent draft' })
  await within(opponent).findAllByTitle('Champ07')
  await user.keyboard('{Backspace}')
  await waitFor(() => expect(within(opponent).queryAllByTitle('Champ07')).toHaveLength(0))
})

test('a full draft is entered from the keyboard, B records the winner and the plan receives the game', async () => {
  const user = userEvent.setup()
  renderWithProviders(<Harness />)
  for (let i = 0; i < 20; i++) await lockIn(user, `Champ${String(i).padStart(2, '0')}`)
  expect(await screen.findByText('Who won game 1?')).toBeInTheDocument()
  await user.keyboard('b')
  const games = screen.getByRole('list', { name: 'Games' })
  await waitFor(() => expect(games).toHaveTextContent('won by Cloud9 Kia'))
  await user.click(screen.getByRole('button', { name: 'Open the updated plan' }))
  await waitFor(() => expect(client.getPlan).toHaveBeenCalled())
  const body = vi.mocked(client.getPlan).mock.calls.at(-1)?.[0]
  expect(body?.previous).toHaveLength(1)
  expect(body?.winners).toEqual(['c9'])
  // The loser takes blue side in the next game.
  expect(body?.current).toMatchObject({ blue_team_id: 'opp', red_team_id: 'c9', first_team_id: 'c9', actions: [] })
  const recorded = body?.previous[0]
  expect(recorded).toMatchObject({ blue_team_id: 'c9', red_team_id: 'opp', first_team_id: 'opp' })
  expect(recorded?.actions.map((a) => a.champion_id)).toEqual(Array.from({ length: 20 }, (_, i) => `c${i}`))
  expect(recorded?.actions[0]).toMatchObject({ action: 'ban', team_id: 'opp' })
  expect(recorded?.actions[6]).toMatchObject({ action: 'pick', team_id: 'opp' })
}, 30000)

test('Enter waits for the next step instead of reusing the previous legal set', async () => {
  const user = userEvent.setup()
  renderWithProviders(<Harness />)
  await lockIn(user, 'Champ07')
  // The next step is still loading: hold its answer back.
  let release: () => void = () => {}
  vi.mocked(client.getDraftNext).mockImplementation(
    (body) => new Promise((resolve) => (release = () => void draftNext(body).then(resolve))),
  )
  await lockIn(user, 'Champ08')
  await user.keyboard('Champ09{Enter}')
  const sides = screen.getAllByRole('region', { name: / draft$/ })
  expect(sides.flatMap((side) => within(side).queryAllByTitle('Champ09'))).toHaveLength(0)
  // Typing was kept, and Enter works once the fresh step arrives.
  expect(screen.getByRole('combobox')).toHaveValue('Champ09')
  release()
  await waitFor(() => expect(screen.getByRole('option', { name: /Champ09.*Available/ })).toHaveAttribute('aria-selected', 'true'))
  await user.keyboard('{Enter}')
  expect(await screen.findAllByTitle('Champ09')).not.toHaveLength(0)
})

test('board without teams shows the empty state in live mode only', async () => {
  const user = userEvent.setup()
  renderWithProviders(<SeriesBoardView onOpenPlan={() => {}} />)
  expect(await screen.findByText('Choose both teams first')).toBeInTheDocument()
  await user.click(screen.getByRole('radio', { name: 'Replay' }))
  expect(screen.queryByText('Choose both teams first')).not.toBeInTheDocument()
})
