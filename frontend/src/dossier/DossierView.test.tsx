/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, onlineManager } from '@tanstack/react-query'
import { useEffect, type ReactNode } from 'react'
import App from '../App'
import * as client from '../api/client'
import type {
  BanTendencyOut,
  BriefOut,
  ChampionComfortOut,
  PlanOut,
  Role,
  TeamEarlyGameOut,
  TeamMacroOut,
  TeamOut,
  TeamPoolOut,
  TeamTendenciesOut,
} from '../api/types'
import { ROLES } from '../api/types'
import * as ddragon from '../champions/ddragon'
import { formatDate } from '../i18n/format'
import { writePersistedSeries } from '../prefs/persistedSeries'
import { setRole } from '../prefs/role'
import { PlanView } from '../plan/PlanView'
import { ScoutView } from '../scout/ScoutView'
import { useScoutFilters } from '../scout/ScoutFiltersContext'
import { useSeries } from '../series/SeriesContext'
import { addTestCatalogue } from '../test/i18n'
import { renderShell, renderWithProviders } from '../test/render'
import { makeQueryClient } from '../providers'
import { DossierView } from './DossierView'

// The test runner does not process CSS, so the stylesheet is read as text; tests run from the frontend directory.
// Comments are dropped so that prose in them is not mistaken for a rule.
const printCss = readFileSync(resolve(process.cwd(), 'src/dossier/dossier.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

const team = (team_id: string, name: string): TeamOut => ({ team_id, name, league: 'LCS', games: 20, last_played: '2026-05-01T00:00:00Z' })

const champ = (name: string, games: number, winRate: number, comfort: number): ChampionComfortOut => ({
  champion_id: `id-${name}`,
  champion_name: name,
  games,
  wins: Math.round(games * winRate),
  n_eff: games,
  win_rate_smoothed: winRate,
  comfort,
  last_played: '2026-04-20T00:00:00Z',
})

const emptyRoles = (): Record<Role, ChampionComfortOut[]> => ({ top: [], jungle: [], mid: [], bot: [], support: [] })

const topChampions = [champ('Gnar', 12, 0.58, 0.9), champ('Jax', 8, 0.5, 0.7), champ('Ornn', 5, 0.4, 0.5), champ('Fiora', 2, 0.5, 0.2)]
// The substitute's Sylas is the most comfortable champion of the whole mid role, yet the starter never played it.
const substituteMid = [champ('Sylas', 2, 1, 0.95)]
const starterMid = [champ('Azir', 9, 0.61, 0.8)]

const pool: TeamPoolOut = {
  team_id: 'opp',
  as_of: '2026-05-01T00:00:00Z',
  roles: {
    ...emptyRoles(),
    top: topChampions,
    mid: [...substituteMid, ...starterMid],
    bot: [champ('Zeri', 6, 0.55, 0.6)],
  },
  players: {
    top: [{ player_id: 'p1', name: 'Topper', games: 20, champions: topChampions }],
    jungle: [],
    mid: [
      { player_id: 'p3', name: 'Middy', games: 20, champions: starterMid },
      { player_id: 'p9', name: 'Substitute', games: 2, champions: substituteMid },
    ],
    bot: [{ player_id: 'p4', name: 'Botter', games: 20, champions: [champ('Zeri', 6, 0.55, 0.6)] }],
    support: [],
  },
}

/** The substitute played the role more than the starter inside the chosen window. */
const substituteLeads: TeamPoolOut = {
  ...pool,
  players: {
    ...pool.players,
    mid: [
      { player_id: 'p9', name: 'Substitute', games: 7, champions: [champ('Sylas', 7, 0.7, 0.85), champ('Ahri', 3, 0.6, 0.5)] },
      { player_id: 'p3', name: 'Middy', games: 3, champions: starterMid },
    ],
  },
}

const bans: BanTendencyOut[] = [
  ...Array.from({ length: 7 }, (_, i) => ({
    champion_id: `x${i}`,
    champion_name: `Banned ${String.fromCharCode(65 + i)}`,
    ban_rate_by_team: 0,
    ban_rate_against_team: (10 - i) / 20,
    phase1_share_by_team: 0,
  })),
  { champion_id: 'never', champion_name: 'Never banned', ban_rate_by_team: 0.3, ban_rate_against_team: 0, phase1_share_by_team: 0 },
]

const rate = { taken: 3, games: 6, rate: 0.5 }
const macro: TeamMacroOut = {
  team_id: 'opp',
  games: 20,
  first_grubs: rate,
  first_drake: rate,
  first_herald: rate,
  first_tower: rate,
  first_tower_time_s: 700,
  first_drake_time_s: 300,
  blue: { games: 10, wins: 5, win_rate: 0.5 },
  red: { games: 10, wins: 5, win_rate: 0.5 },
  champions: [],
}

const tendencies: TeamTendenciesOut = {
  team_id: 'opp',
  games: 20,
  first_picks_drafting_first: [{ champion_id: 'id-Azir', champion_name: 'Azir', games: 4, of: 9 }],
  first_picks_drafting_second: [],
  last_picks: [],
  flex_picks: [],
  pocket_picks: [],
}

const earlyGame: TeamEarlyGameOut = {
  team_id: 'opp',
  games: 20,
  points: [
    { u: 0.2, v: 0.1, kind: 'kill', game_time_s: 300, region: 'mid' },
    { u: 0.7, v: 0.9, kind: 'death', game_time_s: 400, region: 'top' },
  ],
  points_total: 2,
  first_blood: { taken: 9, games: 20, rate: 0.45 },
  first_blood_time_s: 245,
  first_gank: [
    { region: 'top', count: 2 },
    { region: 'mid', count: 1 },
    { region: 'bot', count: 3 },
    { region: 'jungle', count: 0 },
    { region: 'base', count: 0 },
  ],
  first_gank_games: 6,
  no_early_gank: 14,
  first_gank_time_s: 330,
  kill_regions: [
    { region: 'top', count: 1 },
    { region: 'mid', count: 1 },
    { region: 'bot', count: 0 },
    { region: 'jungle', count: 0 },
    { region: 'base', count: 0 },
  ],
}

const plan: PlanOut = {
  games: [{ game_number: 2, p_played: 1, rows: ROLES.flatMap((role) => (['us', 'them'] as const).map((side) => ({ side, role, avail: 0.6 }))) }],
  recommendations: [
    {
      kind: 'ban',
      champion_id: 'c1',
      name: 'Taliyah',
      from_game: null,
      gain: 0.0381,
      reasons: ['Their mid comfort in game 2: −38%'],
      reason_items: [{ kind: 'comfort', side: 'them', role: 'mid', game: 2, change: -0.38 }],
    },
  ],
  playouts: 96,
  seconds: 1.1,
}

interface Arrangement {
  /** Open a replay cut off at this moment instead of a live series. */
  replayAsOf?: string
  leagues?: string[]
  patches?: string[]
  since?: string
  asOf?: string
  ours?: string | null
  opponent?: string | null
}

function WithTeams({ children, replayAsOf, leagues, patches, since, asOf, ours = 'c9', opponent = 'opp' }: Arrangement & { children: ReactNode }) {
  const { setOurs, setOpponent, loadReplay } = useSeries()
  const filters = useScoutFilters()
  useEffect(() => {
    if (replayAsOf) loadReplay({ ours: 'c9', opponent: 'opp', bestOf: 3, asOf: replayAsOf, games: [] })
    else {
      setOurs(ours)
      setOpponent(opponent)
    }
    if (leagues) filters.setLeagues(leagues)
    if (patches) filters.setPatches(patches)
    if (since) filters.setSince(since)
    if (asOf) filters.setAsOf(asOf)
    // Arranged once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return <>{children}</>
}

/** A promise the test settles by hand, to hold a request open. */
function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  let reject: (reason: unknown) => void = () => {}
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  vi.spyOn(ddragon, 'loadChampionIndex').mockResolvedValue(new Map())
  vi.spyOn(client, 'getHealth').mockResolvedValue({ status: 'ok', database: true, brief: false })
  vi.spyOn(client, 'getTeams').mockResolvedValue([team('c9', 'Cloud9 Kia'), team('opp', 'Opponent')])
  vi.spyOn(client, 'getMeta').mockResolvedValue({ leagues: ['LCS', 'LEC'], patches: ['16.9'], first_game: null, last_game: null })
  vi.spyOn(client, 'getPool').mockResolvedValue(pool)
  vi.spyOn(client, 'getBans').mockResolvedValue(bans)
  vi.spyOn(client, 'getMacro').mockResolvedValue(macro)
  vi.spyOn(client, 'getTendencies').mockResolvedValue(tendencies)
  vi.spyOn(client, 'getEarlyGame').mockResolvedValue(earlyGame)
  vi.spyOn(client, 'getPlan').mockResolvedValue(plan)
  vi.spyOn(window, 'print').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  onlineManager.setOnline(true)
})

const renderDossier = (arrangement: Arrangement = {}, queryClient?: QueryClient) =>
  renderWithProviders(
    <WithTeams {...arrangement}>
      <DossierView />
    </WithTeams>,
    queryClient,
  )

const printButton = () => screen.findByRole('button', { name: 'Print or save as PDF' })
const printWithoutButton = () => screen.findByRole('button', { name: 'Print without it' })

const regionNames = () => screen.getAllByRole('region').map((region) => region.getAttribute('aria-label'))

describe('DossierView', () => {
  test('shows the sections in order', async () => {
    renderDossier()
    await screen.findByRole('region', { name: 'Series plan' })
    await screen.findByRole('region', { name: 'Opponent early game' })
    expect(regionNames()).toEqual([
      'Their players',
      'Banned against them',
      'Opponent draft tendencies',
      'Opponent map tempo',
      'Opponent early game',
      'Series plan',
    ])
  })

  test('the header names the opponent, our team, the format, the rules, the data window and the date', async () => {
    renderDossier()
    expect(await screen.findByRole('heading', { level: 1, name: 'Opponent dossier · Opponent' })).toBeInTheDocument()
    expect(screen.getByText('vs Cloud9 Kia')).toBeInTheDocument()
    const details = screen.getByTestId('dossier-details')
    expect(details).toHaveTextContent('Best of 5')
    expect(details).toHaveTextContent('Hard Fearless')
    expect(details).toHaveTextContent(/Games before/)
    expect(details).toHaveTextContent('Leagues: All leagues')
    expect(details).toHaveTextContent('Patches: All patches')
    expect(details).toHaveTextContent(`Generated ${formatDate(new Date().toISOString())}`)
  })

  test('the header says which window the plan used: the cutoff the plan was asked for', async () => {
    renderDossier()
    await screen.findByRole('region', { name: 'Series plan' })
    const asOf = vi.mocked(client.getPlan).mock.calls[0][0].as_of
    expect(asOf).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(screen.getByTestId('dossier-details')).toHaveTextContent(`Plan: games before ${formatDate(asOf as string)}, all leagues and patches`)
  })

  describe('the live data cutoff', () => {
    function Controls() {
      const { setBestOf } = useSeries()
      const { setLeagues } = useScoutFilters()
      return (
        <>
          <button onClick={() => setBestOf(3)}>shorter series</button>
          <button onClick={() => setLeagues(['LEC'])}>other league</button>
        </>
      )
    }

    test('is resolved once when the series is set up and is not guessed again while the clock moves on', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-05-01T23:50:00Z'))
      const user = userEvent.setup()
      renderWithProviders(
        <WithTeams>
          <Controls />
          <DossierView />
        </WithTeams>,
      )
      await screen.findByRole('region', { name: 'Series plan' })
      expect(client.getPlan).toHaveBeenCalledTimes(1)
      expect(client.getPlan).toHaveBeenLastCalledWith(expect.objectContaining({ as_of: '2026-05-01T23:50:00.000Z' }))
      vi.setSystemTime(new Date('2026-05-02T00:30:00Z'))
      await user.click(screen.getByRole('button', { name: 'other league' }))
      await waitFor(() => expect(client.getPool).toHaveBeenLastCalledWith('opp', expect.objectContaining({ leagues: ['LEC'] })))
      expect(client.getPlan).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('dossier-details')).toHaveTextContent(`Plan: games before ${formatDate('2026-05-01')}`)
      await user.click(screen.getByRole('button', { name: 'shorter series' }))
      await waitFor(() => expect(client.getPlan).toHaveBeenLastCalledWith(expect.objectContaining({ best_of: 3, as_of: '2026-05-02T00:30:00.000Z' })))
      await waitFor(() => expect(screen.getByTestId('dossier-details')).toHaveTextContent(`Plan: games before ${formatDate('2026-05-02')}`))
    })
  })

  test('scouting follows the leagues, patches and dates chosen in Scout, and the header lists them', async () => {
    renderDossier({ leagues: ['LCS'], patches: ['16.9'], asOf: '2026-04-01' })
    await screen.findByRole('region', { name: 'Opponent map tempo' })
    const expected = expect.objectContaining({ asOf: '2026-04-01', leagues: ['LCS'], patches: ['16.9'] })
    expect(client.getPool).toHaveBeenLastCalledWith('opp', expected)
    expect(client.getBans).toHaveBeenLastCalledWith('opp', expected)
    expect(client.getMacro).toHaveBeenLastCalledWith('opp', expected)
    expect(client.getTendencies).toHaveBeenLastCalledWith('opp', expected)
    const details = screen.getByTestId('dossier-details')
    expect(details).toHaveTextContent(`Games before ${formatDate('2026-04-01')}`)
    expect(details).toHaveTextContent('Leagues: LCS')
    expect(details).toHaveTextContent('Patches: 16.9')
  })

  test('in a replay no scouting section reaches past the replay cutoff, and the plan uses the same cutoff', async () => {
    const cutoff = '2020-03-01T12:00:00Z'
    renderDossier({ replayAsOf: cutoff })
    await screen.findByRole('region', { name: 'Series plan' })
    const expected = expect.objectContaining({ asOf: cutoff })
    expect(client.getPool).toHaveBeenLastCalledWith('opp', expected)
    expect(client.getBans).toHaveBeenLastCalledWith('opp', expected)
    expect(client.getMacro).toHaveBeenLastCalledWith('opp', expected)
    expect(client.getTendencies).toHaveBeenLastCalledWith('opp', expected)
    expect(client.getPlan).toHaveBeenLastCalledWith(expect.objectContaining({ as_of: cutoff }))
    const details = screen.getByTestId('dossier-details')
    expect(details).toHaveTextContent(`Games before ${formatDate(cutoff)}`)
    expect(details).toHaveTextContent(`Plan: games before ${formatDate(cutoff)}`)
  })

  test('an earlier date chosen in Scout still wins over a later replay cutoff', async () => {
    renderDossier({ replayAsOf: '2020-03-01T12:00:00Z', asOf: '2019-01-01' })
    await screen.findByRole('region', { name: 'Series plan' })
    expect(client.getPool).toHaveBeenLastCalledWith('opp', expect.objectContaining({ asOf: '2019-01-01' }))
  })

  test('the players table header carries the legend of the compact figures, for the printed page', async () => {
    renderDossier()
    const section = await screen.findByRole('region', { name: 'Their players' })
    const header = within(section).getByRole('columnheader', { name: /Top comfort champions/ })
    expect(header).toHaveTextContent('games · win rate · comfort')
    expect(header.querySelector('.player-champions-legend')).not.toBeNull()
  })

  test('their players: one row per role with the player and the top three champions', async () => {
    renderDossier()
    const section = await screen.findByRole('region', { name: 'Their players' })
    const table = within(section).getByRole('table')
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(5)
    const [top, jungle, mid] = rows
    expect(top).toHaveTextContent('Top')
    expect(top).toHaveTextContent('Topper')
    const champions = within(top).getAllByRole('listitem')
    expect(champions).toHaveLength(3)
    expect(champions[0]).toHaveTextContent('Gnar')
    expect(champions[0]).toHaveTextContent('Games: 12 · win rate 58% · comfort 90%')
    // the compact figures of the printed page, with the order and separator of the catalogue
    expect(champions[0]).toHaveTextContent('12 · 58% · 90%')
    expect(champions[2]).toHaveTextContent('Ornn')
    expect(within(top).queryByText('Fiora')).not.toBeInTheDocument()
    expect(jungle).toHaveTextContent(/Jungle\s*–/)
    expect(mid).toHaveTextContent('Middy')
    expect(mid).not.toHaveTextContent('Substitute')
  })

  test('a champion only the substitute played is never printed under the starter', async () => {
    renderDossier()
    const section = await screen.findByRole('region', { name: 'Their players' })
    const mid = within(section).getAllByRole('row')[3]
    expect(within(mid).getAllByRole('listitem')).toHaveLength(1)
    expect(mid).toHaveTextContent('Azir')
    expect(mid).not.toHaveTextContent('Sylas')
  })

  test('when a substitute played the role most, the row shows that player with their own top three', async () => {
    vi.spyOn(client, 'getPool').mockResolvedValue(substituteLeads)
    renderDossier()
    const section = await screen.findByRole('region', { name: 'Their players' })
    const mid = within(section).getAllByRole('row')[3]
    expect(mid).toHaveTextContent('Substitute')
    expect(mid).not.toHaveTextContent('Middy')
    const champions = within(mid).getAllByRole('listitem')
    expect(champions.map((item) => item.textContent)).toEqual([
      expect.stringContaining('Sylas'),
      expect.stringContaining('Ahri'),
    ])
    expect(mid).not.toHaveTextContent('Azir')
  })

  test('a single game is not worded as a plural', async () => {
    const single = { ...pool, players: { ...pool.players, bot: [{ player_id: 'p4', name: 'Botter', games: 1, champions: [champ('Zeri', 1, 0.5, 0.3)] }] } }
    vi.spyOn(client, 'getPool').mockResolvedValue(single)
    renderDossier()
    const section = await screen.findByRole('region', { name: 'Their players' })
    const bot = within(section).getAllByRole('row')[4]
    expect(bot).toHaveTextContent('Games: 1 · win rate 50% · comfort 30%')
    expect(bot).not.toHaveTextContent('1 games')
  })

  test('the column is labelled by comfort, not by games played', async () => {
    renderDossier()
    const section = await screen.findByRole('region', { name: 'Their players' })
    expect(within(section).getByRole('columnheader', { name: 'Top comfort champions' })).toBeInTheDocument()
  })

  test('lists the top five champions banned against them', async () => {
    renderDossier()
    const section = await screen.findByRole('region', { name: 'Banned against them' })
    const items = await within(section).findAllByRole('listitem')
    expect(items).toHaveLength(5)
    expect(items[0]).toHaveTextContent('Banned A')
    expect(items[0]).toHaveTextContent('50%')
    expect(within(section).queryByText('Never banned')).not.toBeInTheDocument()
    expect(client.getBans).toHaveBeenCalledWith('opp', expect.objectContaining({ leagues: [], patches: [] }))
  })

  test('shows the recommendations for the next game with their reasons', async () => {
    renderDossier()
    const section = await screen.findByRole('region', { name: 'Series plan' })
    expect(within(section).getByText('Recommended for game 2')).toBeInTheDocument()
    expect(within(section).getByText('Taliyah')).toBeInTheDocument()
    expect(within(section).getByText('Their mid comfort in game 2: −38%')).toBeInTheDocument()
  })

  test('leaves out the plan and the brief when the plan cannot be computed, and shows no error', async () => {
    vi.spyOn(client, 'getPlan').mockRejectedValue(new client.ApiError(500, 'boom'))
    renderDossier()
    await screen.findByRole('region', { name: 'Opponent early game' })
    await waitFor(() => expect(client.getPlan).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(regionNames()).toEqual(['Their players', 'Banned against them', 'Opponent draft tendencies', 'Opponent map tempo', 'Opponent early game'])
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Prep brief' })).not.toBeInTheDocument()
  })

  test('leaves the plan out when a refresh of an earlier plan fails, instead of printing the stale one', async () => {
    const queryClient = makeQueryClient()
    renderDossier({}, queryClient)
    await screen.findByRole('region', { name: 'Series plan' })
    vi.spyOn(client, 'getPlan').mockRejectedValue(new client.ApiError(500, 'boom'))
    await act(() => queryClient.invalidateQueries({ queryKey: ['plan'] }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Series plan' })).not.toBeInTheDocument())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(await printButton()).toBeEnabled()
  })

  test('prints with the browser dialog', async () => {
    const user = userEvent.setup()
    renderDossier()
    const button = await printButton()
    await waitFor(() => expect(button).toBeEnabled())
    await user.click(button)
    expect(window.print).toHaveBeenCalledTimes(1)
  })

  test('print waits for every section and says which ones are still loading', async () => {
    const slowPool = deferred<TeamPoolOut>()
    const slowPlan = deferred<PlanOut>()
    vi.spyOn(client, 'getPool').mockReturnValue(slowPool.promise)
    vi.spyOn(client, 'getPlan').mockReturnValue(slowPlan.promise)
    renderDossier()
    const button = await printButton()
    expect(button).toBeDisabled()
    const status = await screen.findByRole('status')
    await waitFor(() => expect(status).toHaveTextContent('Waiting for: Their players, Series plan'))
    await act(async () => slowPool.resolve(pool))
    await waitFor(() => expect(status).toHaveTextContent('Waiting for: Series plan'))
    expect(button).toBeDisabled()
    await act(async () => slowPlan.resolve(plan))
    await waitFor(() => expect(button).toBeEnabled())
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  test('a pending plan can be left out on purpose once the five core sections are ready', async () => {
    const slowPlan = deferred<PlanOut>()
    vi.spyOn(client, 'getPlan').mockReturnValue(slowPlan.promise)
    const user = userEvent.setup()
    renderDossier()
    const full = await printButton()
    const without = await printWithoutButton()
    expect(full).toBeDisabled()
    expect(without).toBeEnabled()
    expect(screen.getByRole('status')).toHaveTextContent('Waiting for: Series plan')
    await user.click(without)
    expect(window.print).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('region', { name: 'Series plan' })).not.toBeInTheDocument()
    expect(screen.getByTestId('dossier-omitted')).toHaveTextContent('Left out of this printout: Series plan')
    await act(async () => slowPlan.resolve(plan))
    expect(await screen.findByRole('region', { name: 'Series plan' })).toBeInTheDocument()
    await waitFor(() => expect(full).toBeEnabled())
    expect(screen.queryByRole('button', { name: 'Print without it' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('dossier-omitted')).not.toBeInTheDocument()
  })

  test('there is nothing to print without while a core section is still loading', async () => {
    const slowPool = deferred<TeamPoolOut>()
    const slowPlan = deferred<PlanOut>()
    vi.spyOn(client, 'getPool').mockReturnValue(slowPool.promise)
    vi.spyOn(client, 'getPlan').mockReturnValue(slowPlan.promise)
    renderDossier()
    expect(await printButton()).toBeDisabled()
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Waiting for: Their players, Series plan'))
    expect(screen.queryByRole('button', { name: 'Print without it' })).not.toBeInTheDocument()
  })

  test('a plan that is only paused is neither dropped silently nor waited for forever', async () => {
    const queryClient = makeQueryClient()
    vi.spyOn(client, 'getPlan').mockRejectedValue(new client.ApiError(500, 'boom'))
    const first = renderDossier({}, queryClient)
    await waitFor(async () => expect(await printButton()).toBeEnabled())
    first.unmount()
    // The network is gone: the plan is asked for again, but its request is paused and the query has no data yet.
    onlineManager.setOnline(false)
    vi.spyOn(client, 'getPlan').mockResolvedValue(plan)
    renderDossier({}, queryClient)
    const without = await printWithoutButton()
    expect(await printButton()).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('Waiting for: Series plan')
    expect(screen.queryByRole('region', { name: 'Series plan' })).not.toBeInTheDocument()
    expect(without).toBeEnabled()
    act(() => onlineManager.setOnline(true))
    expect(await screen.findByRole('region', { name: 'Series plan' })).toBeInTheDocument()
    await waitFor(async () => expect(await printButton()).toBeEnabled())
  })

  test('print waits for the scouting sections as well', async () => {
    const slowMacro = deferred<TeamMacroOut>()
    vi.spyOn(client, 'getMacro').mockReturnValue(slowMacro.promise)
    renderDossier()
    const button = await printButton()
    await screen.findByRole('region', { name: 'Series plan' })
    expect(button).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('Opponent map tempo')
    await act(async () => slowMacro.resolve(macro))
    await waitFor(() => expect(button).toBeEnabled())
  })

  test('a failed early game request is shown under its own title', async () => {
    vi.spyOn(client, 'getEarlyGame').mockRejectedValue(new client.ApiError(503, 'old database'))
    renderDossier()
    const alert = await screen.findByRole('alert')
    const box = alert.closest('.dossier-section') as HTMLElement
    expect(within(box).getByText('Early game')).toBeInTheDocument()
  })

  test('print waits for the early game section too, which is shown in compact form', async () => {
    const slowEarlyGame = deferred<TeamEarlyGameOut>()
    vi.spyOn(client, 'getEarlyGame').mockReturnValue(slowEarlyGame.promise)
    renderDossier()
    const button = await printButton()
    await screen.findByRole('region', { name: 'Series plan' })
    expect(button).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('Opponent early game')
    await act(async () => slowEarlyGame.resolve(earlyGame))
    await waitFor(() => expect(button).toBeEnabled())
    const section = screen.getByRole('region', { name: 'Opponent early game' })
    expect(section).toHaveAttribute('data-compact', 'true')
    expect(within(section).getByText('First blood: 9 of 20 games · median 4:05')).toBeInTheDocument()
  })

  test('requests the early game with the scouting filters', async () => {
    renderDossier({ leagues: ['LEC'] })
    await screen.findByRole('region', { name: 'Opponent early game' })
    expect(client.getEarlyGame).toHaveBeenLastCalledWith('opp', expect.objectContaining({ leagues: ['LEC'] }))
  })

  test('a section that failed is a settled omission, so print is allowed', async () => {
    vi.spyOn(client, 'getBans').mockRejectedValue(new client.ApiError(500, 'boom'))
    vi.spyOn(client, 'getPlan').mockRejectedValue(new client.ApiError(500, 'boom'))
    renderDossier()
    await waitFor(async () => expect(await printButton()).toBeEnabled())
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  test('the page has a root class that scopes the print layout', async () => {
    const { container } = renderDossier()
    await screen.findByRole('region', { name: 'Their players' })
    expect(container.querySelector('.dossier-page')).not.toBeNull()
  })

  test('without both teams it shows the empty state and requests nothing', async () => {
    renderWithProviders(<DossierView />)
    expect(await screen.findByText('Choose both teams first')).toBeInTheDocument()
    expect(client.getPool).not.toHaveBeenCalled()
    expect(client.getPlan).not.toHaveBeenCalled()
  })

  test.each([
    ['only the opponent', { ours: null, opponent: 'opp' }],
    ['only our team', { ours: 'c9', opponent: null }],
  ])('with %s chosen it fetches no profile and no plan', async (_name, teams) => {
    renderDossier(teams)
    expect(await screen.findByText('Choose both teams first')).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(client.getPool).not.toHaveBeenCalled()
    expect(client.getBans).not.toHaveBeenCalled()
    expect(client.getMacro).not.toHaveBeenCalled()
    expect(client.getTendencies).not.toHaveBeenCalled()
    expect(client.getEarlyGame).not.toHaveBeenCalled()
    expect(client.getPlan).not.toHaveBeenCalled()
  })

  test('the page margin exists only while the dossier is open', async () => {
    const rules = () => [...document.head.querySelectorAll('style')].map((style) => style.textContent).join('\n')
    const { unmount } = renderDossier()
    await screen.findByRole('region', { name: 'Their players' })
    expect(rules()).toContain('@page { margin: 12mm }')
    unmount()
    expect(rules()).not.toContain('@page')
  })

  test('follows the interface language', async () => {
    renderDossier()
    await screen.findByRole('region', { name: 'Their players' })
    addTestCatalogue('vi', { dossier: { title: 'Hồ sơ đối thủ · {{opponent}}', print: 'In hoặc lưu PDF' } })
    const { setLocale } = await import('../i18n')
    act(() => setLocale('vi'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Hồ sơ đối thủ · Opponent' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'In hoặc lưu PDF' })).toBeInTheDocument()
  })
})

describe('the printed layout', () => {
  const printBlock = printCss.slice(printCss.indexOf('@media print'))

  test('hides the sidebar, the banner and the buttons, and keeps sections whole', () => {
    expect(printBlock).toMatch(/aside/)
    expect(printBlock).toMatch(/\.narrow-banner/)
    expect(printBlock).toMatch(/button/)
    expect(printBlock).toMatch(/display:\s*none/)
    expect(printBlock).toMatch(/break-inside:\s*avoid/)
    expect(printBlock).toMatch(/background:\s*#fff/)
    expect(printBlock).toMatch(/color:\s*#000/)
  })

  test('the stylesheet sets no page rule of its own, because that would apply to every page that is printed', () => {
    expect(printCss).not.toMatch(/@page/)
  })

  const rule = (selector: RegExp) => printBlock.match(new RegExp(`${selector.source}\\s*\\{([^}]*)\\}`))?.[1] ?? ''

  test('prints each player\'s three champions as chips on one line', () => {
    const list = rule(/\.player-champions/)
    expect(list, 'the print block styles .player-champions').not.toBe('')
    expect(list).toMatch(/flex-direction:\s*row\s*(!important)?\s*;/)
    expect(list).toMatch(/flex-wrap:\s*nowrap\s*(!important)?\s*;/)
    expect(rule(/\.player-champion/)).toMatch(/white-space:\s*nowrap/)
  })

  test('prints the tendencies box and the tempo box in one column, not in two narrow ones', () => {
    const columns = rule(/\.dossier-columns/)
    expect(columns, 'the print block styles .dossier-columns').not.toBe('')
    expect(columns).toMatch(/grid-template-columns:\s*1fr\s*(!important)?\s*;/)
  })

  test('shows the legend of the compact figures on paper only', () => {
    expect(printCss).toMatch(/\.player-champions-legend\s*\{\s*display:\s*none/)
    expect(rule(/\.player-champions-legend/)).toMatch(/display:\s*inline/)
  })

  test('prints the early-game map beside its lines', () => {
    expect(rule(/\.early-game-body/)).toMatch(/flex-wrap:\s*nowrap/)
  })

  test('prints the early-game map at 140 px with its lines in two columns', () => {
    expect(rule(/\.early-game-map svg/)).toMatch(/width:\s*140px\s*!important/)
    expect(rule(/\.early-game-map svg/)).toMatch(/height:\s*140px\s*!important/)
    expect(rule(/\.early-game-lines/)).toMatch(/column-count:\s*2/)
  })

  test('lays the draft tendencies out as three columns, with the pocket picks spanning two', () => {
    expect(rule(/\.tendency-lists/)).toMatch(/display:\s*grid/)
    expect(rule(/\.tendency-lists/)).toMatch(/grid-template-columns:\s*repeat\(3,/)
    expect(rule(/\.tendency-lists > :last-child/)).toMatch(/grid-column:\s*span 2/)
  })

  test('lays the map tempo rows out as two columns and keeps five champions in the by-champion table', () => {
    expect(rule(/\.tempo-rows tbody/)).toMatch(/grid-template-columns:\s*repeat\(2,/)
    expect(rule(/\.tempo-champions tbody tr:nth-child\(n \+ 6\)/)).toMatch(/display:\s*none/)
  })

  test('tightens the paper typography and row padding', () => {
    expect(printBlock).toMatch(/font-size:\s*10pt/)
    expect(rule(/\.dossier-box-title/)).toMatch(/font-size:\s*11pt/)
    expect(printBlock).toMatch(/--table-vertical-spacing:\s*2px/)
  })

  test('lets a section grow to its content on paper instead of clipping it', () => {
    expect(printBlock).toMatch(/overflow:\s*visible\s*!important/)
  })

  test('every print rule is scoped to the dossier page', () => {
    const selectors = [...printBlock.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((s) => !s.startsWith('@media'))
    expect(selectors.length).toBeGreaterThan(3)
    for (const list of selectors) {
      for (const selector of list.split(',')) expect(selector, selector).toContain('.dossier-page')
    }
  })
})

describe('opening the dossier', () => {
  beforeEach(() => {
    window.location.hash = ''
  })

  test('opens from Scout once both teams are chosen', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <WithTeams>
        <ScoutView />
      </WithTeams>,
    )
    const button = await screen.findByRole('button', { name: 'Opponent dossier' })
    await waitFor(() => expect(button).toBeEnabled())
    await user.click(button)
    await waitFor(() => expect(window.location.hash).toBe('#/dossier'))
  })

  test('opens from Plan once both teams are chosen', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <WithTeams>
        <PlanView />
      </WithTeams>,
    )
    const button = await screen.findByRole('button', { name: 'Opponent dossier' })
    await waitFor(() => expect(button).toBeEnabled())
    await user.click(button)
    await waitFor(() => expect(window.location.hash).toBe('#/dossier'))
  })

  test('is disabled on Scout and Plan until both teams are chosen', async () => {
    const { unmount } = renderWithProviders(<ScoutView />)
    expect(await screen.findByRole('button', { name: 'Opponent dossier' })).toBeDisabled()
    unmount()
    renderWithProviders(<PlanView />)
    expect(await screen.findByRole('button', { name: 'Opponent dossier' })).toBeDisabled()
  })
})

describe('the dossier in the app', () => {
  const teamIds = { ours: 'c9', opponent: 'opp' }

  beforeEach(() => {
    setRole('coach')
    writePersistedSeries({ ...teamIds, bestOf: 5, preset: 'hard', games: [] })
    vi.spyOn(client, 'getHealth').mockResolvedValue({ status: 'ok', database: true, brief: true })
  })

  test('is not in the navigation', async () => {
    window.location.hash = '#/dossier'
    renderShell(<App />)
    await screen.findByRole('heading', { level: 1, name: 'Opponent dossier · Opponent' })
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).queryByRole('button', { name: /dossier/i })).not.toBeInTheDocument()
  })

  test('includes the brief written on the plan page, without asking for it again', async () => {
    const getBrief = vi.spyOn(client, 'getBrief').mockResolvedValue({ text: 'Ban Taliyah first.', model: 'writer', seconds: 2 })
    const user = userEvent.setup()
    window.location.hash = '#/plan'
    renderShell(<App />)
    await user.click(await screen.findByRole('button', { name: 'Write prep brief' }))
    await screen.findByText('Ban Taliyah first.')
    await user.click(screen.getByRole('button', { name: 'Opponent dossier' }))
    const section = await screen.findByRole('region', { name: 'Prep brief' })
    expect(within(section).getByText('Ban Taliyah first.')).toBeInTheDocument()
    expect(getBrief).toHaveBeenCalledTimes(1)
  })

  test('sends the plan and the brief one explicit cutoff, and the brief the Scout dates, leagues and patches', async () => {
    const getBrief = vi.spyOn(client, 'getBrief').mockResolvedValue({ text: 'Ban Taliyah first.', model: 'writer', seconds: 2 })
    const user = userEvent.setup()
    renderWithProviders(
      <WithTeams leagues={['LCS']} patches={['16.9']} since="2026-01-01">
        <PlanView />
      </WithTeams>,
    )
    await user.click(await screen.findByRole('button', { name: 'Write prep brief' }))
    await screen.findByText('Ban Taliyah first.')
    const planBody = vi.mocked(client.getPlan).mock.calls.at(-1)?.[0]
    const briefBody = getBrief.mock.calls[0][0]
    expect(briefBody.as_of).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(briefBody).toEqual(expect.objectContaining({ since: '2026-01-01', leagues: ['LCS'], patches: ['16.9'] }))
    expect(planBody?.as_of).toBe(briefBody.as_of)
    expect(planBody).not.toHaveProperty('leagues')
  })

  test('prints the window the brief used, even when the dossier is opened after midnight', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-05-01T23:55:00Z'))
    vi.spyOn(client, 'getBrief').mockResolvedValue({ text: 'Ban Taliyah first.', model: 'writer', seconds: 2 })
    const user = userEvent.setup()
    window.location.hash = '#/plan'
    renderShell(<App />)
    await user.click(await screen.findByRole('button', { name: 'Write prep brief' }))
    await screen.findByText('Ban Taliyah first.')
    vi.setSystemTime(new Date('2026-05-02T00:30:00Z'))
    await user.click(screen.getByRole('button', { name: 'Opponent dossier' }))
    const section = await screen.findByRole('region', { name: 'Prep brief' })
    expect(within(section).getByText('Ban Taliyah first.')).toBeInTheDocument()
    expect(within(section).getByTestId('dossier-brief-window')).toHaveTextContent(
      `Games before ${formatDate('2026-05-01')} · Leagues: All leagues · Patches: All patches`,
    )
    expect(section).not.toHaveTextContent(formatDate('2026-05-02'))
  })

  test('a brief that is still being written can be left out on purpose', async () => {
    const slow = deferred<BriefOut>()
    vi.spyOn(client, 'getBrief').mockReturnValue(slow.promise)
    const user = userEvent.setup()
    window.location.hash = '#/plan'
    renderShell(<App />)
    await user.click(await screen.findByRole('button', { name: 'Write prep brief' }))
    await user.click(screen.getByRole('button', { name: 'Opponent dossier' }))
    await screen.findByRole('region', { name: 'Series plan' })
    const full = await printButton()
    const without = await printWithoutButton()
    expect(full).toBeDisabled()
    await user.click(without)
    expect(window.print).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('dossier-omitted')).toHaveTextContent('Left out of this printout: Prep brief')
    expect(screen.getByRole('region', { name: 'Series plan' })).toBeInTheDocument()
    await act(async () => slow.resolve({ text: 'Ban Taliyah first.', model: 'writer', seconds: 2 }))
    expect(await screen.findByRole('region', { name: 'Prep brief' })).toBeInTheDocument()
    await waitFor(() => expect(full).toBeEnabled())
  })

  test('leaves the brief out when none was written in this session', async () => {
    const getBrief = vi.spyOn(client, 'getBrief')
    window.location.hash = '#/dossier'
    renderShell(<App />)
    await screen.findByRole('region', { name: 'Series plan' })
    expect(screen.queryByRole('region', { name: 'Prep brief' })).not.toBeInTheDocument()
    expect(getBrief).not.toHaveBeenCalled()
  })

  test('shows the brief again when the plan page is reopened', async () => {
    vi.spyOn(client, 'getBrief').mockResolvedValue({ text: 'Ban Taliyah first.', model: 'writer', seconds: 2 })
    const user = userEvent.setup()
    window.location.hash = '#/plan'
    renderShell(<App />)
    await user.click(await screen.findByRole('button', { name: 'Write prep brief' }))
    await screen.findByText('Ban Taliyah first.')
    await user.click(screen.getByRole('button', { name: 'Scout' }))
    await user.click(await screen.findByRole('button', { name: 'Plan' }))
    expect(await screen.findByText('Ban Taliyah first.')).toBeInTheDocument()
  })

  test('keeps a brief that finishes after the plan page was left', async () => {
    const slow = deferred<BriefOut>()
    const getBrief = vi.spyOn(client, 'getBrief').mockReturnValue(slow.promise)
    const user = userEvent.setup()
    window.location.hash = '#/plan'
    renderShell(<App />)
    await user.click(await screen.findByRole('button', { name: 'Write prep brief' }))
    await user.click(screen.getByRole('button', { name: 'Opponent dossier' }))
    await screen.findByRole('heading', { level: 1, name: 'Opponent dossier · Opponent' })
    expect(screen.queryByRole('region', { name: 'Prep brief' })).not.toBeInTheDocument()
    await act(async () => slow.resolve({ text: 'Ban Taliyah first.', model: 'writer', seconds: 2 }))
    const section = await screen.findByRole('region', { name: 'Prep brief' })
    expect(within(section).getByText('Ban Taliyah first.')).toBeInTheDocument()
    expect(getBrief).toHaveBeenCalledTimes(1)
  })

  test('waits for a brief that is still being written before print is allowed', async () => {
    const slow = deferred<BriefOut>()
    vi.spyOn(client, 'getBrief').mockReturnValue(slow.promise)
    const user = userEvent.setup()
    window.location.hash = '#/plan'
    renderShell(<App />)
    await user.click(await screen.findByRole('button', { name: 'Write prep brief' }))
    await user.click(screen.getByRole('button', { name: 'Opponent dossier' }))
    await screen.findByRole('region', { name: 'Series plan' })
    const button = await printButton()
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Waiting for: Prep brief'))
    expect(button).toBeDisabled()
    await act(async () => slow.resolve({ text: 'Ban Taliyah first.', model: 'writer', seconds: 2 }))
    await waitFor(() => expect(button).toBeEnabled())
  })

  test('keeps the earlier brief while a rewrite is still running', async () => {
    const getBrief = vi.spyOn(client, 'getBrief').mockResolvedValueOnce({ text: 'First version.', model: 'writer', seconds: 2 })
    const user = userEvent.setup()
    window.location.hash = '#/plan'
    renderShell(<App />)
    await user.click(await screen.findByRole('button', { name: 'Write prep brief' }))
    await screen.findByText('First version.')
    const second = deferred<BriefOut>()
    getBrief.mockReturnValueOnce(second.promise)
    await user.click(screen.getByRole('button', { name: 'Write again' }))
    await user.click(screen.getByRole('button', { name: 'Opponent dossier' }))
    const section = await screen.findByRole('region', { name: 'Prep brief' })
    expect(within(section).getByText('First version.')).toBeInTheDocument()
    await act(async () => second.resolve({ text: 'Second version.', model: 'writer', seconds: 3 }))
    expect(await within(section).findByText('Second version.')).toBeInTheDocument()
  })

  test.each([
    ['Scout', '#/scout'],
    ['Plan', '#/plan'],
  ])('opening the dossier from %s with the keyboard puts focus on its heading, then Tab reaches Print', async (_page, hash) => {
    const user = userEvent.setup()
    window.location.hash = hash
    renderShell(<App />)
    const entry = await screen.findByRole('button', { name: 'Opponent dossier' })
    await waitFor(() => expect(entry).toBeEnabled())
    entry.focus()
    await user.keyboard('{Enter}')
    const heading = await screen.findByRole('heading', { level: 1, name: 'Opponent dossier · Opponent' })
    await waitFor(() => expect(heading).toHaveFocus())
    const print = await printButton()
    await waitFor(() => expect(print).toBeEnabled())
    await user.tab()
    expect(print).toHaveFocus()
  })
})
