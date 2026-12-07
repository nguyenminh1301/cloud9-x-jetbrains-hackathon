import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as client from '../api/client'
import type { PickCountOut, TeamOut, TeamPoolOut, TeamTendenciesOut } from '../api/types'
import * as ddragon from '../champions/ddragon'
import { normaliseName } from '../champions/ddragon'
import { setLocale } from '../i18n'
import { makeQueryClient } from '../providers'
import { addTestCatalogue } from '../test/i18n'
import { renderWithProviders } from '../test/render'
import { DraftTendencies } from './DraftTendencies'
import { ScoutView } from './ScoutView'

const pick = (champion_name: string, games: number, of: number): PickCountOut => ({
  champion_id: `id-${champion_name}`, champion_name, games, of,
})

const tendencies = (overrides: Partial<TeamTendenciesOut> = {}): TeamTendenciesOut => ({
  team_id: 'c9',
  games: 21,
  first_picks_drafting_first: [pick('Azir', 4, 9), pick('Nautilus', 2, 9)],
  first_picks_drafting_second: [pick('Rumble', 3, 12)],
  last_picks: [pick('Ashe', 5, 21)],
  flex_picks: [
    {
      champion_id: 'id-Sylas',
      champion_name: 'Sylas',
      roles: [{ role: 'top', games: 3 }, { role: 'mid', games: 2 }],
    },
  ],
  pocket_picks: [
    {
      player_id: 'p1', player_name: 'Berserker', role: 'bot', champion_id: 'id-Zeri', champion_name: 'Zeri', games: 3, wins: 3,
    },
  ],
  ...overrides,
})

const empty = tendencies({
  games: 0,
  first_picks_drafting_first: [],
  first_picks_drafting_second: [],
  last_picks: [],
  flex_picks: [],
  pocket_picks: [],
})

const GROUPS = ['First pick (drafting first)', 'First pick (drafting second)', 'Last pick', 'Flex picks', 'Pocket picks']

/** What a screen reader would read: the text without anything hidden from assistive technology. */
function spokenText(element: HTMLElement): string {
  const copy = element.cloneNode(true) as HTMLElement
  copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove())
  return copy.textContent ?? ''
}

function renderBox(data: TeamTendenciesOut, compact?: boolean) {
  renderWithProviders(<DraftTendencies teamName="Cloud9 Kia" tendencies={data} compact={compact} />)
  return screen.getByRole('region', { name: 'Cloud9 Kia draft tendencies' })
}

const listOf = (box: HTMLElement, name: string) => within(box).getByRole('list', { name })

beforeEach(() => {
  vi.spyOn(ddragon, 'loadChampionIndex').mockResolvedValue(new Map())
})

afterEach(() => vi.restoreAllMocks())

describe('DraftTendencies', () => {
  test('lists first picks for both draft positions with how often they were taken', () => {
    const box = renderBox(tendencies())
    const first = within(listOf(box, 'First pick (drafting first)')).getAllByRole('listitem')
    expect(first).toHaveLength(2)
    expect(first[0]).toHaveTextContent('Azir')
    expect(first[0]).toHaveTextContent('4 of 9')
    expect(first[1]).toHaveTextContent('Nautilus')
    expect(first[1]).toHaveTextContent('2 of 9')
    const second = within(listOf(box, 'First pick (drafting second)')).getAllByRole('listitem')
    expect(second).toHaveLength(1)
    expect(second[0]).toHaveTextContent('Rumble')
    expect(second[0]).toHaveTextContent('3 of 12')
  })

  test('lists last picks', () => {
    const box = renderBox(tendencies())
    const [item] = within(listOf(box, 'Last pick')).getAllByRole('listitem')
    expect(item).toHaveTextContent('Ashe')
    expect(item).toHaveTextContent('5 of 21')
  })

  test('shows a flex champion once with the games in each of its roles', () => {
    const box = renderBox(tendencies())
    const items = within(listOf(box, 'Flex picks')).getAllByRole('listitem')
    expect(items).toHaveLength(1)
    expect(items[0]).toHaveTextContent('Sylas')
    expect(items[0]).toHaveTextContent('Top 3 · Mid 2')
  })

  test('shows a pocket pick as player, champion and the wins out of the games', () => {
    const box = renderBox(tendencies())
    const [item] = within(listOf(box, 'Pocket picks')).getAllByRole('listitem')
    expect(spokenText(item)).toBe('Berserker·Zeri·3 of 3 won')
  })

  test('hides the decorative champion icon so the name is announced once', () => {
    const box = renderBox(tendencies())
    const [item] = within(listOf(box, 'Last pick')).getAllByRole('listitem')
    expect(within(item).getByText('Ashe')).toBeVisible()
    expect(item.querySelector('[aria-hidden="true"] [title="Ashe"]')).not.toBeNull()
    expect(spokenText(item)).toBe('Ashe5 of 21')
  })

  test('shows a dash for each empty list', () => {
    const box = renderBox(tendencies({ flex_picks: [], pocket_picks: [], last_picks: [] }))
    for (const name of ['Last pick', 'Flex picks', 'Pocket picks']) {
      const section = within(box).getByRole('group', { name })
      expect(section).toHaveTextContent(/–$/)
      expect(within(section).queryByRole('list')).not.toBeInTheDocument()
    }
  })

  test('says so when the window has no games and still shows every list with a dash', () => {
    const box = renderBox(empty)
    expect(within(box).getByText('No games in this window')).toBeInTheDocument()
    for (const name of GROUPS) {
      const group = within(box).getByRole('group', { name })
      expect(group).toHaveTextContent(`${name}–`)
      expect(within(group).queryByRole('list')).not.toBeInTheDocument()
    }
  })

  test('compact mode keeps every list and is marked for the dossier', () => {
    const box = renderBox(tendencies(), true)
    expect(box).toHaveAttribute('data-compact', 'true')
    expect(within(box).getAllByRole('list')).toHaveLength(5)
  })

  test('is not marked compact by default', () => {
    const box = renderBox(tendencies())
    expect(box).not.toHaveAttribute('data-compact')
  })

  test('uses the interface language for its labels, role names, counts and champion names', async () => {
    // Hand-written localized names, so no Data Dragon request is made.
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const client = makeQueryClient()
    client.setQueryData(['ddragon-local-names', 'vi'], new Map([[normaliseName('Azir'), 'Azir (vi)']]))
    renderWithProviders(<DraftTendencies teamName="Cloud9 Kia" tendencies={tendencies()} />, client)
    // renderWithProviders starts i18next in English; only then can a stub catalogue be registered.
    addTestCatalogue('vi', {
      common: { rateOf: '{{taken}} trên {{games}}', role: { top: 'Top', mid: 'Mid' } },
      scout: {
        tendencies: {
          title: 'Xu hướng cấm chọn',
          section: 'Xu hướng cấm chọn của {{team}}',
          firstPickFirst: 'Lượt chọn đầu (khi chọn trước)',
          flexPicks: 'Tướng đa vị trí',
          roleGames: '{{role}} {{games}}',
          pocketPicks: 'Bài tẩy',
          pocketRecord: 'thắng {{wins}} trên {{games}} ván',
        },
      },
    })
    act(() => setLocale('vi'))
    const box = await screen.findByRole('region', { name: 'Xu hướng cấm chọn của Cloud9 Kia' })
    expect(within(box).getByText('Xu hướng cấm chọn')).toBeInTheDocument()
    const first = within(box).getByRole('group', { name: 'Lượt chọn đầu (khi chọn trước)' })
    expect(await within(first).findByText('Azir (vi)')).toBeInTheDocument()
    expect(spokenText(within(first).getAllByRole('listitem')[0])).toBe('Azir (vi)4 trên 9')
    expect(within(box).getByText('Tướng đa vị trí')).toBeInTheDocument()
    expect(within(box).getByText('Top 3 · Mid 2')).toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(spokenText(within(listOf(box, 'Bài tẩy')).getAllByRole('listitem')[0])).toBe('Berserker·Zeri·thắng 3 trên 3 ván')
  })
})

