import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../test/render'
import { PageHeader } from './PageHeader'

test('page heading carries the class that draws a keyboard focus ring', () => {
  renderWithProviders(<PageHeader title="Scout" subtitle="Purpose" />)
  expect(screen.getByRole('heading', { name: 'Scout' })).toHaveClass('page-heading')
})

test('the back link names its parent and calls back', async () => {
  const onBack = vi.fn()
  renderWithProviders(<PageHeader title="Dossier" subtitle="Purpose" parent={{ label: 'Scout', backLabel: 'Back to Scout', onBack }} />)
  await userEvent.click(screen.getByRole('button', { name: 'Back to Scout' }))
  expect(onBack).toHaveBeenCalledOnce()
})

test('without a parent there is no breadcrumb', () => {
  renderWithProviders(<PageHeader title="Scout" subtitle="Purpose" />)
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
})
