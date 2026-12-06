import { screen, within } from '@testing-library/react'
import * as client from '../api/client'
import type { EvaluationOut } from '../api/types'
import { renderWithProviders } from '../test/render'
import { MethodView } from './MethodView'

const metrics = (top1: number, top5: number, steps = 100) => ({ steps, top1, top5, log_loss: 3.2 })

const report: EvaluationOut = {
  cutoff: '2026-04-01T00:00:00+00:00',
  weights: { team: 0.5, league: 0.2, overall: 0.3, own_bans: 0.2 },
  train_games: 1425,
  test_games: 271,
  skipped_games: 0,
  model: { pick: metrics(0.109, 0.392), ban: metrics(0.161, 0.506), all: metrics(0.135, 0.449, 200) },
  baseline: { pick: metrics(0.068, 0.249), ban: metrics(0.134, 0.418), all: metrics(0.101, 0.334, 200) },
  seconds: 32,
}

afterEach(() => vi.restoreAllMocks())

test('method shows model and baseline', async () => {
  vi.spyOn(client, 'getEvaluation').mockResolvedValue(report)
  renderWithProviders(<MethodView />)
  const table = await screen.findByRole('table', { name: 'Next-action model against the popularity baseline' })
  const all = within(table).getByRole('row', { name: /All steps/ })
  expect(all).toHaveTextContent('44.9%')
  expect(all).toHaveTextContent('33.4%')
  expect(screen.getByText(/271 games after it/)).toBeInTheDocument()
})

test('method without evaluation shows command', async () => {
  vi.spyOn(client, 'getEvaluation').mockResolvedValue(null)
  renderWithProviders(<MethodView />)
  expect(await screen.findByText(/uv run planner evaluate/)).toBeInTheDocument()
})

test('method explains comfort with the model settings and the run counts', async () => {
  vi.spyOn(client, 'getEvaluation').mockResolvedValue({ ...report, skipped_games: 1000 })
  renderWithProviders(<MethodView />)
  expect(
    await screen.findByText(/half weight every 90 days, 15% less per newer patch\. Win rate is pulled toward 50% so/),
  ).toBeInTheDocument()
  expect(
    await screen.findByText(
      'Tuned on 1,425 earlier games. 1000 games were skipped because their draft order was not recorded correctly.',
    ),
  ).toBeInTheDocument()
})
