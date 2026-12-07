import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, useState } from 'react'
import * as client from '../api/client'
import type { ChampionOut, DraftNextRequest, PlanOut, SeriesDetailOut, TeamOut } from '../api/types'
import * as ddragon from '../champions/ddragon'
import { GuideProvider, useGuide } from '../guide/GuideContext'
import { PlanView } from '../plan/PlanView'
import { useSeries } from '../series/SeriesContext'
import { makeQueryClient } from '../providers'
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

/** The champion ids of the current game in the latest draft request, which is how the board reports what it recorded. */
const requestedActions = () => vi.mocked(client.getDraftNext).mock.calls.at(-1)?.[0].current.actions.map((a) => a.champion_id)

/** Holds every later draft-next answer back until `release` is called. */
function holdDraftNext() {
  let release: () => void = () => {}
  vi.mocked(client.getDraftNext).mockImplementation(
    (body) => new Promise((resolve) => (release = () => void draftNext(body).then(resolve))),
  )
  return () => release()
}

test('Enter pressed while the next step loads waits for its legal set and then locks in', async () => {
  const user = userEvent.setup()
  renderWithProviders(<Harness />)
  await lockIn(user, 'Champ07')
  const release = holdDraftNext()
  await lockIn(user, 'Champ08')
  await user.keyboard('Champ09{Enter}')
  const sides = screen.getAllByRole('region', { name: / draft$/ })
  expect(sides.flatMap((side) => within(side).queryAllByTitle('Champ09'))).toHaveLength(0)
  // Typing was kept, and the Enter locks in once the fresh step arrives, without a second press.
  expect(screen.getByRole('combobox')).toHaveValue('Champ09')
  release()
  await waitFor(() => expect(screen.getByRole('combobox')).toHaveValue(''))
  await waitFor(() => expect(requestedActions()).toEqual(['c7', 'c8', 'c9']))
})

test('swapping the first drafter while the opening ban loads drops the waiting Enter', async () => {
  const user = userEvent.setup()
  const release = holdDraftNext()
  renderWithProviders(<Harness />)
  const input = await screen.findByRole('combobox')
  await user.type(input, 'Champ07{Enter}')
  await user.click(screen.getByRole('button', { name: 'Swap first drafter' }))
  release()
  await waitFor(() => expect(screen.getByRole('option', { name: /Champ07.*Available/ })).toHaveAttribute('aria-selected', 'true'))
  const sides = screen.getAllByRole('region', { name: / draft$/ })
  expect(sides.flatMap((side) => within(side).queryAllByTitle('Champ07'))).toHaveLength(0)
  expect(input).toHaveValue('Champ07')
  expect(requestedActions()).toEqual([])
})

test('a failed next step drops the waiting Enter and a successful refetch records nothing by itself', async () => {
  const user = userEvent.setup()
  const queries = makeQueryClient()
  renderWithProviders(<Harness />, queries)
  await lockIn(user, 'Champ07')
  // The next step's request fails only after the Enter was pressed; the refetch then succeeds.
  let reject: () => void = () => {}
  vi.mocked(client.getDraftNext).mockImplementationOnce(() => new Promise((_, fail) => (reject = () => fail(new Error('server down')))))
  await lockIn(user, 'Champ08')
  await user.keyboard('Champ09{Enter}')
  await act(async () => reject())
  expect(await screen.findByText(/server down/)).toBeInTheDocument()
  expect(screen.getByRole('combobox')).toHaveValue('Champ09')
  await act(async () => {
    await queries.refetchQueries({ queryKey: ['draft-next'], type: 'active' })
  })
  await waitFor(() => expect(screen.getByRole('option', { name: /Champ09.*Available/ })).toHaveAttribute('aria-selected', 'true'))
  expect(screen.getByRole('combobox')).toHaveValue('Champ09')
  expect(requestedActions()).toEqual(['c7', 'c8'])
})

test('board without teams shows the empty state in live mode only', async () => {
  const user = userEvent.setup()
  renderWithProviders(<SeriesBoardView onOpenPlan={() => {}} />)
  expect(await screen.findByText('Choose both teams first')).toBeInTheDocument()
  await user.click(screen.getByRole('radio', { name: 'Replay' }))
  // The empty state fades out before the replay picker takes its place.
  await waitFor(() => expect(screen.queryByText('Choose both teams first')).not.toBeInTheDocument())
  expect(await screen.findByRole('combobox', { name: 'Historical series' })).toBeInTheDocument()
})

