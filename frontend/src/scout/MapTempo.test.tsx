import { screen, waitFor, within } from '@testing-library/react'
import * as client from '../api/client'
import type { RateOut, SideOut, TeamMacroOut, TeamOut, TeamPoolOut } from '../api/types'
import * as ddragon from '../champions/ddragon'
import { renderWithProviders } from '../test/render'
import { MapTempo } from './MapTempo'
import { ScoutView } from './ScoutView'

const rate = (taken: number, games: number): RateOut => ({ taken, games, rate: games === 0 ? null : taken / games })
const side = (wins: number, games: number): SideOut => ({ games, wins, win_rate: games === 0 ? null : wins / games })

const macro = (overrides: Partial<TeamMacroOut> = {}): TeamMacroOut => ({
  team_id: 'c9',
  games: 21,
  first_grubs: rate(13, 21),
  first_drake: rate(9, 20),
  first_herald: rate(6, 18),
  first_tower: rate(12, 21),
  first_tower_time_s: 725.4,
  first_drake_time_s: 305,
  blue: side(7, 12),
  red: side(4, 9),
  champions: [
    { champion_id: 'c1', champion_name: 'Azir', games: 5, first_grubs: rate(3, 5), first_drake: rate(2, 5), first_herald: rate(1, 4) },
    {
      champion_id: 'c2', champion_name: 'Nautilus', games: 3, first_grubs: rate(0, 0), first_drake: rate(1, 3), first_herald: rate(2, 3),
    },
  ],
  ...overrides,
})

function renderBox(data: TeamMacroOut) {
  renderWithProviders(<MapTempo teamName="Cloud9 Kia" macro={data} />)
  return screen.getByRole('region', { name: 'Cloud9 Kia map tempo' })
}

const rowOf = (box: HTMLElement, label: string) => within(box).getByRole('rowheader', { name: label }).closest('tr') as HTMLElement

beforeEach(() => {
  vi.spyOn(ddragon, 'loadChampionIndex').mockResolvedValue(new Map())
})

afterEach(() => vi.restoreAllMocks())

describe('MapTempo', () => {
  test('shows each first-objective rate as a whole percent with its counts', () => {
    const box = renderBox(macro())
    expect(rowOf(box, 'First grubs')).toHaveTextContent('62%13 of 21')
    expect(rowOf(box, 'First drake')).toHaveTextContent('45%9 of 20')
    expect(rowOf(box, 'Rift Herald')).toHaveTextContent('33%6 of 18')
    expect(rowOf(box, 'First tower')).toHaveTextContent('57%12 of 21')
  })

  test('shows times as m:ss rounded to the second', () => {
    const box = renderBox(macro())
    expect(rowOf(box, 'First tower at')).toHaveTextContent('12:05')
    expect(rowOf(box, 'First drake at')).toHaveTextContent('5:05')
  })

  test('shows side records as win rate with wins and losses', () => {
    const box = renderBox(macro())
    expect(rowOf(box, 'Blue side')).toHaveTextContent('58% (7–5)')
    expect(rowOf(box, 'Red side')).toHaveTextContent('44% (4–5)')
  })

  test('shows a dash for anything without data', () => {
    const box = renderBox(
      macro({ first_herald: rate(0, 0), first_tower_time_s: null, first_drake_time_s: null, red: side(0, 0) }),
    )
    expect(rowOf(box, 'Rift Herald')).toHaveTextContent(/^Rift Herald–$/)
    expect(rowOf(box, 'First tower at')).toHaveTextContent(/^First tower at–$/)
    expect(rowOf(box, 'First drake at')).toHaveTextContent(/^First drake at–$/)
    expect(rowOf(box, 'Red side')).toHaveTextContent(/^Red side–$/)
  })

  test('lists champions with games and the three rates', () => {
    renderBox(macro())
    const table = screen.getByRole('table', { name: 'Cloud9 Kia map tempo by champion' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)
    const cells = (row: HTMLElement) => within(row).getAllByRole('cell').map((cell) => cell.textContent)
    // The first cell also holds the icon's initials fallback, so only its name is checked.
    expect(within(rows[0]).getByText('Azir')).toBeInTheDocument()
    expect(cells(rows[0]).slice(1)).toEqual(['5', '60%', '40%', '25%'])
    expect(within(rows[1]).getByText('Nautilus')).toBeInTheDocument()
    expect(cells(rows[1]).slice(1)).toEqual(['3', '–', '33%', '67%'])
  })

  test('compact mode is marked for the dossier and keeps the same figures', () => {
    renderWithProviders(<MapTempo teamName="Cloud9 Kia" macro={macro()} compact />)
    const box = screen.getByRole('region', { name: 'Cloud9 Kia map tempo' })
    expect(box).toHaveAttribute('data-compact', 'true')
    expect(rowOf(box, 'First grubs')).toHaveTextContent('62%13 of 21')
  })

  test('is not marked compact by default', () => {
    const box = renderBox(macro())
    expect(box).not.toHaveAttribute('data-compact')
  })

  test('says so when the window has no games or no champion qualifies', () => {
    const { unmount } = renderWithProviders(<MapTempo teamName="Cloud9 Kia" macro={macro({ games: 0 })} />)
    expect(screen.getByText('No games in this window')).toBeInTheDocument()
    unmount()
    renderWithProviders(<MapTempo teamName="Cloud9 Kia" macro={macro({ champions: [] })} />)
    expect(screen.getByText('No champion played in 3 or more games')).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: /by champion/ })).not.toBeInTheDocument()
  })
})

