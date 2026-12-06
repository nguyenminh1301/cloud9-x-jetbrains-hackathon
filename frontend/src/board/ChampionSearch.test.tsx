import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode, useState } from 'react'
import type { ChampionOut } from '../api/types'
import * as ddragon from '../champions/ddragon'
import { resetLocalNamesCache } from '../champions/localNames'
import i18n from '../i18n'
import { renderWithProviders } from '../test/render'
import { ChampionSearch, type ChampionSearchProps } from './ChampionSearch'

const champions: ChampionOut[] = [
  { champion_id: 'c1', name: 'Taliyah' },
  { champion_id: 'c2', name: 'Talon' },
  { champion_id: 'c3', name: 'Tahm Kench' },
  { champion_id: 'c4', name: 'Zilean' },
  { champion_id: 'c5', name: 'Kai\'Sa' },
  { champion_id: 'c6', name: 'Sotand' },
]

function setup(overrides: Partial<ChampionSearchProps> = {}) {
  const props: ChampionSearchProps = {
    champions,
    legal: new Set(['c1', 'c2', 'c4', 'c5', 'c6']),
    reason: (id) => (id === 'c3' ? 'Banned' : null),
    pending: false,
    step: '1:0',
    disabled: false,
    label: 'Ban for Cloud9 Kia',
    onChoose: vi.fn(),
    onUndo: vi.fn(),
    ...overrides,
  }
  renderWithProviders(<ChampionSearch {...props} />)
  return { props, input: screen.getByRole('combobox', { name: 'Ban for Cloud9 Kia' }) }
}

const options = () => within(screen.getByRole('listbox', { name: 'Champion matches' })).getAllByRole('option')

beforeEach(() => {
  vi.spyOn(ddragon, 'loadChampionIndex').mockResolvedValue(new Map())
})

afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  resetLocalNamesCache()
  await act(async () => {
    await i18n.changeLanguage('en')
  })
})

test('lists prefix matches before partial matches with their notes', async () => {
  const user = userEvent.setup()
  const { input } = setup()
  await user.type(input, 'ta')
  const rows = options()
  // Prefix matches (Tahm Kench, Taliyah, Talon) precede "Sotand", which only contains "ta".
  expect(rows.map((row) => row.textContent)).toEqual([
    expect.stringContaining('Tahm Kench'),
    expect.stringContaining('Taliyah'),
    expect.stringContaining('Talon'),
    expect.stringContaining('Sotand'),
  ])
  expect(rows[0]).toHaveTextContent('Banned')
  expect(rows[0]).toHaveAttribute('aria-disabled', 'true')
  expect(rows[1]).toHaveTextContent('Available')
})

test('highlight skips an unavailable champion and Enter chooses it and clears the input', async () => {
  const user = userEvent.setup()
  const { input, props } = setup()
  await user.type(input, 'ta')
  const [banned, taliyah] = options()
  expect(banned).toHaveAttribute('aria-selected', 'false')
  expect(taliyah).toHaveAttribute('aria-selected', 'true')
  expect(input).toHaveAttribute('aria-activedescendant', taliyah.id)
  await user.keyboard('{Enter}')
  expect(props.onChoose).toHaveBeenCalledWith('c1')
  expect(input).toHaveValue('')
  expect(input).toHaveFocus()
})

test('ArrowDown moves to the next legal match and ArrowUp back', async () => {
  const user = userEvent.setup()
  const { input, props } = setup()
  await user.type(input, 'ta')
  await user.keyboard('{ArrowDown}')
  expect(options()[2]).toHaveAttribute('aria-selected', 'true')
  await user.keyboard('{ArrowUp}')
  expect(options()[1]).toHaveAttribute('aria-selected', 'true')
  await user.keyboard('{ArrowDown}{Enter}')
  expect(props.onChoose).toHaveBeenCalledWith('c2')
})

test('Backspace on an empty input undoes, but not while there is text', async () => {
  const user = userEvent.setup()
  const { input, props } = setup()
  await user.type(input, 'z')
  await user.keyboard('{Backspace}')
  expect(props.onUndo).not.toHaveBeenCalled()
  await user.keyboard('{Backspace}')
  expect(props.onUndo).toHaveBeenCalledTimes(1)
})

test('Enter does nothing while legality is still loading', async () => {
  const user = userEvent.setup()
  const { input, props } = setup({ legal: null })
  await user.type(input, 'zil')
  expect(options()[0]).toHaveTextContent('Unavailable')
  await user.keyboard('{Enter}')
  expect(props.onChoose).not.toHaveBeenCalled()
  expect(input).toHaveValue('zil')
})

test('matching ignores apostrophes and case', async () => {
  const user = userEvent.setup()
  const { input } = setup()
  await user.type(input, 'kais')
  expect(options()).toHaveLength(1)
  expect(options()[0]).toHaveTextContent('Kai\'Sa')
})