describe('DraftTendencies in the scout view', () => {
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
    vi.spyOn(client, 'getTendencies').mockImplementation(async (teamId) => tendencies({ team_id: teamId }))
    vi.spyOn(client, 'getEarlyGame').mockRejectedValue(new client.ApiError(503, 'offline'))
  })

  test('requests the tendencies with the same filters as the pool', async () => {
    renderWithProviders(<ScoutView />)
    expect(await screen.findByRole('region', { name: 'Cloud9 Kia draft tendencies' })).toBeInTheDocument()
    await waitFor(() => expect(client.getTendencies).toHaveBeenCalledWith('c9', expect.objectContaining({ leagues: [] })))
    const [, tendencyFilters] = vi.mocked(client.getTendencies).mock.calls[0]
    const [, poolFilters] = vi.mocked(client.getPool).mock.calls[0]
    expect(tendencyFilters).toEqual(poolFilters)
  })

  test('requests them again with the new filters when a league is chosen', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ScoutView />)
    await screen.findByRole('region', { name: 'Cloud9 Kia draft tendencies' })
    await user.click(screen.getByRole('button', { name: 'Filters' }))
    const leagueInput = screen
      .getAllByLabelText('Leagues')
      .find((element) => element.tagName === 'INPUT' && element.getAttribute('type') !== 'hidden')
    await user.click(leagueInput as HTMLElement)
    await user.click(await screen.findByRole('option', { name: 'LEC' }))
    await waitFor(() =>
      expect(client.getTendencies).toHaveBeenCalledWith('c9', expect.objectContaining({ leagues: ['LEC'] })),
    )
  })

  test('keeps a named region marked busy while the tendencies load, then fills it', async () => {
    const releases: Array<() => void> = []
    vi.spyOn(client, 'getTendencies').mockImplementation(
      (teamId) => new Promise<TeamTendenciesOut>((resolve) => releases.push(() => resolve(tendencies({ team_id: teamId })))),
    )
    renderWithProviders(<ScoutView />)
    const loading = await screen.findByRole('region', { name: 'Cloud9 Kia draft tendencies' })
    expect(loading).toHaveAttribute('aria-busy', 'true')
    expect(within(loading).queryAllByRole('list')).toHaveLength(0)
    await waitFor(() => expect(releases.length).toBeGreaterThan(0))
    act(() => releases.forEach((release) => release()))
    await waitFor(() => expect(screen.getByRole('region', { name: 'Cloud9 Kia draft tendencies' })).not.toHaveAttribute('aria-busy'))
    expect(within(screen.getByRole('region', { name: 'Cloud9 Kia draft tendencies' })).getAllByRole('list')).toHaveLength(5)
  })

  test('shows an error hint when the tendencies cannot be loaded', async () => {
    vi.spyOn(client, 'getTendencies').mockRejectedValue(new client.ApiError(500, 'boom'))
    renderWithProviders(<ScoutView />)
    expect(await screen.findAllByText('The API answered 500: boom')).not.toHaveLength(0)
  })
})
