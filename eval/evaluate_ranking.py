"""Offline ranking evaluation.

Runs the real extraction + scoring pipeline on labelled benchmark jobs and reports
NDCG@K, Precision@K, Spearman, experience error, latency and billable-call counts.

    python -m eval.evaluate_ranking
"""

import argparse
import dataclasses
import hashlib
import json
import sys
import time
from datetime import date
from pathlib import Path
from statistics import mean

from sqlalchemy.orm import sessionmaker

from eval import metrics
from src.pipeline import IngestedFile, ProcessedResume, screen
from src.schemas.job import JobRequirements, ScoringWeights
from src.service import Services, _pack, _unpack  # same cache format as the API
from src.storage.cache import PARSER_VERSION, cache_get, cache_set, cached_embedder, extraction_key
from src.storage.database import Base, make_engine
from src.utils.logging_config import setup_logging

EVAL_TODAY = date(2026, 6, 1)  # fixed on purpose: "Present" must mean the same date every run


@dataclasses.dataclass
class Counters:
    """Counts only cache MISSES, i.e. calls that would be billed."""

    jd_parses: int = 0
    extractions: int = 0
    embed_calls: int = 0
    embedded_texts: int = 0


def instrument(svc: Services, c: Counters) -> Services:
    def parse_jd(text):
        c.jd_parses += 1
        return svc.parse_jd(text)

    def extract(f):
        c.extractions += 1
        return svc.extract(f)

    def embed(texts):
        c.embed_calls += 1
        c.embedded_texts += len(texts)
        return svc.embed(texts)

    return dataclasses.replace(svc, parse_jd=parse_jd, extract=extract, embed=embed)


@dataclasses.dataclass
class BenchJob:
    name: str
    jd_text: str
    resumes: dict[str, str]  # filename -> text
    relevance: dict[str, int]  # filename -> 0..3
    years: dict[str, float]  # filename -> true total years (optional)


def load_job(job_dir: Path) -> BenchJob:
    jd = (job_dir / "jd.txt").read_text(encoding="utf-8")
    meta = json.loads((job_dir / "labels.json").read_text(encoding="utf-8"))["resumes"]
    resumes = {p.name: p.read_text(encoding="utf-8") for p in sorted((job_dir / "resumes").glob("*.txt"))}
    problems = []
    unlabeled = [n for n in resumes if meta.get(n, {}).get("relevance") is None]
    if unlabeled:
        problems.append(f"no relevance label for: {', '.join(unlabeled)}")
    invalid = [n for n in resumes if meta.get(n, {}).get("relevance") not in (None, 0, 1, 2, 3)]
    if invalid:
        problems.append(f"relevance must be 0-3 for: {', '.join(invalid)}")
    orphan = sorted(set(meta) - set(resumes))
    if orphan:
        problems.append(f"labels without a resume file: {', '.join(orphan)}")
    if len({hashlib.sha256(t.encode()).hexdigest() for t in resumes.values()}) != len(resumes):
        problems.append("two resumes have identical text")
    if problems:
        raise ValueError(f"{job_dir.name}: " + "; ".join(problems))
    return BenchJob(
        name=job_dir.name,
        jd_text=jd,
        resumes=resumes,
        relevance={n: meta[n]["relevance"] for n in resumes},
        years={n: m["years"] for n, m in meta.items() if m.get("years") is not None},
    )


def make_ingested(filename: str, text: str) -> IngestedFile:
    data = {
        "filename": filename,
        "status": "success",
        "reason": "",
        "text": text,
        "sha256": hashlib.sha256(text.encode("utf-8")).hexdigest(),
    }
    accepted = {f.name for f in dataclasses.fields(IngestedFile) if f.init}
    return IngestedFile(**{k: v for k, v in data.items() if k in accepted})


def numeric_signals(breakdown) -> dict[str, float]:
    """Every top-level numeric field of the breakdown (the sub-scores)."""
    return {
        k: float(v)
        for k, v in breakdown.model_dump().items()
        if isinstance(v, (int, float)) and not isinstance(v, bool)
    }