describe('MapTempo in the scout view', () => {
  const teams: TeamOut[] = [
    { team_id: 'c9', name: 'Cloud9 Kia', league: 'LCS', games: 20, last_played: '2026-05-01T00:00:00Z' },
    { team_id: 't-b', name: 'Team Bravo', league: 'LCS', games: 20, last_played: '2026-05-01T00:00:00Z' },
  ]
  const emptyPool = (teamId: string): TeamPoolOut => ({
    team_id: teamId,
    as_of: '2026-05-01T00:00:00Z',
    roles: { top: [], jungle: [], mid: [], bot: [], support: [] },
    players: { top: [], jungle: [], mid: [], bot: [], support: [] },
  })

  beforeEach(() => {
    vi.spyOn(client, 'getTeams').mockResolvedValue(teams)
    vi.spyOn(client, 'getMeta').mockResolvedValue({ leagues: ['LCS', 'LEC'], patches: ['16.9'], first_game: null, last_game: null })
    vi.spyOn(client, 'getPool').mockImplementation(async (teamId) => emptyPool(teamId))
    vi.spyOn(client, 'getBans').mockResolvedValue([])
    vi.spyOn(client, 'getMacro').mockImplementation(async (teamId) => macro({ team_id: teamId }))
    vi.spyOn(client, 'getTendencies').mockRejectedValue(new client.ApiError(503, 'offline'))
    vi.spyOn(client, 'getEarlyGame').mockRejectedValue(new client.ApiError(503, 'offline'))
  })

  test('requests the map tempo with the same filters as the pool', async () => {
    renderWithProviders(<ScoutView />)
    expect(await screen.findByRole('region', { name: 'Cloud9 Kia map tempo' })).toBeInTheDocument()
    await waitFor(() => expect(client.getMacro).toHaveBeenCalledWith('c9', expect.objectContaining({ leagues: [] })))
    const [, macroFilters] = vi.mocked(client.getMacro).mock.calls[0]
    const [, poolFilters] = vi.mocked(client.getPool).mock.calls[0]
    expect(macroFilters).toEqual(poolFilters)
  })

  test('shows an error hint when the map tempo cannot be loaded', async () => {
    vi.spyOn(client, 'getMacro').mockRejectedValue(new client.ApiError(500, 'boom'))
    renderWithProviders(<ScoutView />)
    expect(await screen.findAllByText('The API answered 500: boom')).not.toHaveLength(0)
  })
})
