import { screen } from '@testing-library/react'
import { ROLES } from '../api/types'
import type { GameOutlookOut } from '../api/types'
import { renderWithProviders } from '../test/render'
import { ComfortMatrix } from './ComfortMatrix'

const rows = (['us', 'them'] as const).flatMap((side) => ROLES.map((role) => ({ side, role, avail: 0.6 })))
const games: GameOutlookOut[] = [1, 2, 3].map((n) => ({ game_number: n, p_played: 1, rows }))

test('only the selected game column is marked', () => {
  renderWithProviders(<ComfortMatrix games={games} selected={2} />)
  const marked = screen.getAllByRole('columnheader').filter((h) => h.hasAttribute('data-selected'))
  expect(marked).toHaveLength(1)
  expect(marked[0]).toHaveTextContent('Game 2')
})
