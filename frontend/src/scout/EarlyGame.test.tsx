import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'
import * as client from '../api/client'
import type { KillPointOut, TeamEarlyGameOut, TeamOut, TeamPoolOut } from '../api/types'
import * as ddragon from '../champions/ddragon'
import { setLocale } from '../i18n'
import { useSeries } from '../series/SeriesContext'
import { addTestCatalogue } from '../test/i18n'
import { renderWithProviders } from '../test/render'
import { tokens } from '../theme'
import { EarlyGame } from './EarlyGame'
import { ScoutView } from './ScoutView'

const point = (u: number, v: number, kind: 'kill' | 'death', game_time_s = 300, region = 'mid'): KillPointOut => ({
  u, v, kind, game_time_s, region,
})

const earlyGame = (overrides: Partial<TeamEarlyGameOut> = {}): TeamEarlyGameOut => ({
  team_id: 'c9',
  games: 21,
  points: [point(0.2, 0.1, 'kill'), point(0.7, 0.9, 'death'), point(0.5, 0.5, 'kill')],
  points_total: 3,
  first_blood: { taken: 12, games: 21, rate: 12 / 21 },
  first_blood_time_s: 245,
  first_gank: [
    { region: 'top', count: 3 },
    { region: 'mid', count: 2 },
    { region: 'bot', count: 4 },
    { region: 'jungle', count: 1 },
    { region: 'base', count: 0 },
  ],
  first_gank_games: 10,
  no_early_gank: 11,
  first_gank_time_s: 330,
  kill_regions: [
    { region: 'top', count: 1 },
    { region: 'mid', count: 0 },
    { region: 'bot', count: 0 },
    { region: 'jungle', count: 1 },
    { region: 'base', count: 0 },
  ],
  ...overrides,
})

const empty = earlyGame({
  games: 0,
  points: [],
  points_total: 0,
  first_blood: { taken: 0, games: 0, rate: null },
  first_blood_time_s: null,
  first_gank: ['top', 'mid', 'bot', 'jungle', 'base'].map((region) => ({ region, count: 0 })),
  first_gank_games: 0,
  no_early_gank: 0,
  first_gank_time_s: null,
  kill_regions: ['top', 'mid', 'bot', 'jungle', 'base'].map((region) => ({ region, count: 0 })),
})

function renderBox(data: TeamEarlyGameOut, compact?: boolean) {
  renderWithProviders(<EarlyGame teamName="Cloud9 Kia" earlyGame={data} compact={compact} />)
  return screen.getByRole('region', { name: 'Cloud9 Kia early game' })
}

const dots = (box: HTMLElement) => [...box.querySelectorAll('circle[data-kind]')]

beforeEach(() => {
  vi.spyOn(ddragon, 'loadChampionIndex').mockResolvedValue(new Map())
})

afterEach(() => vi.restoreAllMocks())

