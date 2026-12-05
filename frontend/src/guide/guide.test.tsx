import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setRole } from '../prefs/role'
import type { SeriesSetup } from '../series/SeriesContext'
import { useSeries } from '../series/SeriesContext'
import { renderWithProviders } from '../test/render'
import { Checklist } from './Checklist'
import { GuideProvider, useGuide } from './GuideContext'
import { NextStep } from './NextStep'

let series: SeriesSetup
let guide: ReturnType<typeof useGuide>
function Probe() {
  series = useSeries()
  guide = useGuide()
  return null
}

const mount = () =>
  renderWithProviders(
    <GuideProvider>
      <Probe />
      <Checklist />
    </GuideProvider>,
  )

const progress = () => Number(screen.getByRole('progressbar').getAttribute('aria-valuenow'))
const item = (name: string) => screen.getByRole('listitem', { name: (_, element) => element.textContent?.startsWith(name) ?? false })
const savedGuide = () => JSON.parse(localStorage.getItem('fsp.guide') ?? 'null')

function chooseTeams() {
  act(() => {
    series.setOurs('c9')
    series.setOpponent('opp')
  })
}

function recordWonGame() {
  for (let i = 0; i < 20; i++) {
    act(() => series.record({ type: 'act', action: { action: 'pick', team_id: 'c9', champion_id: `c${i}` } }))
  }
  act(() => series.record({ type: 'win', team: 'c9' }))
}

beforeEach(() => {
  setRole('coach')
  window.location.hash = '#/scout'
})

test('choosing both teams ticks the first two steps', () => {
  mount()
  expect(progress()).toBe(0)
  act(() => series.setOurs('c9'))
  expect(progress()).toBe(1)
  act(() => series.setOpponent('opp'))
  expect(progress()).toBe(2)
  expect(item('Choose your team')).toHaveTextContent('done')
  expect(item('Choose the opponent')).toHaveTextContent('done')
  expect(item('Read the series plan')).toHaveTextContent('not done')
})

test('opening the plan with both teams ticks the third step', async () => {
  mount()
  act(() => series.setOurs('c9'))
  act(() => {
    window.location.hash = '#/plan'
  })
  await waitFor(() => expect(window.location.hash).toBe('#/plan'))
  expect(progress()).toBe(1)
  act(() => series.setOpponent('opp'))
  await waitFor(() => expect(progress()).toBe(3))
  expect(item('Read the series plan')).toHaveTextContent('done')
})

