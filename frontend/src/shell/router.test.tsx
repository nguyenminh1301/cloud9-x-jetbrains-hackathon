import { act, render, screen, waitFor } from '@testing-library/react'
import { setRole } from '../prefs/role'
import { getDossierOrigin, useRoute } from './router'

function Probe() {
  const [page, setPage] = useRoute()
  return (
    <>
      <p>page:{page}</p>
      <button onClick={() => setPage('plan')}>go plan</button>
      <button onClick={() => setPage('dossier')}>go dossier</button>
    </>
  )
}

test('hash route round trip', async () => {
  setRole('coach')
  render(<Probe />)
  expect(screen.getByText('page:scout')).toBeInTheDocument()
  act(() => screen.getByRole('button', { name: 'go plan' }).click())
  expect(window.location.hash).toBe('#/plan')
  expect(screen.getByText('page:plan')).toBeInTheDocument()
  act(() => {
    window.location.hash = '#/board'
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
  expect(screen.getByText('page:board')).toBeInTheDocument()
  expect(localStorage.getItem('fsp.page')).toBe('"board"')
})

test('first visit opens start', () => {
  render(<Probe />)
  expect(screen.getByText('page:start')).toBeInTheDocument()
})

test('return visit opens last page', () => {
  setRole('player')
  localStorage.setItem('fsp.page', JSON.stringify('method'))
  render(<Probe />)
  expect(screen.getByText('page:method')).toBeInTheDocument()
})

test('unknown hash falls back to the stored page', () => {
  localStorage.setItem('fsp.page', JSON.stringify('plan'))
  window.location.hash = '#/nowhere'
  render(<Probe />)
  expect(screen.getByText('page:plan')).toBeInTheDocument()
})

test('noncanonical hash falls back to the stored page', () => {
  localStorage.setItem('fsp.page', JSON.stringify('method'))
  window.location.hash = '#plan'
  render(<Probe />)
  expect(screen.getByText('page:method')).toBeInTheDocument()
  expect(window.location.hash).toBe('#/method')
})

test('back and forward from a hashless entry follow the history', async () => {
  setRole('coach')
  window.history.replaceState(null, '', window.location.pathname)
  render(<Probe />)
  expect(screen.getByText('page:scout')).toBeInTheDocument()
  expect(window.location.hash).toBe('#/scout')
  act(() => screen.getByRole('button', { name: 'go plan' }).click())
  expect(screen.getByText('page:plan')).toBeInTheDocument()
  act(() => window.history.back())
  await waitFor(() => expect(screen.getByText('page:scout')).toBeInTheDocument())
  act(() => window.history.forward())
  await waitFor(() => expect(screen.getByText('page:plan')).toBeInTheDocument())
})

test('a deep link is remembered for the next hashless visit', () => {
  setRole('coach')
  window.location.hash = '#/board'
  const first = render(<Probe />)
  expect(localStorage.getItem('fsp.page')).toBe('"board"')
  first.unmount()
  window.history.replaceState(null, '', window.location.pathname)
  render(<Probe />)
  expect(screen.getByText('page:board')).toBeInTheDocument()
})

test('the dossier has its own address', () => {
  window.location.hash = '#/dossier'
  render(<Probe />)
  expect(screen.getByText('page:dossier')).toBeInTheDocument()
})

test.each(['scout', 'plan'] as const)('the dossier remembers it was opened from %s', (origin) => {
  window.location.hash = `#/${origin}`
  render(<Probe />)
  act(() => screen.getByRole('button', { name: 'go dossier' }).click())
  expect(screen.getByText('page:dossier')).toBeInTheDocument()
  expect(getDossierOrigin()).toBe(origin)
})
