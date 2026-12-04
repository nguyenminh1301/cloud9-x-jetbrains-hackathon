import { screen } from '@testing-library/react'
import { renderWithProviders } from '../test/render'
import { ChampionIcon } from './ChampionIcon'
import * as ddragon from './ddragon'

afterEach(() => vi.restoreAllMocks())

test('icon falls back to initials when cdn fails', async () => {
  vi.spyOn(ddragon, 'loadChampionIndex').mockResolvedValue(new Map())
  renderWithProviders(<ChampionIcon name="K'Sante" />)
  expect(await screen.findByText('KS')).toBeInTheDocument()
})

test('icon shows the data dragon image when the champion is known', async () => {
  vi.spyOn(ddragon, 'loadChampionIndex').mockResolvedValue(new Map([['ahri', 'https://example.test/Ahri.png']]))
  renderWithProviders(<ChampionIcon name="Ahri" />)
  const image = await screen.findByRole('img', { name: 'Ahri' })
  expect(image).toHaveAttribute('src', 'https://example.test/Ahri.png')
})