test('recording a live game ticks the last step and the guide completes', async () => {
  const user = userEvent.setup()
  mount()
  chooseTeams()
  act(() => {
    window.location.hash = '#/plan'
  })
  await waitFor(() => expect(progress()).toBe(3))
  recordWonGame()
  expect(progress()).toBe(4)
  expect(screen.getByText('Guide complete')).toBeInTheDocument()
  expect(screen.getByText('4 of 4')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Hide' }))
  expect(screen.queryByText('Guide complete')).not.toBeInTheDocument()
})

test('changing teams afterwards keeps every step ticked', async () => {
  mount()
  chooseTeams()
  act(() => {
    window.location.hash = '#/plan'
  })
  await waitFor(() => expect(progress()).toBe(3))
  recordWonGame()
  expect(progress()).toBe(4)
  act(() => series.setOpponent(null))
  act(() => series.setOurs(null))
  expect(series.board.games).toHaveLength(0)
  expect(progress()).toBe(4)
  expect(savedGuide().steps).toEqual([true, true, true, true])
})

test('a game stepped through in a replay does not tick the last step', () => {
  mount()
  chooseTeams()
  expect(progress()).toBe(2)
  const draft = Array.from({ length: 20 }, (_, i) => ({ action: 'pick' as const, team_id: 'x', champion_id: `c${i}` }))
  const game = { blue: 'x', red: 'y', first: 'x', winner: 'x', actions: draft }
  act(() => series.loadReplay({ ours: 'x', opponent: 'y', bestOf: 3, asOf: '2026-01-01T00:00:00Z', games: [game] }))
  expect(series.asOf).not.toBeNull()
  expect(series.board.games[0].winner).toBe('x')
  expect(series.liveGamesRecorded).toBe(0)
  expect(progress()).toBe(2)
  expect(savedGuide().steps[3]).toBe(false)
})

test('a replay loaded before any live choice ticks nothing', () => {
  mount()
  act(() => series.loadReplay({ ours: 'x', opponent: 'y', bestOf: 3, asOf: '2026-01-01T00:00:00Z', games: [] }))
  expect(progress()).toBe(0)
})

test('the checklist is not shown for a player', () => {
  setRole('player')
  mount()
  expect(screen.queryByText('Get set up')).not.toBeInTheDocument()
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
})

test('the checklist shows its heading, count, items and Hide for a coach', () => {
  mount()
  expect(screen.getByText('Get set up')).toBeInTheDocument()
  expect(screen.getByText('0 of 4')).toBeInTheDocument()
  expect(screen.getAllByRole('listitem').map((li) => li.textContent?.split(' — ')[0])).toEqual([
    'Choose your team',
    'Choose the opponent',
    'Read the series plan',
    'Record a game',
  ])
  expect(screen.getByRole('button', { name: 'Hide' })).toBeInTheDocument()
})

test('Hide persists across a remount', async () => {
  const user = userEvent.setup()
  const first = mount()
  await user.click(screen.getByRole('button', { name: 'Hide' }))
  expect(screen.queryByText('Get set up')).not.toBeInTheDocument()
  first.unmount()
  mount()
  expect(screen.queryByText('Get set up')).not.toBeInTheDocument()
  expect(guide.state.hidden).toBe(true)
})

test('ticks persist across a remount', () => {
  const first = mount()
  act(() => series.setOurs('c9'))
  first.unmount()
  mount()
  expect(progress()).toBe(1)
})

test('a stored guide of the wrong shape starts fresh', () => {
  localStorage.setItem('fsp.guide', JSON.stringify({ steps: [true], hidden: 'yes' }))
  mount()
  expect(progress()).toBe(0)
})

test('restart clears the hidden flag, the seen tour and the ticks of facts that no longer hold', () => {
  mount()
  chooseTeams()
  act(() => guide.hide())
  act(() => guide.requestTour('s1'))
  act(() => guide.finishTour())
  expect(guide.state).toEqual({ steps: [true, true, false, false], hidden: true, tourSeen: true })
  act(() => guide.restart())
  // The teams are still chosen, so those two steps tick again at once.
  expect(guide.state).toEqual({ steps: [true, true, false, false], hidden: false, tourSeen: false })
  expect(progress()).toBe(2)
})

test('a requested tour is pending until it finishes and is not stored', () => {
  mount()
  expect(guide.pendingTour).toBeNull()
  act(() => guide.requestTour('series-1'))
  expect(guide.pendingTour).toBe('series-1')
  expect(guide.state.tourSeen).toBe(false)
  expect(JSON.stringify(savedGuide())).not.toContain('series-1')
  act(() => guide.finishTour())
  expect(guide.pendingTour).toBeNull()
  expect(guide.state.tourSeen).toBe(true)
  expect(savedGuide().tourSeen).toBe(true)
})

test('the next step bar sends Scout to Plan and Plan to the board', async () => {
  const user = userEvent.setup()
  renderWithProviders(
    <>
      <SeriesProbe />
      <NextStep page="scout" />
      <NextStep page="plan" />
    </>,
  )
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
  act(() => {
    series.setOurs('c9')
    series.setOpponent('opp')
  })
  expect(screen.getByText('Both teams are set. The plan shows what to ban, take and save across the series.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Plan this series' }))
  await waitFor(() => expect(window.location.hash).toBe('#/plan'))
  expect(
    screen.getByText('During the match, enter each ban and pick on the board and this plan updates with them.'),
  ).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Open series board' }))
  await waitFor(() => expect(window.location.hash).toBe('#/board'))
})

test('the next step bar shows for a player too', () => {
  setRole('player')
  renderWithProviders(
    <>
      <SeriesProbe />
      <NextStep page="scout" />
    </>,
  )
  act(() => {
    series.setOurs('c9')
    series.setOpponent('opp')
  })
  expect(within(document.body).getByRole('button', { name: 'Plan this series' })).toBeInTheDocument()
})

function SeriesProbe() {
  series = useSeries()
  return null
}

test('restart re-checks the facts that are still true', () => {
  mount()
  chooseTeams()
  expect(progress()).toBe(2)
  act(() => guide.restart())
  expect(progress()).toBe(2)
  expect(guide.state.steps).toEqual([true, true, false, false])
})

test('choosing a role shows or hides the checklist without a page change', () => {
  localStorage.removeItem('fsp.role')
  mount()
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  act(() => setRole('coach'))
  expect(screen.getByRole('progressbar')).toBeInTheDocument()
  act(() => setRole('player'))
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
})

test('a replay hand-off is pending until cleared and starts no tour', () => {
  mount()
  act(() => guide.openReplay('s9'))
  expect(guide.pendingReplay).toBe('s9')
  expect(guide.pendingTour).toBeNull()
  act(() => guide.clearReplay())
  expect(guide.pendingReplay).toBeNull()
})

test('a tour and a replay request replace each other without marking the tour seen', () => {
  mount()
  act(() => guide.requestTour('A'))
  act(() => guide.openReplay('B'))
  expect(guide.pendingTour).toBeNull()
  expect(guide.pendingReplay).toBe('B')
  expect(guide.state.tourSeen).toBe(false)
  act(() => guide.requestTour('C'))
  expect(guide.pendingReplay).toBeNull()
  expect(guide.pendingTour).toBe('C')
})
