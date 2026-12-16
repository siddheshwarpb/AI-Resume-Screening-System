# Offline Ranking Evaluation Guide

## Running Warm-Cache Evaluation (Free)
```bash
python -m eval.evaluate_ranking
python -m eval.evaluate_ranking --jobs job1_senior_backend --min-ndcg10 0.85
python -m eval.evaluate_ranking --jobs job1_senior_backend --weights 0.40,0.20,0.10,0.20,0.10
```

## Measuring True Cold-Run Latency & Billable API Calls
To measure cold latency and exact cache-miss Gemini call counts across the labeled benchmark:
1. Delete the local cache (`rm eval/eval_cache.db`).
2. Run once and record `extraction phase`, `scoring, cold`, and `JD parses | resume extractions | embedding calls`:
   ```bash
   python -m eval.evaluate_ranking --out eval/baseline_report.json
   ```
3. Immediately run a second time without deleting `eval/eval_cache.db` and verify `JD parses 0 | resume extractions 0 | embedding calls 0 (0 texts)`.
