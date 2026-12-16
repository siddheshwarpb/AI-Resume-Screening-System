"""Recruiter workspace. UI only: all logic lives in src/."""

import math

import pandas as pd
import streamlit as st

from src.extraction.jd_extractor import extract_job_requirements
from src.extraction.structured_llm import _setting
from src.pipeline import (
    STATUS_OPTIONS,
    display_name,
    extract_all,
    hiring_summary_md,
    ingest_files,
    leaderboard_rows,
    parse_skill_lines,
    rows_to_csv,
    screen,
    weighted_contributions,
)
from src.schemas.job import KnockoutRule, KnockoutType, ScoringWeights, SeniorityLevel
from src.schemas.resume import DegreeLevel
from src.schemas.scoring import FitTier

st.set_page_config(page_title="AI Resume Screening", page_icon="📄", layout="wide")
st.title("AI Resume Screening")

# ---------------------------------------------------------------- startup check (fail fast)
try:
    _setting("GOOGLE_API_KEY")
except Exception:
    st.error("GOOGLE_API_KEY is missing or the configuration is invalid. Add it to your .env file and restart the app.")
    st.stop()

# ---------------------------------------------------------------- session state
ss = st.session_state
for key, default in {
    "job": None,
    "job_version": 0,
    "jd_text": "",
    "jd_input": "",
    "profile_cache": {},
    "processed": [],
    "result": None,
    "statuses": {},
    "report": None,
}.items():
    ss.setdefault(key, default)

blind = st.sidebar.checkbox(
    "Blind Screening Mode",
    help="Hides names, contact details, filenames and graduation years. Scoring never sees "
    "them either way. Institutions, employers and dates of employment are not masked.",
)
st.sidebar.caption("Scores come from code, not from the LLM, so the same inputs always give the same scores.")


def name_of(label: str) -> str:
    return display_name(ss.result, label, blind)


tab_job, tab_upload, tab_board, tab_detail, tab_compare = st.tabs(
    ["1 · Job setup", "2 · Upload & screen", "3 · Leaderboard", "4 · Candidate detail", "5 · Compare & export"]
)

