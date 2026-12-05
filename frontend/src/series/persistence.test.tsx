import { act, render, screen } from '@testing-library/react'
import { readPersistedSeries } from '../prefs/persistedSeries'
import { SeriesProvider, useSeries, type SeriesSetup } from './SeriesContext'

let series: SeriesSetup
function Probe() {
  series = useSeries()
  return (
    <p>
      {series.ours}/{series.opponent} games:{series.board.games.length} asOf:{String(series.asOf)}
    </p>
  )
}
const mount = () =>
  render(
    <SeriesProvider initial={readPersistedSeries()}>
      <Probe />
    </SeriesProvider>,
  )

function recordOneGame() {
  act(() => {
    series.setOurs('c9')
    series.setOpponent('opp')
  })
  for (let i = 0; i < 20; i++) {
    act(() => series.record({ type: 'act', action: { action: 'pick', team_id: 'c9', champion_id: `c${i}` } }))
  }
  act(() => series.record({ type: 'win', team: 'c9' }))
}

test('live series survives reload', () => {
  const first = mount()
  recordOneGame()
  expect(screen.getByText(/games:2/)).toBeInTheDocument()
  first.unmount()
  mount()
  expect(screen.getByText(/c9\/opp games:2/)).toBeInTheDocument()
  expect(series.board.games[0].winner).toBe('c9')
  expect(series.board.games[0].actions).toHaveLength(20)
})

test('replay is not persisted', () => {
  const first = mount()
  recordOneGame()
  act(() => series.loadReplay({ ours: 'x', opponent: 'y', bestOf: 3, asOf: '2026-01-01T00:00:00Z', games: [] }))
  expect(screen.getByText(/x\/y/)).toBeInTheDocument()
  first.unmount()
  mount()
  expect(screen.getByText(/c9\/opp games:2 asOf:null/)).toBeInTheDocument()
})

const writes: string[] = []
beforeEach(() => {
  writes.length = 0
  const set = Storage.prototype.setItem
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
    if (key === 'fsp.series') writes.push(value)
    set.call(this, key, value)
  })
})
afterEach(() => vi.restoreAllMocks())

const replayGames = [
  { blue: 'x', red: 'y', first: 'x', winner: null, actions: [{ action: 'pick' as const, team_id: 'x', champion_id: 'replay-pick' }] },
]
const replay = { ours: 'x', opponent: 'y', bestOf: 3, asOf: '2026-01-01T00:00:00Z', games: replayGames }

test('a replay never reaches storage, even through same-value setters', () => {
  mount()
  recordOneGame()
  act(() => series.loadReplay(replay))
  expect(series.board.games[0].actions[0].champion_id).toBe('replay-pick')
  act(() => {
    series.setOurs('x')
    series.setOpponent('y')
    series.setBestOf(3)
    series.setPreset(series.preset)
  })
  expect(series.asOf).not.toBeNull()
  expect(series.board.games[0].actions[0].champion_id).toBe('replay-pick')
  expect(writes.length).toBeGreaterThan(0)
  for (const write of writes) expect(write).not.toContain('replay-pick')
})

test('leaving a replay restores the live setup, rules and games', () => {
  const first = mount()
  recordOneGame()
  act(() => series.setPreset('soft'))
  act(() => series.loadReplay(replay))
  act(() => series.leaveReplay())
  expect(screen.getByText(/c9\/opp games:2 asOf:null/)).toBeInTheDocument()
  expect(series.preset).toBe('soft')
  first.unmount()
  mount()
  expect(screen.getByText(/c9\/opp games:2 asOf:null/)).toBeInTheDocument()
  expect(series.preset).toBe('soft')
  expect(series.board.games[0].winner).toBe('c9')
})

test('leaving the replay mode before choosing a series keeps the live games', () => {
  const first = mount()
  recordOneGame()
  act(() => series.leaveReplay())
  expect(screen.getByText(/c9\/opp games:2/)).toBeInTheDocument()
  first.unmount()
  mount()
  expect(screen.getByText(/c9\/opp games:2/)).toBeInTheDocument()
})

test('choosing a team during a replay returns to the live series first', () => {
  mount()
  recordOneGame()
  act(() => series.loadReplay(replay))
  act(() => series.setBestOf(5))
  expect(series.asOf).toBeNull()
  expect(series.ours).toBe('c9')
  for (const write of writes) expect(write).not.toContain('replay-pick')
})

test('an opponent equal to our live team is refused and the recording is kept', () => {
  mount()
  recordOneGame()
  act(() => series.loadReplay(replay))
  const before = localStorage.getItem('fsp.series')
  act(() => series.setOpponent('c9'))
  expect(series.asOf).not.toBeNull()
  expect(localStorage.getItem('fsp.series')).toBe(before)
  act(() => series.leaveReplay())
  expect(screen.getByText(/c9\/opp games:2/)).toBeInTheDocument()
  expect(readPersistedSeries()?.games).toHaveLength(2)
})

test('a stored series with no teams still counts as restored', () => {
  localStorage.setItem('fsp.series', JSON.stringify({ ours: null, opponent: null, bestOf: 5, preset: 'hard', games: [] }))
  mount()
  expect(series.restored).toBe(true)
})
