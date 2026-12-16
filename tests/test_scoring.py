from datetime import date

from src.extraction.resume_extractor import compute_total_experience_years
from src.extraction.skill_taxonomy import get_taxonomy
from src.schemas.job import (JobRequirements, KnockoutRule, KnockoutType,
                             ScoringWeights, SeniorityLevel, SkillRequirement)
from src.schemas.resume import (CandidateProfile, DegreeLevel, EducationItem,
                                ExperienceItem, ExtractedSkill)
from src.schemas.scoring import FitTier
from src.scoring.aggregator import (CandidateInput, ScoredCandidate, assign_tier,
                                    combine_scores, evaluate_knockouts, rank_candidates,
                                    score_batch)
from src.scoring.education_scorer import score_education
from src.scoring.embeddings import semantic_scores
from src.scoring.experience_scorer import score_experience
from src.scoring.lexical import lexical_score
from src.scoring.skill_matcher import SkillContext, match_skills
from src.schemas.scoring import MatchBreakdown

TODAY = date(2024, 6, 15)


# ---------- helpers ----------
def req(name):
    r = SkillRequirement(name=name)
    get_taxonomy().apply_to([r])
    return r


def profile(skills=(), experience=(), education=(), certs=()):
    p = CandidateProfile(
        skills=[ExtractedSkill(name=s) for s in skills],
        experience=list(experience),
        education=list(education),
        certifications=list(certs),
    )
    get_taxonomy().apply_to(p.skills)
    p.total_experience_years = compute_total_experience_years(p.experience, TODAY)
    return p


def job(must=(), nice=(), **kw):
    return JobRequirements(role_title="Backend Engineer",
                           must_have_skills=[req(s) for s in must],
                           nice_to_have_skills=[req(s) for s in nice], **kw)


def work(title, start, end, skills=(), desc=""):
    return ExperienceItem(job_title=title, start_date=start, end_date=end,
                          skills_used=list(skills), description=desc)


# ---------- 4.1 skills ----------
def test_skill_tiers():
    p = profile(
        ["FastAPI", "K8s"],
        experience=[work("Backend Eng", "2020-01", "2021-01", desc="Deployed containers on K8s")],
    )
    r = match_skills(job(must=["Python", "Kubernetes", "COBOL"]), p)
    credits = {d.name: (d.credit, d.method) for d in r.details}
    assert credits["Python"] == (0.8, "parent")
    assert credits["Kubernetes"] == (1.0, "exact")
    assert credits["COBOL"] == (0.0, "missing")
    assert r.score == 60.0
    assert r.missing == ["COBOL"]


def test_skill_mentioned_in_text():
    p = profile(experience=[work("Data Engineer", "2020-01", "2021-01",
                                 desc="Built pipelines with Kafka and Spark")])
    assert match_skills(job(must=["Kafka"]), p).score == 70.0


def test_must_and_nice_weighting():
    p = profile(["Python"], experience=[work("Dev", "2020-01", "2021-01", desc="Built Python APIs")])
    assert match_skills(job(must=["Python"], nice=["Kafka"]), p).score == 75.0


def test_java_is_not_javascript():
    assert match_skills(job(must=["Java"]), profile(["JavaScript"])).score == 0.0


def test_no_requirements_scores_100():
    assert match_skills(job(), profile()).score == 100.0


# ---------- 4.3 lexical ----------
def test_lexical_prefers_special_terms():
    jd = "Need SOC2 and HIPAA experience with Python"
    with_soc2 = lexical_score(jd, "I have SOC2 audit and Python skills")
    without = lexical_score(jd, "I have Python skills")
    assert with_soc2.score > without.score
    assert with_soc2.missing_terms[0] == "hipaa"
    assert 0 < with_soc2.score < 100


# ---------- 4.4 experience ----------
def exp_profile():
    return profile(experience=[
        work("Backend Dev", "2018-01", "2020-12", skills=["Python"]),
        work("Accountant", "2021-01", "2021-12", skills=["Excel"]),
    ])


def test_only_relevant_years_count():
    r = score_experience(job(must=["Python"], min_years_experience=5.0), exp_profile(), TODAY)
    assert (r.relevant_years, r.total_years, r.score) == (3.0, 4.0, 60.0)


def test_meeting_requirement_scores_100():
    assert score_experience(job(must=["Python"], min_years_experience=3.0),
                            exp_profile(), TODAY).score == 100.0


def test_seniority_alone():
    j = job(seniority_level=SeniorityLevel.SENIOR)
    assert score_experience(j, exp_profile(), TODAY).score == 80.0  # 4 of 5 years


