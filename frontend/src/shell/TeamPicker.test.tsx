import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import type { TeamOut } from '../api/types'
import { renderShell } from '../test/render'
import { TeamAvatar } from './TeamAvatar'
import { monogram } from './teamAvatarText'
import { TeamPicker } from './TeamPicker'

const team = (team_id: string, name: string, league: string | null): TeamOut => ({ team_id, name, league, games: 10, last_played: '2026-05-01T00:00:00Z' })
const teams = [team('a', 'Cloud9 Kia', 'LCS'), team('b', 'BNK FearX', 'LCK'), team('c', 'T1', 'LCK')]

function Harness({ clearable = false }: { clearable?: boolean }) {
  const [value, setValue] = useState<string | null>('a')
  return <TeamPicker label="Team" teams={teams} value={value} onChange={setValue} clearable={clearable} />
}

test('typing only filters and leaving the field shows the selected team again', async () => {
  const user = userEvent.setup()
  renderShell(<Harness />)
  const input = screen.getByRole('combobox', { name: 'Team' })
  expect(input).toHaveValue('Cloud9 Kia')
  await user.click(input)
  await user.keyboard('test')
  expect(input).toHaveValue('test')
  expect(screen.getByText('No team found')).toBeInTheDocument()
  await user.tab()
  expect(input).toHaveValue('Cloud9 Kia')
})

test('Escape restores the selected team', async () => {
  const user = userEvent.setup()
  renderShell(<Harness />)
  const input = screen.getByRole('combobox', { name: 'Team' })
  await user.click(input)
  await user.keyboard('zzz{Escape}')
  expect(input).toHaveValue('Cloud9 Kia')
})

test('filters by league and selects with the keyboard', async () => {
  const user = userEvent.setup()
  renderShell(<Harness />)
  const input = screen.getByRole('combobox', { name: 'Team' })
  await user.click(input)
  await user.keyboard('{Control>}a{/Control}lck')
  expect(screen.queryByRole('option', { name: /Cloud9 Kia/ })).not.toBeInTheDocument()
  expect(screen.getAllByRole('option')).toHaveLength(2)
  await user.keyboard('{ArrowDown}{Enter}')
  expect(input).toHaveValue('T1')
})

test('only a clearable picker offers to clear the team', async () => {
  const user = userEvent.setup()
  const { unmount } = renderShell(<Harness />)
  expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument()
  unmount()
  renderShell(<Harness clearable />)
  await user.click(screen.getByRole('button', { name: 'Clear' }))
  expect(screen.getByRole('combobox', { name: 'Team' })).toHaveValue('')
})

test('monograms come from the team name and the avatar carries the full name', () => {
  expect(monogram('Cloud9 Kia')).toBe('CK')
  expect(monogram('BNK FearX')).toBe('BF')
  expect(monogram('FearX')).toBe('FX')
  expect(monogram('T1')).toBe('T1')
  renderShell(<TeamAvatar name="Cloud9 Kia" league="LCS" />)
  expect(screen.getByRole('img', { name: 'Cloud9 Kia' })).toHaveTextContent('CK')
})
