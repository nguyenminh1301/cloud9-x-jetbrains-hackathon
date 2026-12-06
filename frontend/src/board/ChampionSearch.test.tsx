import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