# ---------- 4.5 education ----------
def edu(level, field):
    return EducationItem(degree_level=level, field_of_study=field)


def test_education_scores():
    j = job(required_education=DegreeLevel.BACHELORS)
    assert score_education(j, profile(education=[edu(DegreeLevel.BACHELORS, "Computer Science")])) == 100.0
    assert score_education(j, profile(education=[edu(DegreeLevel.ASSOCIATE, "Computer Science")])) == 62.5
    assert score_education(j, profile(education=[edu(DegreeLevel.BACHELORS, "Commerce")])) == 85.0
    assert score_education(j, profile()) == 0.0
    assert score_education(job(), profile()) == 100.0


def test_relevant_certification_bonus():
    j = job(must=["AWS"], required_education=DegreeLevel.BACHELORS)
    p = profile(education=[edu(DegreeLevel.BACHELORS, "Commerce")], certs=["AWS Certified Developer"])
    assert score_education(j, p) == 90.0


# ---------- 4.6 aggregator ----------
def test_combine_scores():
    w = ScoringWeights()
    assert combine_scores(w, 100, 50, 0, 100, 50) == 72.5
    assert combine_scores(w, 100, None, 100, 100, 100) == 100.0   # weights rescaled
    assert combine_scores(w, 100, None, 0, 100, 50) == 80.0


def test_tiers():
    assert assign_tier(85, []) == FitTier.STRONG
    assert assign_tier(80.0, []) == FitTier.STRONG
    assert assign_tier(79.9, []) == FitTier.POTENTIAL
    assert assign_tier(59.9, []) == FitTier.LOW
    assert assign_tier(95, ["x"]) == FitTier.REVIEW


def test_knockouts():
    p = profile(["Python"], experience=[work("Dev", "2021-01", "2023-12")])  # 3 years
    j = job(knockout_rules=[
        KnockoutRule(rule_type=KnockoutType.MIN_YEARS, value="5"),
        KnockoutRule(rule_type=KnockoutType.REQUIRED_SKILL, value="k8s"),
        KnockoutRule(rule_type=KnockoutType.REQUIRED_SKILL, value="Python"),
        KnockoutRule(rule_type=KnockoutType.MIN_YEARS, value="10", enabled=False),
    ])
    flags = evaluate_knockouts(j, p, SkillContext(p))
    assert len(flags) == 2
    assert "3 of 5" in flags[0] and "Kubernetes" in flags[1]


def scored(total, flags=()):
    return ScoredCandidate(MatchBreakdown(knockout_flags=list(flags)), total, assign_tier(total, list(flags)))


def test_flagged_candidates_rank_last_and_ties_are_stable():
    people = [CandidateInput(f, f, CandidateProfile(), "") for f in ("a.pdf", "b.pdf", "c.pdf", "d.pdf")]
    ranked = rank_candidates(people, [scored(70), scored(90, ["x"]), scored(80), scored(70)])
    assert [r.source_filename for r in ranked] == ["c.pdf", "a.pdf", "d.pdf", "b.pdf"]
    assert [r.rank for r in ranked] == [1, 2, 3, 4]


# ---------- 4.2 semantic + batch ----------
def test_semantic_scores_with_fake_embedder():
    calls = []

    def fake_embed(texts):
        calls.append(len(texts))
        return [[1.0, 0.0] if ("API" in t or "Backend" in t) else [0.0, 1.0] for t in texts]

    p1 = profile(experience=[work("Dev", "2020-01", "2021-01", desc="Built APIs")])
    p2 = profile()  # no text: must not be embedded
    p3 = profile(experience=[work("Poet", "2020-01", "2021-01", desc="Wrote poems")])
    assert semantic_scores(job(), [p1, p2, p3], fake_embed) == [100.0, 0.0, 0.0]
    assert calls == [3]  # the job + two candidates, one request


def test_batch_survives_embedding_failure():
    def broken(_texts):
        raise RuntimeError("API down")

    good = profile(["Python"], experience=[work("Dev", "2018-01", "2023-12", skills=["Python"])],
                   education=[edu(DegreeLevel.BACHELORS, "Computer Science")])
    weak = profile(["Excel"])
    j = job(must=["Python"], min_years_experience=3.0, required_education=DegreeLevel.BACHELORS)
    people = [CandidateInput("weak.pdf", "W", weak, ""), CandidateInput("good.pdf", "G", good, "Python dev")]
    ranked = score_batch(j, "Python developer", people, embed_fn=broken, today=TODAY)
    assert [r.source_filename for r in ranked] == ["good.pdf", "weak.pdf"]
    assert ranked[0].total_score > ranked[1].total_score
