import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as client from '../api/client'
import type { BriefRequest } from '../api/types'
import i18n from '../i18n'
import { addTestCatalogue } from '../test/i18n'
import { renderWithProviders } from '../test/render'
import { PrepBrief } from './PrepBrief'

const request: BriefRequest = {
  as_of: '2026-05-01T10:00:00.000Z',
  preset: 'hard',
  best_of: 5,
  us: 'c9',
  them: 'opp',
  previous: [],
  winners: [],
  current: null,
  since: null,
  leagues: [],
  patches: [],
}

afterEach(() => vi.restoreAllMocks())

test('hidden when the server cannot write a brief', async () => {
  const health = vi.spyOn(client, 'getHealth').mockResolvedValue({ status: 'ok', database: true, brief: false })
  renderWithProviders(<PrepBrief request={request} stale={false} />)
  await vi.waitFor(() => expect(health).toHaveBeenCalled())
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(screen.queryByRole('region', { name: 'Prep brief' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Write prep brief' })).toBeNull()
})

test('writes the brief from the plan request and shows the model', async () => {
  vi.spyOn(client, 'getHealth').mockResolvedValue({ status: 'ok', database: true, brief: true })
  const getBrief = vi.spyOn(client, 'getBrief').mockResolvedValue({ text: 'Ban Taliyah first.', model: 'claude-opus-5-5', seconds: 4.2 })
  const user = userEvent.setup()
  renderWithProviders(<PrepBrief request={request} stale={false} />)
  await user.click(await screen.findByRole('button', { name: 'Write prep brief' }))
  expect(await screen.findByText('Ban Taliyah first.')).toBeInTheDocument()
  expect(screen.getByText(/Written by claude-opus-5-5 in 4.2 s/)).toBeInTheDocument()
  expect(getBrief.mock.calls[0][0]).toEqual(request)
})

test('a brief with invented numbers is not shown, and the reason is', async () => {
  vi.spyOn(client, 'getHealth').mockResolvedValue({ status: 'ok', database: true, brief: true })
  vi.spyOn(client, 'getBrief').mockRejectedValue(new client.ApiError(502, 'the brief quoted numbers the app did not compute: 70%'))
  const user = userEvent.setup()
  renderWithProviders(<PrepBrief request={request} stale={false} />)
  await user.click(await screen.findByRole('button', { name: 'Write prep brief' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No brief was shown: the brief quoted numbers the app did not compute: 70%')
  expect(screen.getByRole('button', { name: 'Write again' })).toBeInTheDocument()
})

test('an invalid series is reported as such, not as invented numbers', async () => {
  vi.spyOn(client, 'getHealth').mockResolvedValue({ status: 'ok', database: true, brief: true })
  vi.spyOn(client, 'getBrief').mockRejectedValue(new client.ApiError(422, 'unknown team zulu'))
  const user = userEvent.setup()
  renderWithProviders(<PrepBrief request={request} stale={false} />)
  await user.click(await screen.findByRole('button', { name: 'Write prep brief' }))
  expect(await screen.findByText(/unknown team zulu/)).toBeInTheDocument()
  expect(screen.queryByText(/invented|did not compute/)).toBeNull()
})

test('says the brief is in English when the interface is in another language', async () => {
  vi.spyOn(client, 'getHealth').mockResolvedValue({ status: 'ok', database: true, brief: true })
  const note = 'The brief is written in English, because its number check reads English text.'
  renderWithProviders(<PrepBrief request={request} stale={false} />)
  await screen.findByRole('button', { name: 'Write prep brief' })
  expect(screen.queryByText(note)).toBeNull()
  addTestCatalogue('ko', { plan: { brief: { write: 'Write (ko)' } } })
  await act(() => i18n.changeLanguage('ko'))
  expect(screen.getByText(note)).toBeInTheDocument()
})

test('writing waits while the plan on screen is being replaced', async () => {
  vi.spyOn(client, 'getHealth').mockResolvedValue({ status: 'ok', database: true, brief: true })
  renderWithProviders(<PrepBrief request={request} stale />)
  expect(await screen.findByRole('button', { name: 'Write prep brief' })).toBeDisabled()
})

test('a blocked clipboard is reported instead of failing silently', async () => {
  vi.spyOn(client, 'getHealth').mockResolvedValue({ status: 'ok', database: true, brief: true })
  vi.spyOn(client, 'getBrief').mockResolvedValue({ text: 'Ban Taliyah first.', model: 'm', seconds: 1 })
  const user = userEvent.setup()
  renderWithProviders(<PrepBrief request={request} stale={false} />)
  await user.click(await screen.findByRole('button', { name: 'Write prep brief' }))
  await screen.findByText('Ban Taliyah first.')
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))
  await user.click(screen.getByRole('button', { name: 'Copy' }))
  expect(await screen.findByText(/select the text and copy it/)).toBeInTheDocument()
})
