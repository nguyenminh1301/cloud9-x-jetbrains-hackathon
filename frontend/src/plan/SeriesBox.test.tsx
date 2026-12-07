import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ROLES } from '../api/types'
import type { GameOutlookOut, TeamOut } from '../api/types'
import { renderWithProviders } from '../test/render'
import { SeriesBox } from './SeriesBox'

const team = (team_id: string, name: string): TeamOut => ({ team_id, name, league: 'LCS', games: 10, last_played: '2026-05-01T00:00:00Z' })
const rows = (['us', 'them'] as const).flatMap((side) => ROLES.map((role) => ({ side, role, avail: 0.6 })))
const games: GameOutlookOut[] = [1, 2, 3].map((n) => ({ game_number: n, p_played: n === 3 ? 0.5 : 1, rows }))

test('clicking a game card selects it and the selected card is pressed', async () => {
  const user = userEvent.setup()
  const onSelect = vi.fn()
  renderWithProviders(<SeriesBox ours={team('a', 'Ours')} theirs={team('b', 'Theirs')} games={games} lockNote="" selected={2} onSelect={onSelect} />)
  expect(screen.getByRole('button', { name: /Game 2/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: /Game 3/ })).toHaveAttribute('aria-pressed', 'false')
  await user.click(screen.getByRole('button', { name: /Game 3/ }))
  expect(onSelect).toHaveBeenCalledWith(3)
})