def evaluate_job(job: BenchJob, svc: Services, db, today: date, weights: ScoringWeights | None = None) -> dict:
    key = f"{hashlib.sha256(job.jd_text.encode()).hexdigest()}:{PARSER_VERSION}"
    raw = cache_get(db, "jd", key)
    if raw:
        reqs = JobRequirements.model_validate_json(raw)
    else:
        reqs = svc.parse_jd(job.jd_text)
        cache_set(db, "jd", key, reqs.model_dump_json())
    if weights is not None:
        reqs = reqs.model_copy(update={"weights": weights})

    t0 = time.perf_counter()
    processed: list[ProcessedResume] = []
    for name, text in job.resumes.items():
        f = make_ingested(name, text)
        raw = cache_get(db, "extraction", extraction_key(f.sha256))
        if raw:
            pr = _unpack(f, raw)
        else:
            pr = svc.extract(f)
            cache_set(db, "extraction", extraction_key(f.sha256), _pack(pr))
        processed.append(pr)
    extract_s = time.perf_counter() - t0

    labels = {pr.sha256: pr.filename for pr in processed}  # candidate_label == filename
    embed = cached_embedder(db, svc.embed, svc.embedding_model)

    t0 = time.perf_counter()
    result = screen(reqs, job.jd_text, processed, embed_fn=embed, today=today, labels=labels)
    cold_s = time.perf_counter() - t0
    t0 = time.perf_counter()
    screen(reqs, job.jd_text, processed, embed_fn=embed, today=today, labels=labels)
    warm_s = time.perf_counter() - t0  # everything cached now

    ranked = sorted(result.ranked, key=lambda r: r.rank)
    rel = [job.relevance[r.candidate_label] for r in ranked]
    scores = [r.total_score for r in ranked]

    exp_pairs, exp_detail = [], []
    for r in sorted(ranked, key=lambda x: x.source_filename):
        predicted = getattr(r.profile, "total_experience_years", None)
        if predicted is not None and r.source_filename in job.years:
            exp_pairs.append((float(predicted), job.years[r.source_filename]))
            exp_detail.append((r.source_filename, float(predicted), job.years[r.source_filename]))

    signals = [{"label": job.relevance[r.candidate_label], **numeric_signals(r.breakdown)} for r in ranked]
    return {
        "name": job.name,
        "metrics": {
            "ndcg@5": metrics.ndcg_at_k(rel, 5),
            "ndcg@10": metrics.ndcg_at_k(rel, 10),
            "p@3": metrics.precision_at_k(rel, 3),
            "p@5": metrics.precision_at_k(rel, 5),
            "spearman": metrics.spearman(scores, rel),
        },
        "exp_pairs": exp_pairs,
        "exp_detail": exp_detail,
        "extract_s": extract_s,
        "cold_score_s": cold_s,
        "warm_score_s": warm_s,
        "ranking": [
            {
                "rank": r.rank,
                "file": r.candidate_label,
                "score": r.total_score,
                "tier": r.fit_tier.value,
                "human": job.relevance[r.candidate_label],
            }
            for r in ranked
        ],
        "signals": signals,
    }


def fmt(v) -> str:
    return "n/a" if v is None else f"{v:.3f}"


def macro(reports: list[dict], key: str):
    vals = [r["metrics"][key] for r in reports if r["metrics"][key] is not None]
    return mean(vals) if vals else None


def parse_weights(spec: str) -> ScoringWeights:
    """Parse 'w1,w2,w3,w4,w5' into a validated ScoringWeights instance."""
    parts = [p.strip() for p in spec.split(",") if p.strip()]
    if len(parts) != 5:
        raise ValueError(f"--weights must have 5 comma-separated floats, got {len(parts)}")
    vals = [float(p) for p in parts]
    return ScoringWeights(w1=vals[0], w2=vals[1], w3=vals[2], w4=vals[3], w5=vals[4])