describe('EarlyGame', () => {
  test('draws one dot per point, blue for a kill and orange for a death, at 55% opacity', () => {
    const box = renderBox(earlyGame())
    const circles = dots(box)
    expect(circles.map((c) => c.getAttribute('data-kind'))).toEqual(['kill', 'death', 'kill'])
    expect(circles.map((c) => c.getAttribute('fill'))).toEqual([tokens.ours, tokens.theirs, tokens.ours])
    for (const circle of circles) {
      expect(circle).toHaveAttribute('fill-opacity', '0.55')
      expect(circle).toHaveAttribute('r', '1.2')
    }
  })

  test('puts the team in the bottom-left corner: the y axis is flipped and nothing is mirrored again', () => {
    const [first, second] = dots(renderBox(earlyGame()))
    expect(Number(first.getAttribute('cx'))).toBeCloseTo(20)
    expect(Number(first.getAttribute('cy'))).toBeCloseTo(90)
    expect(Number(second.getAttribute('cx'))).toBeCloseTo(70)
    expect(Number(second.getAttribute('cy'))).toBeCloseTo(10)
  })

  test('the map is an image whose label summarises the kills and deaths, and the dots are not focusable', () => {
    const box = renderBox(earlyGame())
    const map = within(box).getByRole('img', { name: '2 kills and 1 death in the first 15 minutes' })
    expect(map).toHaveAttribute('viewBox', '0 0 100 100')
    expect(map).toHaveAttribute('width', '240')
    expect(map).toHaveAttribute('height', '240')
    expect(map.querySelectorAll('[tabindex]')).toHaveLength(0)
  })

  test('says how many fights are drawn when the points were sampled, and counts the totals', () => {
    const box = renderBox(
      earlyGame({
        points_total: 12,
        kill_regions: [
          { region: 'top', count: 1 },
          { region: 'mid', count: 3 },
          { region: 'bot', count: 0 },
          { region: 'jungle', count: 0 },
          { region: 'base', count: 0 },
        ],
      }),
    )
    // 4 kills and 12 - 4 = 8 deaths in the whole window, though only 3 dots are drawn
    expect(within(box).getByRole('img', { name: '4 kills and 8 deaths in the first 15 minutes, showing 3 of 12' })).toBeInTheDocument()
    expect(within(box).getByText('Showing 3 of 12 fights')).toBeInTheDocument()
    expect(dots(box)).toHaveLength(3)
  })

  test('says nothing about sampling when every point is drawn', () => {
    const box = renderBox(earlyGame())
    expect(within(box).queryByText(/Showing/)).not.toBeInTheDocument()
    expect(within(box).getByRole('img', { name: '2 kills and 1 death in the first 15 minutes' })).toBeInTheDocument()
  })

  test('draws the outline, the three lanes, the river and both bases', () => {
    const box = renderBox(earlyGame())
    for (const part of ['outline', 'lane-top', 'lane-mid', 'lane-bot', 'river', 'base-ours', 'base-theirs']) {
      expect(box.querySelector(`[data-part="${part}"]`), part).not.toBeNull()
    }
  })

  test('compact mode draws the map at 180 px and is marked for the dossier', () => {
    const box = renderBox(earlyGame(), true)
    expect(box).toHaveAttribute('data-compact', 'true')
    expect(within(box).getByRole('img')).toHaveAttribute('width', '180')
  })

  test('is not marked compact by default', () => {
    expect(renderBox(earlyGame())).not.toHaveAttribute('data-compact')
  })

  test('has a legend for kills and deaths', () => {
    const box = renderBox(earlyGame())
    expect(within(box).getByText('Kills')).toBeInTheDocument()
    expect(within(box).getByText('Deaths')).toBeInTheDocument()
  })

  test('shows first blood as k of n games with the median time as m:ss', () => {
    const box = renderBox(earlyGame())
    expect(within(box).getByText('First blood: 12 of 21 games · median 4:05')).toBeInTheDocument()
  })

  test('lists the jungler first gank by region with its median time, leaving out an empty base', () => {
    const box = renderBox(earlyGame())
    const list = within(box).getByRole('list', { name: 'Jungler\'s first gank (by 8:00)' })
    const items = within(list).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      'Top lane3 of 10',
      'Mid lane2 of 10',
      'Bot lane4 of 10',
      'Jungle and river1 of 10',
    ])
    expect(within(box).getByText('Median 5:30')).toBeInTheDocument()
  })

  test('lists the base among the first-gank regions when it is not zero', () => {
    const box = renderBox(earlyGame({ first_gank: earlyGame().first_gank.map((g) => (g.region === 'base' ? { ...g, count: 1 } : g)) }))
    const list = within(box).getByRole('list', { name: 'Jungler\'s first gank (by 8:00)' })
    expect(within(list).getAllByRole('listitem').at(-1)).toHaveTextContent('Base1 of 10')
  })

  test('counts the games with no jungler kill by 8:00', () => {
    const box = renderBox(earlyGame())
    expect(within(box).getByText('No kill involving the jungler by 8:00: 11 games')).toBeInTheDocument()
  })

  test('shows where the team gets kills as shares of its kills', () => {
    const box = renderBox(earlyGame())
    const list = within(box).getByRole('list', { name: 'Where they get kills (first 15 minutes)' })
    const items = within(list).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      'Top lane50%1 of 2',
      'Mid lane0%0 of 2',
      'Bot lane0%0 of 2',
      'Jungle and river50%1 of 2',
    ])
  })

  test('an empty window still shows every label, with a dash for each figure', () => {
    const box = renderBox(empty)
    expect(within(box).getByText('No games in this window')).toBeInTheDocument()
    expect(within(box).getByRole('img', { name: '0 kills and 0 deaths in the first 15 minutes' })).toBeInTheDocument()
    expect(dots(box)).toHaveLength(0)
    expect(within(box).getByText('First blood: –')).toBeInTheDocument()
    expect(within(box).getByText('Median –')).toBeInTheDocument()
    expect(within(box).getByText('No kill involving the jungler by 8:00: –')).toBeInTheDocument()
    for (const name of ['Jungler\'s first gank (by 8:00)', 'Where they get kills (first 15 minutes)']) {
      const group = within(box).getByRole('group', { name })
      expect(group).toHaveTextContent(/–$/)
      expect(within(group).queryByRole('list')).not.toBeInTheDocument()
    }
  })

  test('says "1 kill" and "1 death", and "1 game", in the singular', () => {
    const box = renderBox(
      earlyGame({
        points: [point(0.2, 0.1, 'kill'), point(0.7, 0.9, 'death')],
        points_total: 2,
        kill_regions: [{ region: 'top', count: 1 }],
        first_blood: { taken: 1, games: 1, rate: 1 },
        no_early_gank: 1,
      }),
    )
    expect(within(box).getByRole('img', { name: '1 kill and 1 death in the first 15 minutes' })).toBeInTheDocument()
    expect(within(box).getByText('First blood: 1 of 1 game · median 4:05')).toBeInTheDocument()
    expect(within(box).getByText('No kill involving the jungler by 8:00: 1 game')).toBeInTheDocument()
  })

  test('uses the interface language, independent of the other tests', async () => {
    renderWithProviders(<EarlyGame teamName="Cloud9 Kia" earlyGame={earlyGame()} />)
    addTestCatalogue('vi', {
      common: { rateOf: '{{taken}} trên {{games}}' },
      scout: {
        earlyGame: {
          title: 'Giai đoạn đầu',
          section: 'Giai đoạn đầu của {{team}}',
          map: '{{kills}} và {{deaths}} trong {{minutes}} phút đầu',
          killCount_other: '{{count}} hạ gục',
          deathCount_other: '{{count}} tử vong',
          kills: 'Hạ gục',
          deaths: 'Tử vong',
          firstBlood_other: 'Máu đầu: {{taken}} trên {{count}} ván · trung vị {{time}}',
          firstGank: 'Lần gank đầu của jungler (trước {{time}})',
          median: 'Trung vị {{time}}',
          noGank_other: 'Không có pha hạ gục nào của jungler trước {{time}}: {{count}} ván',
          killRegions: 'Nơi họ có hạ gục ({{minutes}} phút đầu)',
          region: { top: 'Top', mid: 'Mid', bot: 'Bot', jungle: 'Jungle và sông', base: 'Căn cứ' },
        },
      },
    })
    act(() => setLocale('vi'))
    const box = await screen.findByRole('region', { name: 'Giai đoạn đầu của Cloud9 Kia' })
    expect(within(box).getByText('Giai đoạn đầu')).toBeInTheDocument()
    expect(within(box).getByRole('img', { name: '2 hạ gục và 1 tử vong trong 15 phút đầu' })).toBeInTheDocument()
    expect(within(box).getByText('Hạ gục')).toBeInTheDocument()
    expect(within(box).getByText('Máu đầu: 12 trên 21 ván · trung vị 4:05')).toBeInTheDocument()
    expect(within(box).getByText('Không có pha hạ gục nào của jungler trước 8:00: 11 ván')).toBeInTheDocument()
    const gank = within(box).getByRole('list', { name: 'Lần gank đầu của jungler (trước 8:00)' })
    expect(within(gank).getAllByRole('listitem')[0]).toHaveTextContent('Top3 trên 10')
    expect(within(box).getByRole('list', { name: 'Nơi họ có hạ gục (15 phút đầu)' })).toBeInTheDocument()
  })
})

