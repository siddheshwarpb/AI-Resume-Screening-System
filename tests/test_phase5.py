from src.explainability.explainer import explain_candidate, find_quote
from src.pipeline import (ProcessedResume, csv_safe, display_name, redact_pii, rows_to_csv,
                          screen, weighted_contributions)
from src.schemas.job import ScoringWeights
from src.schemas.resume import ContactInfo
from src.schemas.scoring import MatchBreakdown
from src.scoring.aggregator import combine_scores
from tests.test_scoring import TODAY, job, profile, work

TEXT = """Jane Doe
Skills: Python, FastAPI, Docker, AWS, Kafka
- Built payment APIs with FastAPI and PostgreSQL for 2M users
"""


def test_quote_is_verbatim_and_prefers_descriptive_line():
    q = find_quote(["FastAPI"], TEXT)
    assert q in TEXT
    assert q.startswith("Built payment APIs")


def test_long_line_is_windowed_but_still_verbatim():
    long = "word " * 200 + "Kubernetes " + "word " * 200
    q = find_quote(["Kubernetes"], long)
    assert q in long and "Kubernetes" in q and len(q) <= 240


def test_no_quote_when_term_absent():
    assert find_quote(["Terraform"], TEXT) is None


def test_explanation_evidence_gaps_questions():
    text = "Built APIs in Python at Acme\nAWS user"
    p = profile(["Python"], experience=[work("Dev", "2022-01", "2023-12", skills=["Python"])])
    j = job(must=["Python", "Kubernetes"], min_years_experience=5.0)
    ex = explain_candidate(j, p, text, MatchBreakdown(), today=TODAY)

    assert [e.requirement for e in ex.evidence] == ["Python"]
    assert all(e.quote in text for e in ex.evidence)
    assert any("Kubernetes" in g for g in ex.gaps)
    assert any("Relevant experience" in g for g in ex.gaps)
    assert "Kubernetes" in ex.interview_questions[0]   # must-have gap comes first
    assert 1 <= len(ex.interview_questions) <= 5
    assert "1 of 2 must-have" in ex.summary


def test_redact_pii():
    c = ContactInfo(full_name="Asha Patel", email="asha@x.com", phone="+91 98765 43210",
                    links=["github.com/asha-p"])
    out = redact_pii("Asha Patel\nasha@x.com | +91 98765 43210\ngithub.com/asha-p\nBuilt APIs", c)
    assert "Asha" not in out and "asha@" not in out and "98765" not in out and "github" not in out
    assert "Built APIs" in out


def test_csv_formula_injection_is_neutralised():
    assert csv_safe("=SUM(A1:A9)") == "'=SUM(A1:A9)"
    assert csv_safe("Candidate #A101") == "Candidate #A101"
    assert "'=cmd" in rows_to_csv([{"Candidate": "=cmd", "Score": 80.0}])


def test_weighted_contributions_add_up_to_total():
    w = ScoringWeights()
    b = MatchBreakdown(s_skills=100, s_semantic=50, s_lexical=0, s_experience=100, s_education=50)
    assert abs(sum(weighted_contributions(w, b).values()) - combine_scores(w, 100, 50, 0, 100, 50)) < 0.05

    b2 = b.model_copy(update={"semantic_available": False})
    c2 = weighted_contributions(w, b2)
    assert "Semantic" not in c2
    assert abs(sum(c2.values()) - combine_scores(w, 100, None, 0, 100, 50)) < 0.05


def test_screen_hides_identity_and_survives_embedding_failure():
    def broken(_texts):
        raise RuntimeError("down")

    p = profile(["Python"], experience=[work("Dev", "2020-01", "2023-12", skills=["Python"])])
    p.contact = ContactInfo(full_name="Asha Patel", email="asha@x.com")
    res = screen(job(must=["Python"]), "Python dev",
                 [ProcessedResume("asha.pdf", "h1", p, "Built APIs in Python")],
                 embed_fn=broken, today=TODAY)

    r = res.ranked[0]
    assert r.candidate_label == "Candidate #A101"
    assert r.profile.contact.email is None and r.profile.contact.full_name == "Candidate #A101"
    assert r.breakdown.semantic_available is False
    assert res.identities["Candidate #A101"].email == "asha@x.com"
    assert display_name(res, "Candidate #A101", blind=False) == "Asha Patel"
    assert display_name(res, "Candidate #A101", blind=True) == "Candidate #A101"
    assert res.explanations["Candidate #A101"].evidence[0].quote == "Built APIs in Python"
