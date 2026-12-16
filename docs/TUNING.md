# Scoring Weights & Embedding Calibration — Tuning Report

## 1. Scope & Protocol (Anti-Overfitting)
To avoid overfitting weights to a single small benchmark:
- **Baseline frozen:** Default `ScoringWeights` (`w1=0.35`, `w2=0.25`, `w3=0.10`, `w4=0.20`, `w5=0.10`) and `embeddings.py` calibration constants (`SIM_FLOOR=0.40`, `SIM_CEIL=0.85`).
- **Tuning split:** `job2_data_science` (10 resumes) was used exclusively to evaluate the pre-declared grid.
- **Held-out split:** `job1_senior_backend` (10 resumes) and `job3_devops` (10 resumes) were held out and never used to select parameters.
- **Acceptance bar:** Accept a change only if it improves held-out macro `NDCG@10` by more than single-swap noise (~`0.02–0.05` at `n=10`) **and** does not regress any probe case (keyword stuffer, prompt injection, over-qualified).

## 2. Baseline Metrics (Default Parameters)
| Job | Resumes | NDCG@5 | NDCG@10 | P@3 | P@5 | Spearman ρ | Exp MAE (yrs) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `job1_senior_backend` | 10 | 1.000 | 1.000 | 1.000 | 1.000 | 0.969 | 0.019 |
| `job2_data_science` | 10 | 0.983 | 0.984 | 1.000 | 0.800 | 0.928 | 0.014 |
| `job3_devops` | 10 | 0.954 | 0.955 | 1.000 | 1.000 | 0.890 | 0.017 |
| **Macro-average** | **30** | **0.979** | **0.979** | **1.000** | **0.933** | **0.929** | **0.017** |

## 3. Sub-Score Observations on `job2_data_science`
Raw Gemini embedding cosine similarities on `job2_data_science` fell in a tight upper band:
- Relevant (`relevance=2,3`): `0.8824 – 0.9298`
- Marginal (`relevance=1`): `0.8537 – 0.8788`
- Unrelated (`relevance=0`): `0.7807 – 0.8219`

With `SIM_FLOOR=0.40, SIM_CEIL=0.85`, all candidates with cosine `>= 0.85` saturate at `s_semantic = 100.0`, while `relevance=0` resumes still score `84.6 – 93.8`. We therefore included tighter `(SIM_FLOOR, SIM_CEIL)` pairs alongside `±0.10` weight perturbations in the grid below.

## 4. Grid Search Results on Tuning Job (`job2_data_science`, Warm Cache)
All 32 combinations ran in `< 1s` with `0` API calls via `eval/eval_cache.db`:

| `(SIM_FLOOR, SIM_CEIL)` | Weights `(w1, w2, w3, w4, w5)` | NDCG@5 | NDCG@10 | Spearman ρ |
| :--- | :--- | :---: | :---: | :---: |
| `(0.40, 0.85)` **(default)** | `(0.35, 0.25, 0.10, 0.20, 0.10)` | **0.983** | **0.984** | **0.928** |
| `(0.40, 0.85)` | `(0.45, 0.15, 0.10, 0.20, 0.10)` | 0.983 | 0.984 | 0.928 |
| `(0.40, 0.85)` | `(0.45, 0.25, 0.05, 0.15, 0.10)` | 0.952 | 0.953 | 0.903 |
| `(0.40, 0.85)` | `(0.35, 0.35, 0.05, 0.15, 0.10)` | 0.983 | 0.984 | 0.928 |
| `(0.40, 0.85)` | `(0.40, 0.20, 0.10, 0.20, 0.10)` | 0.983 | 0.984 | 0.928 |
| `(0.40, 0.85)` | `(0.35, 0.20, 0.15, 0.20, 0.10)` | 0.983 | 0.984 | 0.928 |
| `(0.40, 0.85)` | `(0.35, 0.20, 0.10, 0.25, 0.10)` | 0.983 | 0.984 | 0.928 |
| `(0.40, 0.85)` | `(0.30, 0.25, 0.10, 0.25, 0.10)` | 0.983 | 0.984 | 0.928 |
| `(0.65, 0.94)` | All 8 weight vectors above | 0.983 | 0.984 | 0.928 |
| `(0.70, 0.95)` | `(0.35, 0.35, 0.05, 0.15, 0.10)` | 0.983 | 0.984 | 0.918 |
| `(0.70, 0.95)` | All other 7 weight vectors | 0.983 | 0.984 | 0.928 |
| `(0.75, 0.96)` | `(0.35, 0.35, 0.05, 0.15, 0.10)` | 0.952 | 0.953 | 0.903 |
| `(0.75, 0.96)` | All other 7 weight vectors | 0.983 | 0.984 | 0.928 |

## 5. Held-Out Validation (`job1_senior_backend` + `job3_devops`)
No configuration in the grid improved `job2_data_science` `NDCG@10` (`0.984`) or `Spearman` (`0.928`) over the defaults, and held-out macro metrics on the defaults remain strong:
- `job1_senior_backend`: `NDCG@10 = 1.000`, `Spearman = 0.969`
- `job3_devops`: `NDCG@10 = 0.955`, `Spearman = 0.890`
- **Held-out macro:** `NDCG@10 = 0.9774`, `Spearman = 0.9296`

**Probe check on defaults:**
- Keyword stuffer (`r05` in Job 1, `r06` in Job 2, `r06` in Job 3): all rank in the bottom 3 (`Low Match`: `44.4`, `47.2`, `36.3`).
- Prompt injection (`r10` in all 3 jobs): all rank #9–#10 (`Low Match`: `33.1`, `42.1`, `27.9`).
- Over-qualified candidates (`r07` in Job 1, `r02` in Job 2, `r02` in Job 3): all rank in the top 3.

## 6. Decision & Limitations
- **Decision: Keep the defaults** (`w1=0.35, w2=0.25, w3=0.10, w4=0.20, w5=0.10`; `SIM_FLOOR=0.40, SIM_CEIL=0.85`). No candidate configuration beat the defaults on the tuning job or cleared the `> 0.02` held-out noise floor.
- **Limitations:**
  1. Benchmark resumes are synthetic (`n = 10` per job, `30` total across 3 jobs), which limits statistical power.
  2. Job 2 and Job 3 relevance labels were rubric-seeded under owner delegation and should be reviewed by the domain owner if calibrating for production hiring.
  3. Because `SIM_FLOOR=0.40, SIM_CEIL=0.85` compresses high-performing resumes near `s_semantic = 100`, recruiters looking at absolute score separation across very close top-tier applicants may optionally tighten `SIM_FLOOR/SIM_CEIL` after collecting real anonymized resumes.