function BothTeams() {
  const { setOurs, setOpponent } = useSeries()
  useEffect(() => {
    setOurs('c9')
    setOpponent('t-b')
    // Arranged once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

describe('EarlyGame in the scout view', () => {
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
    vi.spyOn(client, 'getMacro').mockRejectedValue(new client.ApiError(503, 'offline'))
    vi.spyOn(client, 'getTendencies').mockRejectedValue(new client.ApiError(503, 'offline'))
    vi.spyOn(client, 'getEarlyGame').mockImplementation(async (teamId) => earlyGame({ team_id: teamId }))
  })

  test('shows the box for both teams', async () => {
    renderWithProviders(
      <>
        <BothTeams />
        <ScoutView />
      </>,
    )
    // The teams are chosen right after the first render, so the columns are rebuilt once.
    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'Cloud9 Kia early game' })).toBeInTheDocument()
      expect(screen.getByRole('region', { name: 'Team Bravo early game' })).toBeInTheDocument()
    })
  })

  test('requests the early game with the same filters as the pool', async () => {
    renderWithProviders(<ScoutView />)
    await screen.findByRole('region', { name: 'Cloud9 Kia early game' })
    await waitFor(() => expect(client.getEarlyGame).toHaveBeenCalledWith('c9', expect.objectContaining({ leagues: [] })))
    const [, earlyFilters] = vi.mocked(client.getEarlyGame).mock.calls[0]
    const [, poolFilters] = vi.mocked(client.getPool).mock.calls[0]
    expect(earlyFilters).toEqual(poolFilters)
  })

  test('requests it again with the new filters when a league is chosen', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ScoutView />)
    await screen.findByRole('region', { name: 'Cloud9 Kia early game' })
    await user.click(screen.getByRole('button', { name: 'Filters' }))
    const leagueInput = screen
      .getAllByLabelText('Leagues')
      .find((element) => element.tagName === 'INPUT' && element.getAttribute('type') !== 'hidden')
    await user.click(leagueInput as HTMLElement)
    await user.click(await screen.findByRole('option', { name: 'LEC' }))
    await waitFor(() => expect(client.getEarlyGame).toHaveBeenCalledWith('c9', expect.objectContaining({ leagues: ['LEC'] })))
  })

  test('keeps a named region marked busy while the early game loads, then fills it', async () => {
    const releases: Array<() => void> = []
    vi.spyOn(client, 'getEarlyGame').mockImplementation(
      (teamId) => new Promise<TeamEarlyGameOut>((resolve) => releases.push(() => resolve(earlyGame({ team_id: teamId })))),
    )
    renderWithProviders(<ScoutView />)
    const loading = await screen.findByRole('region', { name: 'Cloud9 Kia early game' })
    expect(loading).toHaveAttribute('aria-busy', 'true')
    expect(within(loading).queryByRole('img')).not.toBeInTheDocument()
    await waitFor(() => expect(releases.length).toBeGreaterThan(0))
    act(() => releases.forEach((release) => release()))
    await waitFor(() => expect(screen.getByRole('region', { name: 'Cloud9 Kia early game' })).not.toHaveAttribute('aria-busy'))
    expect(within(screen.getByRole('region', { name: 'Cloud9 Kia early game' })).getByRole('img')).toBeInTheDocument()
  })

  test('asks for a new setup when the database has no kills table yet (503)', async () => {
    vi.spyOn(client, 'getEarlyGame').mockRejectedValue(new client.ApiError(503, 'database is out of date'))
    renderWithProviders(<ScoutView />)
    expect(await screen.findAllByText('The database is missing. Run `uv run planner setup` in backend/.')).not.toHaveLength(0)
  })

  test('shows an error hint when the early game cannot be loaded', async () => {
    vi.spyOn(client, 'getEarlyGame').mockRejectedValue(new client.ApiError(500, 'boom'))
    renderWithProviders(<ScoutView />)
    expect(await screen.findAllByText('The API answered 500: boom')).not.toHaveLength(0)
  })
})