test('Restart series stays in the header in replay mode, disabled', async () => {
  const user = userEvent.setup()
  renderWithProviders(<Harness />)
  await screen.findByRole('region', { name: 'Opponent draft' })
  expect(screen.getByRole('button', { name: 'Restart series' })).toBeDisabled()
  await user.click(screen.getByRole('radio', { name: 'Replay' }))
  expect(screen.getByRole('button', { name: 'Restart series' })).toBeDisabled()
  expect(await screen.findByRole('combobox', { name: 'Historical series' })).toBeInTheDocument()
  await user.click(screen.getByRole('radio', { name: 'Live' }))
  await waitFor(() => expect(screen.queryByRole('combobox', { name: 'Historical series' })).not.toBeInTheDocument())
  expect(screen.getByRole('button', { name: 'Restart series' })).toBeInTheDocument()
})

test('Live shows a status line and Replay the picker in one slot of the same height', async () => {
  const user = userEvent.setup()
  renderWithProviders(<Harness />)
  const slot = await screen.findByTestId('mode-slot')
  expect(within(slot).getByText('Recording live · Game 1')).toBeInTheDocument()
  expect(within(slot).queryByRole('combobox', { name: 'Historical series' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('radio', { name: 'Replay' }))
  await waitFor(() => expect(screen.queryByText('Recording live · Game 1')).not.toBeInTheDocument())
  const replaySlot = await screen.findByTestId('mode-slot')
  expect(within(replaySlot).getByRole('combobox', { name: 'Historical series' })).toBeInTheDocument()
  // The explanation sits behind an info button instead of a sentence that wraps.
  expect(within(replaySlot).getByRole('button', { name: /Replays use only games played before the series started/ })).toBeInTheDocument()
  expect(within(replaySlot).queryByText(/Replays use only games/)).not.toBeInTheDocument()
})

interface HandoffOptions {
  tour?: boolean
  listed?: boolean
  /** Hold the first detail response until `release` is called; the board is not waited on. */
  hold?: boolean
}

async function mountWithHandoff({ tour = false, listed = true, hold = false }: HandoffOptions = {}) {
  const user = userEvent.setup()
  const replayed: SeriesDetailOut = {
    summary: { series_id: 's1', league: 'LCS', event: null, started_at: '2026-05-02T18:00:00Z', best_of: 3, team_a: 'c9', team_a_name: 'Cloud9 Kia', team_b: 'opp', team_b_name: 'Opponent', wins_a: 2, wins_b: 0 },
    as_of: '2026-05-02T18:00:00Z',
    games: [{ game_number: 1, blue_team_id: 'c9', red_team_id: 'opp', first_team_id: 'opp', winner_team_id: 'c9', actions: Array.from({ length: 20 }, (_, i) => ({ action: i < 6 ? ('ban' as const) : ('pick' as const), team_id: i % 2 ? 'c9' : 'opp', champion_id: `c${i}` })) }],
  }
  vi.spyOn(client, 'getTeams').mockResolvedValue([team('c9', 'Cloud9 Kia'), team('opp', 'Opponent'), team('live1', 'Live One'), team('live2', 'Live Two')])
  vi.spyOn(client, 'getSeriesList').mockResolvedValue(listed ? [replayed.summary] : [])
  const getDetail = vi.spyOn(client, 'getSeriesDetail').mockResolvedValue(replayed)
  let release: (() => void) | undefined
  if (hold) getDetail.mockImplementationOnce(() => new Promise((resolve) => (release = () => resolve(replayed))))
  let guide!: ReturnType<typeof useGuide>
  // Like the Start page: a recorded live pick exists, then the hand-off is set, then the board opens.
  function Harness() {
    guide = useGuide()
    const { setOurs, setOpponent, record, asOf, ours, opponent } = useSeries()
    const [step, setStep] = useState<'seed' | 'board' | 'away'>('seed')
    useEffect(() => {
      setOurs('live1')
      setOpponent('live2')
      record({ type: 'act', action: { action: 'ban', team_id: 'live1', champion_id: 'c0' } })
    }, [setOurs, setOpponent, record])
    const open = () => {
      if (tour) guide.requestTour('s1')
      else guide.openReplay('s1')
      setStep('board')
    }
    return (
      <>
        <output aria-label="state">{`${asOf ? 'replay' : 'live'}:${ours}:${opponent}`}</output>
        <button onClick={open}>Open</button>
        <button onClick={() => setStep('away')}>Leave</button>
        <button onClick={() => setStep('board')}>Return</button>
        {/* Scout's opponent picker calls the same setter. */}
        <button onClick={() => setOpponent('c9')}>Change opponent</button>
        {step === 'board' && <SeriesBoardView onOpenPlan={() => {}} />}
      </>
    )
  }
  const queryClient = makeQueryClient()
  renderWithProviders(
    <GuideProvider>
      <Harness />
    </GuideProvider>,
    queryClient,
  )
  // The live pick is saved before any replay is loaded.
  const saved = await waitFor(() => {
    const value = localStorage.getItem('fsp.series')
    expect(JSON.parse(value ?? 'null')?.games?.length).toBe(1)
    return value
  })
  await user.click(screen.getByRole('button', { name: 'Open' }))
  expect(await screen.findByRole('radio', { name: 'Replay' })).toBeChecked()
  if (hold) {
    await waitFor(() => expect(release).toBeDefined())
    return { user, getDetail, saved, queryClient, guide: () => guide, release: () => act(() => release?.()) }
  }
  expect(await screen.findByRole('region', { name: 'Cloud9 Kia draft' })).toBeInTheDocument()
  expect(localStorage.getItem('fsp.series')).toBe(saved)
  expect(getDetail).toHaveBeenCalledTimes(1)
  return { user, getDetail, saved, queryClient, guide: () => guide, release: () => {} }
}

const pickerInput = () => screen.getAllByLabelText('Historical series').find((el) => el.tagName === 'INPUT' && el.getAttribute('type') !== 'hidden') as HTMLInputElement

test('a pending replay seeds only the first replay session and leaves the live series alone', async () => {
  const { user, getDetail, saved } = await mountWithHandoff()
  await user.click(screen.getByRole('radio', { name: 'Live' }))
  expect(screen.getByLabelText('state')).toHaveTextContent('live:live1')
  await user.click(screen.getByRole('radio', { name: 'Replay' }))
  expect(getDetail).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('region', { name: 'Cloud9 Kia draft' })).not.toBeInTheDocument()
  expect(screen.getByLabelText('state')).toHaveTextContent('live:live1')
  expect(localStorage.getItem('fsp.series')).toBe(saved)
})

test('returning to the board resumes the loaded replay at the same step', async () => {
  const { user, getDetail, saved } = await mountWithHandoff()
  await user.click(document.body)
  await user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}')
  expect(await screen.findByText('Step 3 of 20')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Leave' }))
  await user.click(screen.getByRole('button', { name: 'Return' }))
  expect(screen.getByRole('radio', { name: 'Replay' })).toBeChecked()
  expect(await screen.findByText('Step 3 of 20')).toBeInTheDocument()
  expect(screen.getByLabelText('state')).toHaveTextContent('replay:c9')
  await waitFor(() => expect(pickerInput().value).toMatch(/Cloud9 Kia vs Opponent · 2–0/))
  expect(getDetail).toHaveBeenCalledTimes(1)
  expect(localStorage.getItem('fsp.series')).toBe(saved)
  // An explicit Live click ends the replay for good.
  await user.click(screen.getByRole('radio', { name: 'Live' }))
  await user.click(screen.getByRole('button', { name: 'Leave' }))
  await user.click(screen.getByRole('button', { name: 'Return' }))
  expect(screen.getByRole('radio', { name: 'Live' })).toBeChecked()
  expect(screen.getByLabelText('state')).toHaveTextContent('live:live1')
})

test('a cold detail query still resumes at the saved step and a series missing from the list stays selected', async () => {
  const { user, getDetail, queryClient, saved } = await mountWithHandoff({ listed: false })
  await waitFor(() => expect(pickerInput().value).toMatch(/Cloud9 Kia vs Opponent · 2–0/))
  await user.click(document.body)
  await user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}')
  expect(await screen.findByText('Step 3 of 20')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Leave' }))
  queryClient.removeQueries({ queryKey: ['series', 's1'] })
  let release!: () => void
  const real = getDetail.getMockImplementation()
  getDetail.mockImplementationOnce(async (id) => {
    await new Promise<void>((resolve) => (release = resolve))
    return (await (real ?? (() => Promise.reject(new Error('no detail'))))(id)) as SeriesDetailOut
  })
  await user.click(screen.getByRole('button', { name: 'Return' }))
  await waitFor(() => expect(release).toBeDefined())
  act(() => release())
  expect(await screen.findByText('Step 3 of 20')).toBeInTheDocument()
  await waitFor(() => expect(pickerInput().value).toMatch(/Cloud9 Kia vs Opponent · 2–0/))
  expect(localStorage.getItem('fsp.series')).toBe(saved)
})

test('an unfinished tour is taken over once; a later visit resumes the replay and Live cancels the tour', async () => {
  const { user, saved, guide } = await mountWithHandoff({ tour: true })
  expect(guide().pendingTour).toBeNull()
  expect(guide().activeTour).toBe('s1')
  // The replay's arrow keys wait while the tour is open, so the step buttons move it.
  for (let i = 0; i < 3; i++) await user.click(screen.getByRole('button', { name: 'Next step' }))
  expect(await screen.findByText('Step 3 of 20')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Leave' }))
  await user.click(screen.getByRole('button', { name: 'Return' }))
  expect(await screen.findByText('Step 3 of 20')).toBeInTheDocument()
  expect(guide().activeTour).toBe('s1')
  await user.click(screen.getByRole('radio', { name: 'Live' }))
  expect(guide().activeTour).toBeNull()
  expect(guide().state.tourSeen).toBe(false)
  await user.click(screen.getByRole('button', { name: 'Leave' }))
  await user.click(screen.getByRole('button', { name: 'Return' }))
  expect(screen.getByRole('radio', { name: 'Live' })).toBeChecked()
  expect(localStorage.getItem('fsp.series')).toBe(saved)
})

test('a tour left before its series loaded reopens on that series at the start, and Live cancels it', async () => {
  const { user, saved, guide, release, getDetail } = await mountWithHandoff({ tour: true, hold: true })
  expect(guide().activeTour).toBe('s1')
  await user.click(screen.getByRole('button', { name: 'Leave' }))
  release()
  await waitFor(() => expect(getDetail).toHaveBeenCalledTimes(1))
  await user.click(screen.getByRole('button', { name: 'Return' }))
  expect(screen.getByRole('radio', { name: 'Replay' })).toBeChecked()
  expect(await screen.findByText('Step 0 of 20')).toBeInTheDocument()
  await waitFor(() => expect(pickerInput().value).toMatch(/Cloud9 Kia vs Opponent · 2–0/))
  expect(guide().activeTour).toBe('s1')
  await user.click(screen.getByRole('radio', { name: 'Live' }))
  expect(guide().activeTour).toBeNull()
  expect(guide().state.tourSeen).toBe(false)
  expect(screen.getByLabelText('state')).toHaveTextContent('live:live1')
  expect(localStorage.getItem('fsp.series')).toBe(saved)
})

test('clicking Live while Live is already shown still cancels a tour request', async () => {
  const { user, guide } = await mountWithHandoff()
  await user.click(screen.getByRole('radio', { name: 'Live' }))
  act(() => guide().requestTour('s1'))
  expect(guide().pendingTour).toBe('s1')
  await user.click(screen.getByRole('radio', { name: 'Live' }))
  expect(guide().pendingTour).toBeNull()
  expect(guide().state.tourSeen).toBe(false)
})

test('a team change made away from the board ends the replay, so the board returns in Live with the edit', async () => {
  const { user } = await mountWithHandoff()
  await user.click(screen.getByRole('button', { name: 'Leave' }))
  await user.click(screen.getByRole('button', { name: 'Change opponent' }))
  expect(screen.getByLabelText('state')).toHaveTextContent('live:live1:c9')
  await user.click(screen.getByRole('button', { name: 'Return' }))
  expect(screen.getByRole('radio', { name: 'Live' })).toBeChecked()
  expect(screen.getByLabelText('state')).toHaveTextContent('live:live1:c9')
  expect(screen.queryByLabelText('Historical series')).not.toBeInTheDocument()
  await waitFor(() => expect(JSON.parse(localStorage.getItem('fsp.series') ?? 'null')).toMatchObject({ ours: 'live1', opponent: 'c9' }))
})
