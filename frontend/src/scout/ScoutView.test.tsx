import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as client from '../api/client'
import type { BanTendencyOut, ChampionComfortOut, TeamEarlyGameOut, TeamMacroOut, TeamOut, TeamPoolOut, TeamTendenciesOut } from '../api/types'
import * as ddragon from '../champions/ddragon'
import { useEffect } from 'react'
import { useSeries } from '../series/SeriesContext'
import { renderWithProviders } from '../test/render'
import { ScoutView } from './ScoutView'

const team = (team_id: string, name: string): TeamOut => ({
  team_id, name, league: 'LCS', games: 20, last_played: '2026-05-01T00:00:00Z',
})

const champ = (id: string, comfort: number, games = 4): ChampionComfortOut => ({
  champion_id: id, champion_name: `Champ ${id}`, games, wins: 2, n_eff: games, win_rate_smoothed: 0.55,
  comfort, last_played: '2026-04-20T00:00:00Z',
})

function pool(teamId: string, mid: ChampionComfortOut[] = [champ('m1', 0.8), champ('m2', 0.4)]): TeamPoolOut {
  return {
    team_id: teamId,
    as_of: '2026-05-01T00:00:00Z',
    roles: { top: [champ('t1', 0.7, 6)], jungle: [champ('j1', 0.6, 6)], mid, bot: [champ('b1', 0.5, 6)], support: [] },
    players: {
      top: [{ player_id: 'p1', name: 'Topper', games: 6, champions: [champ('t1', 0.7, 6)] }],
      jungle: [],
      mid: [{ player_id: 'p3', name: 'Middy', games: 6, champions: mid }],
      bot: [], support: [],
    },
  }
}

const bans: BanTendencyOut[] = Array.from({ length: 10 }, (_, i) => ({
  champion_id: `x${i}`, champion_name: `Banned ${i}`, ban_rate_by_team: 0, ban_rate_against_team: (10 - i) / 20,
  phase1_share_by_team: 0,
}))

const noMacro = (teamId: string): TeamMacroOut => {
  const rate = { taken: 0, games: 0, rate: null }
  const side = { games: 0, wins: 0, win_rate: null }
  return {
    team_id: teamId, games: 0, first_grubs: rate, first_drake: rate, first_herald: rate, first_tower: rate,
    first_tower_time_s: null, first_drake_time_s: null, blue: side, red: side, champions: [],
  }
}

const noTendencies = (teamId: string): TeamTendenciesOut => ({
  team_id: teamId, games: 0, first_picks_drafting_first: [], first_picks_drafting_second: [], last_picks: [], flex_picks: [],
  pocket_picks: [],
})

const noEarlyGame = (teamId: string): TeamEarlyGameOut => ({
  team_id: teamId, games: 0, points: [], points_total: 0, first_blood: { taken: 0, games: 0, rate: null }, first_blood_time_s: null,
  first_gank: [], first_gank_games: 0, no_early_gank: 0, first_gank_time_s: null, kill_regions: [],
})

beforeEach(() => {
  vi.spyOn(ddragon, 'loadChampionIndex').mockResolvedValue(new Map())
  vi.spyOn(client, 'getTeams').mockResolvedValue([team('t-a', 'Team Alpha'), team('c9', 'Cloud9 Kia'), team('t-b', 'Team Bravo')])
  vi.spyOn(client, 'getMeta').mockResolvedValue({ leagues: ['LCS', 'LEC'], patches: ['16.9', '16.8'], first_game: null, last_game: null })
  vi.spyOn(client, 'getPool').mockImplementation(async (teamId) => pool(teamId))
  vi.spyOn(client, 'getBans').mockResolvedValue(bans)
  vi.spyOn(client, 'getMacro').mockImplementation(async (teamId) => noMacro(teamId))
  vi.spyOn(client, 'getTendencies').mockImplementation(async (teamId) => noTendencies(teamId))
  vi.spyOn(client, 'getEarlyGame').mockImplementation(async (teamId) => noEarlyGame(teamId))
})

afterEach(() => vi.restoreAllMocks())

test('defaults to cloud9 kia when present', async () => {
  renderWithProviders(<ScoutView />)
  expect(await screen.findByRole('heading', { name: 'Cloud9 Kia' })).toBeInTheDocument()
  await waitFor(() => expect(client.getPool).toHaveBeenCalledWith('c9', expect.objectContaining({ leagues: [] })))
})

