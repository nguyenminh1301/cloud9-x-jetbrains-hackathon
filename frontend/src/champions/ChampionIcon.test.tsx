import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from '../test/render'
import { ChampionIcon } from './ChampionIcon'
import * as ddragon from './ddragon'

afterEach(() => vi.restoreAllMocks())

test('icon falls back to initials when cdn fails', async () => {
  vi.spyOn(ddragon, 'loadChampionIndex').mockResolvedValue(new Map())
  renderWithProviders(<ChampionIcon name="K'Sante" />)
  expect(await screen.findByText('KS')).toBeInTheDocument()
})

test('icon shows the data dragon image and stays out of the accessibility tree because the name sits beside it', async () => {
  vi.spyOn(ddragon, 'loadChampionIndex').mockResolvedValue(new Map([['ahri', 'https://example.test/Ahri.png']]))
  const { container } = renderWithProviders(<ChampionIcon name="Ahri" />)
  await waitFor(() => expect(container.querySelector('img')).not.toBeNull())
  const image = container.querySelector('img')!
  expect(image).toHaveAttribute('src', 'https://example.test/Ahri.png')
  expect(image).toHaveAttribute('alt', '')
  expect(screen.queryByRole('img', { name: 'Ahri' })).toBeNull()
})
