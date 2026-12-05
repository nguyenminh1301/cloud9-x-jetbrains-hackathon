import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { setLocale } from '../i18n'
import { renderWithProviders } from '../test/render'
import { LanguageMenu } from './LanguageMenu'

vi.mock('../i18n', async (importOriginal) => ({ ...(await importOriginal<typeof import('../i18n')>()), setLocale: vi.fn() }))

test('the menu shows the current language and lists all six languages', async () => {
  const user = userEvent.setup()
  renderWithProviders(<LanguageMenu />)
  await user.click(screen.getByRole('button', { name: /English/ }))
  const names = screen.getAllByRole('menuitem').map((item) => item.textContent)
  expect(names).toEqual(['English', '한국어', '简体中文', 'Tiếng Việt', 'Português (Brasil)', 'Español'])
})

test('choosing a language calls setLocale', async () => {
  const user = userEvent.setup()
  renderWithProviders(<LanguageMenu />)
  await user.click(screen.getByRole('button', { name: /English/ }))
  await user.click(screen.getByRole('menuitem', { name: 'Español' }))
  expect(setLocale).toHaveBeenCalledWith('es')
})