test('shows busy placeholders shaped like the team columns while the team list loads', () => {
  vi.spyOn(client, 'getTeams').mockReturnValue(new Promise(() => {}))
  renderWithProviders(<ScoutView />)
  const busy = document.querySelectorAll('[aria-busy="true"]')
  expect(busy.length).toBeGreaterThan(0)
  expect(screen.getAllByText('Loading…').length).toBeGreaterThan(0)
  expect(screen.queryByRole('heading', { name: 'Cloud9 Kia' })).toBeNull()
})

test('role tables show comfort ordered champions', async () => {
  renderWithProviders(<ScoutView />)
  const mid = await screen.findByRole('region', { name: 'Cloud9 Kia mid' })
  const rows = within(mid).getAllByRole('row').slice(1)
  expect(rows.map((row) => within(row).getByText(/^Champ /).textContent)).toEqual(['Champ m1', 'Champ m2'])
  expect(within(mid).getByText('Middy')).toBeInTheDocument()
})

test('role without games shows empty state', async () => {
  renderWithProviders(<ScoutView />)
  const support = await screen.findByRole('region', { name: 'Cloud9 Kia support' })
  expect(within(support).getByText('No games in this window')).toBeInTheDocument()
})

test('bans against list shows top eight', async () => {
  renderWithProviders(<ScoutView />)
  const list = await screen.findByRole('list', { name: 'Most banned against Cloud9 Kia' })
  const items = within(list).getAllByRole('listitem')
  expect(items).toHaveLength(8)
  expect(items[0]).toHaveTextContent('Banned 0')
  expect(items[0]).toHaveTextContent('50%')
})

test('changing league refetches with filter', async () => {
  const user = userEvent.setup()
  renderWithProviders(<ScoutView />)
  await screen.findByRole('heading', { name: 'Cloud9 Kia' })
  await user.click(screen.getByRole('button', { name: 'Filters' }))
  await user.click(screen.getByRole('checkbox', { name: 'LEC' }))
  await waitFor(() =>
    expect(client.getPool).toHaveBeenCalledWith('c9', expect.objectContaining({ leagues: ['LEC'] })),
  )
})

test('the Since field shows an Any date placeholder', async () => {
  const user = userEvent.setup()
  renderWithProviders(<ScoutView />)
  await screen.findByRole('heading', { name: 'Cloud9 Kia' })
  await user.click(screen.getByRole('button', { name: 'Filters' }))
  expect(screen.getByRole('button', { name: 'Since' })).toHaveTextContent('Any date')
})

test('api error renders hint', async () => {
  vi.spyOn(client, 'getPool').mockRejectedValue(new client.ApiError(503, 'database not found'))
  renderWithProviders(<ScoutView />)
  expect(await screen.findByText(/uv run planner setup/)).toBeInTheDocument()
})

test('role filter shows only the chosen role', async () => {
  const user = userEvent.setup()
  renderWithProviders(<ScoutView />)
  await screen.findByRole('region', { name: 'Cloud9 Kia top' })
  await user.click(screen.getByRole('radio', { name: 'Mid' }))
  expect(screen.queryByRole('region', { name: 'Cloud9 Kia top' })).not.toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Cloud9 Kia mid' })).toBeInTheDocument()
})

test('opponent picker excludes the live team while a replay is shown and keeps the recording', async () => {
  function Harness() {
    const { setOurs, setOpponent, record, loadReplay } = useSeries()
    useEffect(() => {
      setOurs('c9')
      setOpponent('t-a')
      record({ type: 'act', action: { action: 'ban', team_id: 'c9', champion_id: 'live-ban' } })
    }, [setOurs, setOpponent, record])
    return (
      <>
        <button onClick={() => loadReplay({ ours: 't-b', opponent: 't-a', bestOf: 3, asOf: '2026-01-01T00:00:00Z', games: [] })}>show replay</button>
        <ScoutView />
      </>
    )
  }
  const user = userEvent.setup()
  renderWithProviders(<Harness />)
  await waitFor(() => expect(localStorage.getItem('fsp.series') ?? '').toContain('live-ban'))
  const before = localStorage.getItem('fsp.series')
  await user.click(screen.getByRole('button', { name: 'show replay' }))
  await user.click(screen.getByRole('combobox', { name: 'Opponent' }))
  expect(screen.getByRole('option', { name: /Team Alpha/ })).toBeInTheDocument()
  expect(screen.queryByRole('option', { name: /Cloud9 Kia/ })).not.toBeInTheDocument()
  expect(localStorage.getItem('fsp.series')).toBe(before)
})

