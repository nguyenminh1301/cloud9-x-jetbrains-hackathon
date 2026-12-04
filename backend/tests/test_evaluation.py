from datetime import UTC, datetime

import duckdb
import pytest

from planner import evaluation
from planner.evaluation import evaluate, read_report, write_report

# The fixture plays series 1001 in March 2025 and series 1002 in April 2025.
CUTOFF = datetime(2025, 3, 15, tzinfo=UTC)
VALIDATION_START = datetime(2025, 1, 1, tzinfo=UTC)


@pytest.fixture
def con(tiny_db):
    connection = duckdb.connect(str(tiny_db), read_only=True)
    yield connection
    connection.close()


def test_report_counts_train_and_test_games(con):
    report = evaluate(con, CUTOFF, VALIDATION_START)
    assert (report.train_games, report.test_games, report.skipped_games) == (2, 2, 0)
    assert report.model["all"].steps == 40
    assert report.model["pick"].steps == report.model["ban"].steps == 20


def test_ranks_are_within_candidates_and_metrics_in_unit_range(con):
    report = evaluate(con, CUTOFF, VALIDATION_START)
    for metrics in (*report.model.values(), *report.baseline.values()):
        assert 0.0 <= metrics.top1 <= metrics.top5 <= 1.0
        assert metrics.log_loss >= 0.0


def test_evaluation_uses_series_start_as_of(con, monkeypatch):
    seen = []
    original = evaluation.load_priors

    def recording(connection, as_of, *args, **kwargs):
        seen.append(as_of)
        return original(connection, as_of, *args, **kwargs)

    monkeypatch.setattr(evaluation, "load_priors", recording)
    evaluate(con, CUTOFF, VALIDATION_START)
    series_starts = {datetime(2025, 3, 1, 10, 0, tzinfo=UTC), datetime(2025, 4, 1, 10, 0, tzinfo=UTC)}
    assert seen and set(seen) <= series_starts


def test_report_round_trips_through_json(con, tmp_path):
    report = evaluate(con, CUTOFF, VALIDATION_START)
    path = tmp_path / "next_action_evaluation.json"
    write_report(report, path)
    assert read_report(path) == report
    assert read_report(tmp_path / "missing.json") is None