def select_job_dirs(dataset: Path, jobs_arg: str | None) -> list[Path]:
    available = {p.name: p for p in sorted(dataset.iterdir()) if p.is_dir() and (p / "jd.txt").exists()}
    if not jobs_arg:
        return list(available.values())
    wanted = [j.strip() for j in jobs_arg.split(",") if j.strip()]
    missing = [j for j in wanted if j not in available]
    if missing:
        raise ValueError(f"Unknown job folder(s): {', '.join(missing)}")
    return [available[j] for j in wanted]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--dataset", default="eval/benchmark_dataset")
    ap.add_argument("--cache-db", default="sqlite:///eval/eval_cache.db")
    ap.add_argument("--jobs", help="comma-separated job folder names to run (default: all)")
    ap.add_argument("--weights", help="override w1,w2,w3,w4,w5 (must sum to 1.0)")
    ap.add_argument("--out", help="write the full report as JSON to this path")
    ap.add_argument("--min-ndcg10", type=float, help="exit non-zero if macro NDCG@10 is lower")
    args = ap.parse_args()

    weights = None
    if args.weights:
        try:
            weights = parse_weights(args.weights)
        except ValueError as exc:
            print(f"Invalid --weights: {exc}")
            return 2

    setup_logging("WARNING")
    engine = make_engine(args.cache_db)
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine, expire_on_commit=False)()

    counters = Counters()
    svc = instrument(Services(), counters)
    try:
        job_dirs = select_job_dirs(Path(args.dataset), args.jobs)
    except ValueError as exc:
        print(str(exc))
        return 2
    if not job_dirs:
        print(f"No job folders found in {args.dataset}")
        return 2

    reports = [evaluate_job(load_job(d), svc, db, EVAL_TODAY, weights=weights) for d in job_dirs]
    total_resumes = sum(len(r["ranking"]) for r in reports)

    for r in reports:
        print(f"\n=== {r['name']} ({len(r['ranking'])} resumes) ===")
        print(f"{'rank':<5}{'file':<10}{'score':>7}  {'tier':<16}{'human':<6}sub-scores")
        for row, sig in zip(r["ranking"], r["signals"]):
            subs = "  ".join(f"{k.removeprefix('s_')[:5]}={v:5.1f}" for k, v in sig.items() if k != "label")
            print(f"{row['rank']:<5}{row['file']:<10}{row['score']:>7.1f}  {row['tier']:<16}{row['human']:<6}{subs}")
        for name, pred, truth in r["exp_detail"]:
            print(f"  experience {name}: predicted {pred:5.2f}  truth {truth:5.2f}  diff {pred - truth:+.2f}")
        print("  " + "  ".join(f"{k}={fmt(v)}" for k, v in r["metrics"].items()))

    macro_metrics = {key: macro(reports, key) for key in ("ndcg@5", "ndcg@10", "p@3", "p@5", "spearman")}
    print(f"\n=== Summary (macro-average over {len(reports)} jobs, {total_resumes} resumes) ===")
    for key, val in macro_metrics.items():
        print(f"  {key:<9} {fmt(val)}")

    pairs = [p for r in reports for p in r["exp_pairs"]]
    exp_mae = metrics.mean_absolute_error(pairs)
    print(f"  experience MAE: {fmt(exp_mae)} years over {len(pairs)} resumes")

    all_signals = [s for r in reports for s in r["signals"]]
    names = [k for k in (all_signals[0] if all_signals else {}) if k != "label"]
    print("\n=== Per-signal Spearman vs human labels (pooled) ===")
    for n in names:
        rho = metrics.spearman([s[n] for s in all_signals], [s["label"] for s in all_signals])
        print(f"  {n:<28} {fmt(rho)}")

    print("\n=== Latency and billable calls (cache misses only) ===")
    print(f"  extraction phase : {sum(r['extract_s'] for r in reports):.2f}s")
    print(f"  scoring, cold    : {sum(r['cold_score_s'] for r in reports):.2f}s")
    print(f"  scoring, warm    : {sum(r['warm_score_s'] for r in reports):.2f}s  (all cached)")
    print(
        f"  JD parses {counters.jd_parses} | resume extractions {counters.extractions} | "
        f"embedding calls {counters.embed_calls} ({counters.embedded_texts} texts)"
    )

    if args.out:
        payload = {
            "summary": {
                "jobs": len(reports),
                "resumes": total_resumes,
                "macro_metrics": macro_metrics,
                "experience_mae": exp_mae,
            },
            "reports": reports,
            "calls": dataclasses.asdict(counters),
        }
        Path(args.out).write_text(json.dumps(payload, indent=2, default=str), encoding="utf-8")

    if args.min_ndcg10 is not None:
        got = macro(reports, "ndcg@10")
        if got is None or got < args.min_ndcg10:
            print(f"\nFAIL: macro NDCG@10 {fmt(got)} < required {args.min_ndcg10}")
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