test('opponent picker shows the replay opponent even when it is the live team', async () => {
  function Harness() {
    const { setOurs, setOpponent, loadReplay } = useSeries()
    useEffect(() => {
      setOurs('t-a')
      setOpponent('t-b')
    }, [setOurs, setOpponent])
    return (
      <>
        <button onClick={() => loadReplay({ ours: 'c9', opponent: 't-a', bestOf: 3, asOf: '2026-01-01T00:00:00Z', games: [] })}>show replay</button>
        <ScoutView />
      </>
    )
  }
  const user = userEvent.setup()
  renderWithProviders(<Harness />)
  await screen.findByRole('heading', { name: 'Team Alpha' })
  await user.click(screen.getByRole('combobox', { name: 'Opponent' }))
  expect(screen.queryByRole('option', { name: /Team Alpha/ })).not.toBeInTheDocument()
  await user.keyboard('{Escape}')
  await user.click(screen.getByRole('button', { name: 'show replay' }))
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Opponent' })).toHaveValue('Team Alpha'))
})

test('scout offers the plan once both teams are chosen', async () => {
  const user = userEvent.setup()
  renderWithProviders(<ScoutView />)
  await screen.findByRole('heading', { name: 'Cloud9 Kia' })
  expect(screen.queryByRole('button', { name: 'Plan this series' })).not.toBeInTheDocument()
  const opponentInput = screen.getAllByLabelText('Opponent').find((el) => el.tagName === 'INPUT') as HTMLElement
  await user.click(opponentInput)
  await user.click(await screen.findByRole('option', { name: /Team Alpha/ }))
  await user.click(await screen.findByRole('button', { name: 'Plan this series' }))
  await waitFor(() => expect(window.location.hash).toBe('#/plan'))
})

test('the filters popover sets the date window and chips show and remove active filters', async () => {
  const user = userEvent.setup()
  renderWithProviders(<ScoutView />)
  await screen.findByRole('heading', { name: 'Cloud9 Kia' })
  await user.click(screen.getByRole('button', { name: 'Filters' }))
  await user.click(screen.getByRole('checkbox', { name: 'LEC' }))
  const patchInput = screen.getAllByLabelText('Patches').find((el) => el.tagName === 'INPUT' && el.getAttribute('type') !== 'hidden')
  await user.click(patchInput as HTMLElement)
  await user.click(await screen.findByRole('option', { name: '16.9' }))
  await user.click(await screen.findByRole('option', { name: '16.8' }))
  const group = screen.getByRole('group', { name: 'Active filters' })
  expect(within(group).getByText('LEC')).toBeInTheDocument()
  expect(within(group).getByText('Patch 16.9 +1')).toBeInTheDocument()
  await waitFor(() => expect(client.getPool).toHaveBeenCalledWith('c9', expect.objectContaining({ leagues: ['LEC'], patches: ['16.9', '16.8'] })))
  await user.click(within(group).getByRole('button', { name: 'Remove filter LEC' }))
  await waitFor(() => expect(client.getPool).toHaveBeenLastCalledWith('c9', expect.objectContaining({ leagues: [], patches: ['16.9', '16.8'] })))
  await user.click(screen.getByRole('button', { name: 'Reset filters' }))
  expect(screen.queryByRole('group', { name: 'Active filters' })).not.toBeInTheDocument()
})

test('the filters popover opens without an open list and Escape closes it', async () => {
  const user = userEvent.setup()
  renderWithProviders(<ScoutView />)
  await screen.findByRole('heading', { name: 'Cloud9 Kia' })
  await user.click(screen.getByRole('button', { name: 'Filters' }))
  expect(await screen.findByText('Data window')).toBeInTheDocument()
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Reset' })).not.toBeInTheDocument()
  const patchInput = screen.getByRole('combobox', { name: 'Patches' })
  await user.click(patchInput)
  expect(await screen.findByRole('listbox')).toBeInTheDocument()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  expect(screen.getByText('Data window')).toBeVisible()
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByText('Data window')).not.toBeInTheDocument())
})

test('the filters popover resets the data window from its header', async () => {
  const user = userEvent.setup()
  renderWithProviders(<ScoutView />)
  await screen.findByRole('heading', { name: 'Cloud9 Kia' })
  await user.click(screen.getByRole('button', { name: 'Filters' }))
  await user.click(screen.getByRole('checkbox', { name: 'LEC' }))
  await user.click(screen.getByRole('button', { name: 'Reset' }))
  expect(screen.getByRole('checkbox', { name: 'LEC' })).not.toBeChecked()
  expect(screen.queryByRole('group', { name: 'Active filters' })).not.toBeInTheDocument()
})
