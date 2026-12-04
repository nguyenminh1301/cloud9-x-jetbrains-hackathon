import { screen } from '@testing-library/react'
import App from './App'
import { renderWithProviders } from './test/render'

test('renders the product name and the Riot notice', () => {
  renderWithProviders(<App />)
  expect(screen.getByRole('heading', { name: 'Fearless Series Planner' })).toBeInTheDocument()
  expect(screen.getByText(/not endorsed by Riot Games/)).toBeInTheDocument()
})
