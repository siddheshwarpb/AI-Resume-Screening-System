import pytest

from eval import metrics


def test_ndcg_perfect_and_reversed_ranking():
    assert metrics.ndcg_at_k([3, 2, 1, 0], 4) == pytest.approx(1.0)
    # DCG = 1/log2(3) + 3/2 + 7/log2(5) = 5.1457 ; ideal = 7 + 3/log2(3) + 1/2 = 9.3928
    assert metrics.ndcg_at_k([0, 1, 2, 3], 4) == pytest.approx(0.5478, abs=1e-3)


def test_ndcg_undefined_without_relevant_candidates():
    assert metrics.ndcg_at_k([0, 0, 0], 3) is None


def test_ndcg_k_larger_than_list():
    assert metrics.ndcg_at_k([3, 2], 10) == pytest.approx(1.0)


def test_precision_at_k():
    assert metrics.precision_at_k([3, 0, 2, 1], 2) == 0.5     # top 2 = [3, 0]
    assert metrics.precision_at_k([3, 0, 2, 1], 4) == 0.5     # relevant = 3 and 2
    assert metrics.precision_at_k([], 3) is None


def test_spearman_perfect_reversed_and_ties():
    assert metrics.spearman([1, 2, 3, 4], [10, 20, 30, 40]) == pytest.approx(1.0)
    assert metrics.spearman([1, 2, 3, 4], [40, 30, 20, 10]) == pytest.approx(-1.0)
    # hand-computed on average ranks: 4 / sqrt(5 * 4)
    assert metrics.spearman([1, 2, 3, 4], [1, 1, 2, 2]) == pytest.approx(0.8944, abs=1e-3)


def test_spearman_undefined_cases():
    assert metrics.spearman([1, 1, 1], [1, 2, 3]) is None      # constant scores
    assert metrics.spearman([1, 2], [1]) is None               # length mismatch


def test_mean_absolute_error():
    assert metrics.mean_absolute_error([(5, 4), (2, 2)]) == 0.5
    assert metrics.mean_absolute_error([]) is None


def test_parse_weights_and_job_filter(tmp_path):
    from eval.evaluate_ranking import macro, parse_weights, select_job_dirs

    w = parse_weights("0.4,0.2,0.1,0.2,0.1")
    assert (w.w1, w.w2, w.w3, w.w4, w.w5) == (0.4, 0.2, 0.1, 0.2, 0.1)

    with pytest.raises(ValueError):
        parse_weights("0.5,0.5")
    with pytest.raises(ValueError):
        parse_weights("0.5,0.5,0.1,0.1,0.1")

    for name in ("job1_a", "job2_b"):
        d = tmp_path / name
        d.mkdir()
        (d / "jd.txt").write_text("Engineer", encoding="utf-8")

    assert [p.name for p in select_job_dirs(tmp_path, "job2_b")] == ["job2_b"]
    with pytest.raises(ValueError):
        select_job_dirs(tmp_path, "missing_job")

    reports = [{"metrics": {"ndcg@10": 1.0}}, {"metrics": {"ndcg@10": None}}]
    assert macro(reports, "ndcg@10") == 1.0
    assert macro([{"metrics": {"ndcg@10": None}}], "ndcg@10") is None
