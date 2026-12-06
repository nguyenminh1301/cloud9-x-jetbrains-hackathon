import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import * as client from '../api/client'
import type { BriefOut, BriefRequest } from '../api/types'
import { renderWithProviders } from '../test/render'
import { useBriefWriter } from './BriefContext'

const CUTOFF = '2026-05-01T10:00:00.000Z'

const request = (bestOf: number, overrides: Partial<BriefRequest> = {}): BriefRequest => ({
  as_of: CUTOFF,
  preset: 'hard',
  best_of: bestOf,
  us: 'c9',
  them: 'opp',
  previous: [],
  winners: [],
  current: null,
  since: null,
  leagues: [],
  patches: [],
  ...overrides,
})

/** A promise the test settles by hand, to hold a request open. */
function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

/** Writes a brief for the chosen format; the format and the data window can change without writing again. */
function Probe() {
  const [bestOf, setBestOf] = useState(5)
  const [overrides, setOverrides] = useState<Partial<BriefRequest>>({ leagues: ['LCS'] })
  const writer = useBriefWriter(request(bestOf, overrides))
  return (
    <>
      <button onClick={() => writer.write()}>write</button>
      <button onClick={() => setBestOf(3)}>shorter series</button>
      <button onClick={() => setBestOf(5)}>longer series</button>
      <button onClick={() => setOverrides({ leagues: ['LEC'] })}>other league</button>
      <button onClick={() => setOverrides({ leagues: ['LCS'], as_of: '2026-05-02T00:30:00.000Z' })}>later cutoff</button>
      <button onClick={() => setOverrides({ leagues: ['LCS'] })}>first window</button>
      <output aria-label="brief">{writer.brief?.text ?? 'none'}</output>
      <output aria-label="pending">{String(writer.isPending)}</output>
      <output aria-label="window">{writer.window ? `${writer.window.as_of}|${writer.window.leagues.join(',')}` : 'none'}</output>
    </>
  )
}

const brief = (text: string): BriefOut => ({ text, model: 'writer', seconds: 1 })

afterEach(() => vi.restoreAllMocks())

describe('the brief store', () => {
  test('shows a brief only for the request it was written for', async () => {
    vi.spyOn(client, 'getBrief').mockResolvedValue({ text: 'Ban Taliyah first.', model: 'writer', seconds: 2 })
    const user = userEvent.setup()
    renderWithProviders(<Probe />)
    await user.click(screen.getByRole('button', { name: 'write' }))
    await waitFor(() => expect(screen.getByLabelText('brief')).toHaveTextContent('Ban Taliyah first.'))
    await user.click(screen.getByRole('button', { name: 'shorter series' }))
    expect(screen.getByLabelText('brief')).toHaveTextContent('none')
  })

  test('the full request is the key: the same plan with another cutoff or other filters is another brief', async () => {
    vi.spyOn(client, 'getBrief').mockResolvedValue(brief('Written with LCS only.'))
    const user = userEvent.setup()
    renderWithProviders(<Probe />)
    await user.click(screen.getByRole('button', { name: 'write' }))
    await waitFor(() => expect(screen.getByLabelText('brief')).toHaveTextContent('Written with LCS only.'))
    expect(screen.getByLabelText('window')).toHaveTextContent(`${CUTOFF}|LCS`)
    await user.click(screen.getByRole('button', { name: 'other league' }))
    expect(screen.getByLabelText('brief')).toHaveTextContent('none')
    await user.click(screen.getByRole('button', { name: 'later cutoff' }))
    expect(screen.getByLabelText('brief')).toHaveTextContent('none')
    await user.click(screen.getByRole('button', { name: 'first window' }))
    expect(screen.getByLabelText('brief')).toHaveTextContent('Written with LCS only.')
  })

  test('a brief that finishes for an older request is not shown for the current one', async () => {
    let finish: (brief: BriefOut) => void = () => {}
    vi.spyOn(client, 'getBrief').mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const user = userEvent.setup()
    renderWithProviders(<Probe />)
    await user.click(screen.getByRole('button', { name: 'write' }))
    expect(screen.getByLabelText('pending')).toHaveTextContent('true')
    await user.click(screen.getByRole('button', { name: 'shorter series' }))
    expect(screen.getByLabelText('pending')).toHaveTextContent('false')
    await act(async () => finish({ text: 'For the best of five.', model: 'writer', seconds: 1 }))
    expect(screen.getByLabelText('brief')).toHaveTextContent('none')
  })

  describe('two writes that overlap', () => {
    /** Starts a write for the best of five, then another for the best of three, both left open. */
    async function startBoth() {
      const five = deferred<BriefOut>()
      const three = deferred<BriefOut>()
      vi.spyOn(client, 'getBrief').mockImplementation((body) => (body.best_of === 5 ? five.promise : three.promise))
      const user = userEvent.setup()
      renderWithProviders(<Probe />)
      await user.click(screen.getByRole('button', { name: 'write' }))
      await user.click(screen.getByRole('button', { name: 'shorter series' }))
      await user.click(screen.getByRole('button', { name: 'write' }))
      return { user, five, three }
    }

    test('the newer one finishing first is not erased when the older one finishes later', async () => {
      const { user, five, three } = await startBoth()
      await act(async () => three.resolve(brief('For the best of three.')))
      expect(screen.getByLabelText('brief')).toHaveTextContent('For the best of three.')
      await act(async () => five.resolve(brief('For the best of five.')))
      expect(screen.getByLabelText('brief')).toHaveTextContent('For the best of three.')
      await user.click(screen.getByRole('button', { name: 'longer series' }))
      expect(screen.getByLabelText('brief')).toHaveTextContent('For the best of five.')
    })

    test('the older one finishing first leaves the newer one to arrive on its own', async () => {
      const { user, five, three } = await startBoth()
      await act(async () => five.resolve(brief('For the best of five.')))
      expect(screen.getByLabelText('brief')).toHaveTextContent('none')
      expect(screen.getByLabelText('pending')).toHaveTextContent('true')
      await act(async () => three.resolve(brief('For the best of three.')))
      expect(screen.getByLabelText('brief')).toHaveTextContent('For the best of three.')
      await user.click(screen.getByRole('button', { name: 'longer series' }))
      expect(screen.getByLabelText('brief')).toHaveTextContent('For the best of five.')
    })

    test('pending is reported for each request on its own', async () => {
      const { user, five, three } = await startBoth()
      expect(screen.getByLabelText('pending')).toHaveTextContent('true')
      await user.click(screen.getByRole('button', { name: 'longer series' }))
      expect(screen.getByLabelText('pending')).toHaveTextContent('true')
      await act(async () => three.resolve(brief('For the best of three.')))
      expect(screen.getByLabelText('pending')).toHaveTextContent('true')
      await act(async () => five.resolve(brief('For the best of five.')))
      expect(screen.getByLabelText('pending')).toHaveTextContent('false')
      await user.click(screen.getByRole('button', { name: 'shorter series' }))
      expect(screen.getByLabelText('pending')).toHaveTextContent('false')
    })
  })
})