# ================================================================ 1. job setup
with tab_job:
    jd_file = st.file_uploader("Upload a job description (.txt) or paste it below", type=["txt"], key="jd_file")
    if jd_file and ss.get("_jd_file_name") != jd_file.name:
        ss["jd_input"] = jd_file.getvalue().decode("utf-8", errors="ignore")
        ss["_jd_file_name"] = jd_file.name
    jd_text = st.text_area("Job description", key="jd_input", height=220)

    if st.button("Parse job description", type="primary"):
        if not jd_text.strip():
            st.warning("Please paste a job description first.")
        else:
            with st.spinner("Reading the job description…"):
                try:
                    ss.job = extract_job_requirements(jd_text)
                    ss.jd_text = jd_text
                    ss.job_version += 1
                except Exception as exc:
                    st.error(
                        f"Could not parse the job description ({type(exc).__name__}). "
                        "Check your API key and connection, then try again."
                    )

    if ss.job:
        base, v = ss.job, ss.job_version
        st.divider()
        st.subheader("Review and edit the parsed requirements")

        c1, c2, c3, c4 = st.columns(4)
        role = c1.text_input("Role title", base.role_title, key=f"role_{v}")
        levels = list(SeniorityLevel)
        seniority = c2.selectbox(
            "Seniority", levels, index=levels.index(base.seniority_level), format_func=lambda s: s.value, key=f"sen_{v}"
        )
        min_years = c3.number_input(
            "Min. relevant years (0 = none)", 0.0, 40.0, float(base.min_years_experience or 0), step=0.5, key=f"yrs_{v}"
        )
        degrees = [None, *DegreeLevel]
        education = c4.selectbox(
            "Required education",
            degrees,
            index=degrees.index(base.required_education),
            format_func=lambda d: "None" if d is None else d.value,
            key=f"edu_{v}",
        )

        s1, s2 = st.columns(2)
        must_txt = s1.text_area(
            "Must-have skills (one per line)",
            "\n".join(r.name for r in base.must_have_skills),
            height=170,
            key=f"must_{v}",
        )
        nice_txt = s2.text_area(
            "Nice-to-have skills (one per line)",
            "\n".join(r.name for r in base.nice_to_have_skills),
            height=170,
            key=f"nice_{v}",
        )
        must, nice = parse_skill_lines(must_txt, nice_txt)
        unknown = [r.name for r in (*must, *nice) if r.canonical_name is None]
        if unknown:
            st.caption("Not in the skill taxonomy (matched by exact wording only): " + ", ".join(unknown))

        st.subheader("Scoring weights")
        st.caption("Drag freely: the five weights are automatically scaled to add up to 100%.")
        names = ["Skills", "Semantic similarity", "Keyword match", "Experience", "Education"]
        cols = st.columns(5)
        raw = [
            cols[i].slider(names[i], 0, 100, int(round(getattr(base.weights, f"w{i + 1}") * 100)), key=f"w{i + 1}_{v}")
            for i in range(5)
        ]
        if sum(raw) == 0:
            st.warning("All weights are 0, so the defaults are being used.")
            weights = ScoringWeights()
        else:
            weights = ScoringWeights(**{f"w{i + 1}": raw[i] / sum(raw) for i in range(5)})
            st.caption(
                "Effective weights: "
                + " · ".join(
                    f"{n} {w * 100:.0f}%"
                    for n, w in zip(names, [weights.w1, weights.w2, weights.w3, weights.w4, weights.w5])
                )
            )

        st.subheader("Knockout rules")
        st.caption(
            "A candidate who fails a rule is not hidden. They are flagged 'Disqualified / Review' "
            "with the reason, so a human decides."
        )
        k1, k2, k3 = st.columns(3)
        ko_years = k1.checkbox(
            "Flag candidates below the minimum years (uses total years)", disabled=not min_years, key=f"kyrs_{v}"
        )
        ko_skills = k2.multiselect("Mandatory skills", [r.canonical_name or r.name for r in must], key=f"kskill_{v}")
        ko_degree = k3.checkbox(
            "Flag candidates below the required degree", disabled=education is None, key=f"kdeg_{v}"
        )

        rules = []
        if ko_years and min_years:
            rules.append(
                KnockoutRule(
                    rule_type=KnockoutType.MIN_YEARS,
                    value=f"{min_years:g}",
                    description="Minimum total years of experience",
                )
            )
        rules += [
            KnockoutRule(rule_type=KnockoutType.REQUIRED_SKILL, value=s, description=f"Must have {s}")
            for s in ko_skills
        ]
        if ko_degree and education:
            rules.append(
                KnockoutRule(
                    rule_type=KnockoutType.REQUIRED_DEGREE, value=education.value, description="Minimum degree"
                )
            )

            ss.job = base.model_copy(
                update=dict(
                    role_title=role.strip() or base.role_title,
                    seniority_level=seniority,
                    min_years_experience=min_years or None,
                    required_education=education,
                    must_have_skills=must,
                    nice_to_have_skills=nice,
                    weights=weights,
                    knockout_rules=rules,
                )
            )


# ================================================================ 2. upload & screen
def run_screening(uploads):
    progress = st.progress(0.0, text="Reading files…")
    try:
        ingested = ingest_files([(f.name, f.getvalue()) for f in uploads])
    except Exception as exc:
        progress.empty()
        st.error(f"Could not read the uploaded files: {exc}")
        return

    ok = [f for f in ingested if f.status == "success"]
    duplicates = [f for f in ingested if f.status == "duplicate"]
    failed = [(f.filename, f.reason) for f in ingested if f.status == "failed"]

    def on_progress(done, total, _name):
        progress.progress(done / total, text=f"Extracting resumes… {done}/{total}")

    failed += extract_all(ok, ss.profile_cache, on_progress)
    processed = [ss.profile_cache[f.sha256] for f in ok if f.sha256 in ss.profile_cache]
    if not processed:
        progress.empty()
        st.error("No readable resumes were found.")
        ss.report = {"files": len(ingested), "processed": 0, "duplicates": len(duplicates), "failed": failed}
        return

    progress.progress(1.0, text="Scoring…")
    ss.processed = processed
    ss.result = screen(ss.job, ss.jd_text, processed)
    ss.statuses = {}
    ss.report = {"files": len(ingested), "processed": len(processed), "duplicates": len(duplicates), "failed": failed}
    progress.empty()


