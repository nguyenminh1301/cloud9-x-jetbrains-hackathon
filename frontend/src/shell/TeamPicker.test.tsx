import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import type { TeamOut } from '../api/types'
import { renderShell } from '../test/render'
import { TeamAvatar } from './TeamAvatar'
import { monogram } from './teamAvatarText'
import { TeamPicker } from './TeamPicker'

const team = (team_id: string, name: string, league: string | null): TeamOut => ({ team_id, name, league, games: 10, last_played: '2026-05-01T00:00:00Z' })
const teams = [team('a', 'Cloud9 Kia', 'LCS'), team('b', 'BNK FearX', 'LCK'), team('c', 'T1', 'LCK'), team('d', '100 Thieves', 'LTA Cross-Conference'), team('e', 'Free Agents', null)]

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
  expect(screen.getAllByRole('group').map((group) => group.getAttribute('aria-label') ?? group.textContent)).toHaveLength(1)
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
  expect(monogram('100 Thieves')).toBe('100')
  expect(monogram('Dplus KIA')).toBe('DK')
  renderShell(<TeamAvatar name="Free Agents" league="LCS" />)
  expect(screen.getByRole('img', { name: 'Free Agents' })).toHaveTextContent('FA')
})

test('options are grouped by league, sorted, with teams without a league last', async () => {
  const user = userEvent.setup()
  renderShell(<Harness />)
  await user.click(screen.getByRole('combobox', { name: 'Team' }))
  const headers = ['LCK', 'LCS', 'LTA Cross-Conference', 'Other']
  const positions = headers.map((header) => screen.getByText(header))
  positions.slice(1).forEach((node, index) => expect(positions[index].compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy())
  const names = screen.getAllByRole('option').map((option) => option.getAttribute('aria-label'))
  expect(names).toEqual(['BNK FearX · LCK', 'T1 · LCK', 'Cloud9 Kia · LCS', '100 Thieves · LTA Cross-Conference', 'Free Agents'])
})

test('a league query shows that whole group', async () => {
  const user = userEvent.setup()
  renderShell(<Harness />)
  await user.click(screen.getByRole('combobox', { name: 'Team' }))
  await user.keyboard('{Control>}a{/Control}lta')
  expect(screen.getAllByRole('option')).toHaveLength(1)
  expect(screen.getByRole('option', { name: /100 Thieves/ })).toBeInTheDocument()
})

test('a team with a bundled logo shows it instead of the monogram', () => {
  const { container } = renderShell(<TeamAvatar name="T1" league="LCK" />)
  expect(container.querySelector('img')?.getAttribute('src')).toMatch(/teams\/t1\.png$/)
  expect(screen.getByRole('img', { name: 'T1' }).textContent).toBe('')
})

test('a team without a bundled logo keeps its monogram', () => {
  const { container } = renderShell(<TeamAvatar name="Free Agents" league={null} />)
  expect(container.querySelector('img')).toBeNull()
})
