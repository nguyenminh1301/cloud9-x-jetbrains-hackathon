import pytest

from planner.series import game_play_probabilities, wins_needed


def test_bo5_from_zero():
    assert game_play_probabilities(5, 0, 0) == pytest.approx({1: 1, 2: 1, 3: 1, 4: 0.75, 5: 0.375})


def test_bo3_after_one_win():
    assert game_play_probabilities(3, 1, 0) == pytest.approx({2: 1, 3: 0.5})


def test_decided_series_plays_no_more_games():
    assert game_play_probabilities(5, 3, 1) == {5: 0}


def test_bo1():
    assert game_play_probabilities(1, 0, 0) == {1: 1}
    assert wins_needed(1) == 1 and wins_needed(5) == 3