with tab_upload:
    if not ss.job:
        st.info("Parse a job description in step 1 first.")
    uploads = st.file_uploader(
        "Resumes (PDF, DOCX, TXT or ZIP)", type=["pdf", "docx", "txt", "zip"], accept_multiple_files=True
    )
    if st.button("Screen candidates", type="primary", disabled=not (uploads and ss.job)):
        run_screening(uploads)

    if ss.report:
        r = ss.report
        m1, m2, m3, m4 = st.columns(4)
        m1.metric("Files found", r["files"])
        m2.metric("Screened", r["processed"])
        m3.metric("Duplicates skipped", r["duplicates"])
        m4.metric("Unreadable", len(r["failed"]))
        if r["failed"]:
            with st.expander("Files that could not be processed"):
                st.text("\n".join(f"{name}: {why}" for name, why in r["failed"]))
        if r["processed"]:
            st.success("Done. Open the Leaderboard tab.")

# ================================================================ 3. leaderboard
with tab_board:
    if not ss.result:
        st.info("Screen some candidates in step 2 first.")
    else:
        if ss.result.job != ss.job:
            st.info("Job settings changed since the last scoring. Click Re-score to apply them.")
        if st.button("Re-score with current job settings"):
            with st.spinner("Scoring…"):
                ss.result = screen(ss.job, ss.jd_text, ss.processed)
            st.rerun()

        df = pd.DataFrame(leaderboard_rows(ss.result, ss.statuses, blind))
        matched = {r.candidate_label: set(r.breakdown.matched_skills) for r in ss.result.ranked}

        f1, f2, f3, f4 = st.columns(4)
        min_score = f1.slider("Minimum score", 0, 100, 0)
        tiers = f2.multiselect("Fit tier", [t.value for t in FitTier])
        status_f = f3.multiselect("Status", STATUS_OPTIONS)
        ymax = float(max(1, math.ceil(df["Years"].max())))
        years = f4.slider("Years of experience", 0.0, ymax, (0.0, ymax), step=0.5)
        need = st.multiselect(
            "Must include these skills", [r.canonical_name or r.name for r in ss.result.job.must_have_skills]
        )

        mask = (df["Score"] >= min_score) & df["Years"].between(*years)
        if tiers:
            mask &= df["Tier"].isin(tiers)
        if status_f:
            mask &= df["Status"].isin(status_f)
        if need:
            mask &= df["ID"].map(lambda i: set(need) <= matched[i])
        view = df[mask]

        sig = f"{min_score}|{tiers}|{status_f}|{years}|{need}|{blind}"
        edited = st.data_editor(
            view,
            hide_index=True,
            use_container_width=True,
            key=f"board_{abs(hash(sig))}",
            disabled=[c for c in view.columns if c != "Status"],
            column_config={
                "Status": st.column_config.SelectboxColumn("Status", options=STATUS_OPTIONS, required=True),
                "Score": st.column_config.ProgressColumn("Score", min_value=0, max_value=100, format="%.1f"),
            },
        )
        for _, row in edited.iterrows():
            ss.statuses[row["ID"]] = row["Status"]
        st.caption(
            f"Showing {len(view)} of {len(df)} candidates. "
            "Semantic is blank when the embedding service was unavailable."
        )