test('finds a champion by its localized name and by its English name', async () => {
  const CDN = 'https://ddragon.leagueoflegends.com'
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: RequestInfo | URL) => {
      const href = String(url)
      if (href.endsWith('/api/versions.json')) return new Response(JSON.stringify(['99.1.1']))
      if (href === `${CDN}/cdn/99.1.1/data/en_US/champion.json`) {
        return new Response(JSON.stringify({ data: { Kaisa: { id: 'Kaisa', name: "Kai'Sa", image: { full: 'Kaisa.png' } } } }))
      }
      if (href === `${CDN}/cdn/99.1.1/data/ko_KR/champion.json`) {
        return new Response(JSON.stringify({ data: { Kaisa: { id: 'Kaisa', name: '카이사', image: { full: 'Kaisa.png' } } } }))
      }
      return new Response('', { status: 404 })
    }),
  )
  const user = userEvent.setup()
  const { input } = setup()
  await act(async () => {
    await i18n.changeLanguage('ko')
  })
  await user.type(input, '카이')
  expect(await screen.findByRole('option', { name: /카이사/ })).toBeInTheDocument()
  await user.clear(input)
  await user.type(input, 'kais')
  expect(options()).toHaveLength(1)
  expect(options()[0]).toHaveTextContent('카이사')
})

type LoadingState = { legal: ReadonlySet<string> | null; pending: boolean; step: string }

/**
 * The search while the legal set of step A is pending, in StrictMode like the app. `arrive` delivers a legal set for
 * the current step, `fail` ends its request with an error, and `goTo` moves to a step whose set is pending.
 */
function setupLoading() {
  const onChoose = vi.fn()
  let update: (change: (state: LoadingState) => LoadingState) => void = () => {}
  function Loading() {
    const [state, setState] = useState<LoadingState>({ legal: null, pending: true, step: 'A' })
    update = setState
    return (
      <ChampionSearch
        champions={champions}
        legal={state.legal}
        pending={state.pending}
        reason={(id) => (id === 'c3' ? 'Banned' : null)}
        step={state.step}
        disabled={false}
        label="Pick for Cloud9 Kia"
        onChoose={onChoose}
        onUndo={vi.fn()}
      />
    )
  }
  renderWithProviders(
    <StrictMode>
      <Loading />
    </StrictMode>,
  )
  const act_ = (change: (state: LoadingState) => LoadingState) => act(() => update(change))
  return {
    onChoose,
    input: screen.getByRole('combobox', { name: 'Pick for Cloud9 Kia' }),
    arrive: (legal: string[]) => act_((state) => ({ ...state, legal: new Set(legal), pending: false })),
    fail: () => act_((state) => ({ ...state, legal: null, pending: false })),
    refetch: () => act_((state) => ({ ...state, legal: null, pending: true })),
    goTo: (step: string) => act_(() => ({ legal: null, pending: true, step })),
  }
}

test('Enter pressed while the step loads locks in the match once the legal set arrives', async () => {
  const user = userEvent.setup()
  const { input, onChoose, arrive } = setupLoading()
  await user.type(input, 'tali{Enter}')
  expect(onChoose).not.toHaveBeenCalled()
  expect(input).toHaveValue('tali')
  await arrive(['c1', 'c2'])
  expect(onChoose).toHaveBeenCalledTimes(1)
  expect(onChoose).toHaveBeenCalledWith('c1')
  expect(input).toHaveValue('')
  await arrive(['c1', 'c2'])
  expect(onChoose).toHaveBeenCalledTimes(1)
})

test('a step records at most one champion, however the Enters arrive', async () => {
  const user = userEvent.setup()
  const { input, onChoose, arrive } = setupLoading()
  await user.type(input, 'tali{Enter}')
  await arrive(['c1', 'c2'])
  // The board has not moved to the next step yet: a second Enter on the same step records nothing.
  await user.type(input, 'talon{Enter}')
  expect(onChoose.mock.calls).toEqual([['c1']])
})

test('Enter pressed while the step loads does not lock in a champion that turns out illegal', async () => {
  const user = userEvent.setup()
  const { input, onChoose, arrive } = setupLoading()
  await user.type(input, 'tahm{Enter}')
  await arrive(['c1', 'c2'])
  expect(onChoose).not.toHaveBeenCalled()
  expect(input).toHaveValue('tahm')
  const [tahm] = options()
  expect(tahm).toHaveTextContent('Banned')
  expect(tahm).toHaveAttribute('aria-disabled', 'true')
})

test('typing after an Enter pressed while the step loads cancels that Enter', async () => {
  const user = userEvent.setup()
  const { input, onChoose, arrive } = setupLoading()
  await user.type(input, 'tal{Enter}i')
  await arrive(['c1', 'c2'])
  expect(onChoose).not.toHaveBeenCalled()
  expect(input).toHaveValue('tali')
  expect(options()[0]).toHaveAttribute('aria-selected', 'true')
})

test('leaving the step cancels its waiting Enter, even when the step comes back', async () => {
  const user = userEvent.setup()
  const { input, onChoose, arrive, goTo } = setupLoading()
  await user.type(input, 'tali{Enter}')
  await goTo('B')
  await goTo('A')
  await arrive(['c1', 'c2'])
  expect(onChoose).not.toHaveBeenCalled()
  expect(input).toHaveValue('tali')
})

test('a failed request drops the waiting Enter and keeps the text; a refetch records nothing by itself', async () => {
  const user = userEvent.setup()
  const { input, onChoose, arrive, fail, refetch } = setupLoading()
  await user.type(input, 'tali{Enter}')
  await fail()
  expect(input).toHaveValue('tali')
  // An Enter after the failure is not kept either: nothing is loading.
  await user.keyboard('{Enter}')
  await refetch()
  await arrive(['c1', 'c2'])
  expect(onChoose).not.toHaveBeenCalled()
  expect(input).toHaveValue('tali')
  await user.keyboard('{Enter}')
  expect(onChoose.mock.calls).toEqual([['c1']])
})
