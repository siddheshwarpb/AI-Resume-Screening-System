"""Ranking metrics. Pure functions: no I/O, no API calls."""

import math
from collections.abc import Sequence
from typing import Optional


def ndcg_at_k(relevance_in_ranked_order: Sequence[int], k: int) -> Optional[float]:
    """Graded NDCG with gain 2^rel - 1. None when no candidate is relevant (undefined)."""

    def dcg(rels: Sequence[int]) -> float:
        return sum((2**r - 1) / math.log2(i + 2) for i, r in enumerate(rels))

    ideal = dcg(sorted(relevance_in_ranked_order, reverse=True)[:k])
    if ideal == 0:
        return None
    return dcg(relevance_in_ranked_order[:k]) / ideal


def precision_at_k(relevance_in_ranked_order: Sequence[int], k: int, threshold: int = 2) -> Optional[float]:
    top = list(relevance_in_ranked_order[:k])
    if not top:
        return None
    return sum(r >= threshold for r in top) / len(top)


def _average_ranks(values: Sequence[float]) -> list[float]:
    """Ranks starting at 1; tied values share the average of their positions."""
    order = sorted(range(len(values)), key=lambda i: values[i])
    ranks = [0.0] * len(values)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        for t in range(i, j + 1):
            ranks[order[t]] = (i + j) / 2 + 1
        i = j + 1
    return ranks


def spearman(xs: Sequence[float], ys: Sequence[float]) -> Optional[float]:
    """Spearman correlation (Pearson on average ranks). None if undefined."""
    if len(xs) != len(ys) or len(xs) < 2:
        return None
    rx, ry = _average_ranks(xs), _average_ranks(ys)
    mx, my = sum(rx) / len(rx), sum(ry) / len(ry)
    sxx = sum((a - mx) ** 2 for a in rx)
    syy = sum((b - my) ** 2 for b in ry)
    if sxx == 0 or syy == 0:  # all tied: correlation is undefined
        return None
    return sum((a - mx) * (b - my) for a, b in zip(rx, ry)) / math.sqrt(sxx * syy)


def mean_absolute_error(pairs: Sequence[tuple[float, float]]) -> Optional[float]:
    """pairs of (predicted, truth)."""
    if not pairs:
        return None
    return sum(abs(p - t) for p, t in pairs) / len(pairs)