# ================================================================ 4. candidate detail
with tab_detail:
    if not ss.result:
        st.info("Screen some candidates in step 2 first.")
    else:
        rank_of = {r.candidate_label: r.rank for r in ss.result.ranked}
        label = st.selectbox("Candidate", list(rank_of), format_func=lambda lbl: f"#{rank_of[lbl]}  {name_of(lbl)}")
        cand = next(r for r in ss.result.ranked if r.candidate_label == label)
        ex = ss.result.explanations[label]
        b = cand.breakdown

        m1, m2, m3, m4 = st.columns(4)
        m1.metric("Total score", f"{cand.total_score:.1f}")
        m2.metric("Fit tier", cand.fit_tier.value)
        m3.metric("Total experience", f"{cand.profile.total_experience_years:g} yrs")
        m4.metric("Status", ss.statuses.get(label, "New"))
        st.write(ex.summary)

        if blind:
            st.caption("Contact details are hidden (Blind Screening Mode).")
        else:
            c = ss.result.identities[label]
            lines = [x for x in [c.email, c.phone, c.location, *c.links] if x]
            st.text("\n".join(lines) if lines else "No contact details found.")

        if b.knockout_flags:
            st.warning("Flagged for review: " + "; ".join(b.knockout_flags))

        left, right = st.columns(2)
        with left:
            st.subheader("Where the score comes from")
            contrib = weighted_contributions(ss.result.job.weights, b)
            st.bar_chart(pd.Series(contrib, name="Points"))
            st.caption(
                "Points each signal added to the total score."
                + (
                    ""
                    if b.semantic_available
                    else " Semantic similarity was unavailable, so the other weights were rescaled."
                )
            )
        with right:
            st.subheader("Gaps")
            st.text("\n".join(f"• {g}" for g in ex.gaps) if ex.gaps else "No gaps found.")
            st.subheader("Suggested interview questions")
            st.text(
                "\n\n".join(f"{i}. {q}" for i, q in enumerate(ex.interview_questions, 1))
                if ex.interview_questions
                else "None. Every requirement is evidenced."
            )

        st.subheader("Evidence from the resume")
        if not ex.evidence:
            st.caption("No matching quotes found.")
        for e in ex.evidence:
            st.markdown(f"**{e.requirement}**")
            st.text(f"“{e.quote}”")  # st.text, not markdown: resume text must never render as HTML/links

# ================================================================ 5. compare & export
with tab_compare:
    if not ss.result:
        st.info("Screen some candidates in step 2 first.")
    else:
        labels = [r.candidate_label for r in ss.result.ranked]
        picks = st.multiselect("Pick 2–3 candidates to compare", labels, max_selections=3, format_func=name_of)
        if len(picks) >= 2:
            for col, lab in zip(st.columns(len(picks)), picks):
                cand = next(r for r in ss.result.ranked if r.candidate_label == lab)
                b = cand.breakdown
                with col:
                    st.subheader(name_of(lab))
                    st.metric("Score", f"{cand.total_score:.1f}")
                    st.text(
                        f"Tier: {cand.fit_tier.value}\n"
                        f"Skills: {b.s_skills:.0f}\n"
                        f"Semantic: {b.s_semantic:.0f}" + ("" if b.semantic_available else " (n/a)") + "\n"
                        f"Keywords: {b.s_lexical:.0f}\n"
                        f"Experience: {b.s_experience:.0f}\n"
                        f"Education: {b.s_education:.0f}\n"
                        f"Years: {cand.profile.total_experience_years:g}"
                    )
                    st.text("Matched: " + (", ".join(b.matched_skills) or "none"))
                    st.text("Missing: " + (", ".join(b.missing_skills) or "none"))
                    if b.knockout_flags:
                        st.warning("; ".join(b.knockout_flags))

        st.divider()
        st.subheader("Export")
        st.caption("Exports respect Blind Screening Mode.")
        rows = leaderboard_rows(ss.result, ss.statuses, blind)
        e1, e2 = st.columns(2)
        e1.download_button("Download leaderboard (CSV)", rows_to_csv(rows), "screening_results.csv", "text/csv")
        e2.download_button(
            "Download hiring summary (Markdown)",
            hiring_summary_md(ss.result, ss.statuses, blind),
            "hiring_summary.md",
            "text/markdown",
            help="Includes candidates whose status is Shortlisted.",
        )
