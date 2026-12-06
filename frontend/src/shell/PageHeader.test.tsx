import { screen } from '@testing-library/react'
import { renderWithProviders } from '../test/render'
import { PageHeader } from './PageHeader'

test('page heading carries the class that draws a keyboard focus ring', () => {
  renderWithProviders(<PageHeader title="Scout" subtitle="Purpose" />)
  expect(screen.getByRole('heading', { name: 'Scout' })).toHaveClass('page-heading')
})
