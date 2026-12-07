import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { RecommendationOut } from '../api/types'
import { renderWithProviders } from '../test/render'
import { Recommendations } from './Recommendations'

const item = (overrides: Partial<RecommendationOut>): RecommendationOut => ({
  kind: 'ban',
  champion_id: 'c1',
  name: 'Taliyah',
  from_game: null,
  gain: 0.0381,
  reasons: [],
  reason_items: [],
  ...overrides,
})

test('renders structured reasons as sentences', () => {
  renderWithProviders(
    <Recommendations
      nextGame={2}
      items={[
        item({
          reasons: ['server text one', 'server text two'],
          reason_items: [
            { kind: 'comfort', side: 'them', role: 'mid', game: 4, change: -0.38 },
            { kind: 'exhausted', role: 'top', used: 3, of: 4 },
          ],
        }),
      ]}
    />,
  )
  expect(screen.getByText('Their mid comfort in game 4: −38%')).toBeInTheDocument()
  expect(screen.getByText('Their top: 3 of their top-4 champions are already used, banned or locked')).toBeInTheDocument()
  expect(screen.queryByText('server text one')).toBeNull()
})

test('keeps the server text for a reason kind this version cannot render', () => {
  const unknown = { kind: 'tempo' } as unknown as RecommendationOut['reason_items'][number]
  renderWithProviders(
    <Recommendations
      nextGame={2}
      items={[
        item({
          reasons: ['Their mid comfort in game 4: −38%', 'A newer kind of reason'],
          reason_items: [{ kind: 'comfort', side: 'them', role: 'mid', game: 4, change: -0.38 }, unknown],
        }),
      ]}
    />,
  )
  expect(screen.getByText('A newer kind of reason')).toBeInTheDocument()
})

test('shows the gain and the save advice in English', () => {
  renderWithProviders(<Recommendations nextGame={2} items={[item({ kind: 'save', from_game: 3, name: 'Gnar', gain: 0.021 })]} />)
  expect(screen.getByText('Gnar for game 3 or later')).toBeInTheDocument()
  expect(screen.getByText('+0.021')).toBeInTheDocument()
})

test('shows the first two reasons and folds the rest behind a toggle', async () => {
  const user = userEvent.setup()
  renderWithProviders(<Recommendations nextGame={2} items={[item({ reasons: ['reason a', 'reason b', 'reason c', 'reason d'] })]} />)
  expect(screen.getByText('reason b')).toBeVisible()
  expect(screen.getByText('reason c')).not.toBeVisible()
  const toggle = screen.getByRole('button', { name: 'More reasons (2)' })
  await user.click(toggle)
  await waitFor(() => expect(screen.getByText('reason d')).toBeVisible())
  expect(screen.getByRole('button', { name: 'Fewer reasons' })).toHaveAttribute('aria-expanded', 'true')
})
