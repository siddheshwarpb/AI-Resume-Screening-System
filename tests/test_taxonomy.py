import json

import pytest

from src.extraction.skill_taxonomy import SkillTaxonomy, get_taxonomy


def test_aliases_map_to_canonical():
    tx = get_taxonomy()
    for raw, canon in [
        ("k8s", "Kubernetes"),
        ("Postgres", "PostgreSQL"),
        ("TF", "TensorFlow"),
        ("Node JS", "Node.js"),
        ("C++", "C++"),
    ]:
        assert tx.normalize(raw).canonical == canon


def test_java_is_never_javascript():
    tx = get_taxonomy()
    assert tx.normalize("Java").canonical == "Java"
    assert tx.normalize("JavaScript").canonical == "JavaScript"


def test_fuzzy_catches_typos_but_unknowns_stay_unknown():
    tx = get_taxonomy()
    m = tx.normalize("Kubernetess")
    assert (m.canonical, m.method) == ("Kubernetes", "fuzzy")
    assert tx.normalize("Cobol") is None
    assert tx.normalize("") is None


def test_fuzzy_guards():
    tx = get_taxonomy()
    assert tx.normalize("Pyth") is None  # too short for fuzzy matching
    assert tx.normalize("tensorflow3") is None  # near-miss, but the version number differs


def test_parent_expansion():
    assert get_taxonomy().implied_skills({"FastAPI"}) == {"FastAPI", "Python", "REST APIs"}


def _write(tmp_path, skills):
    path = tmp_path / "taxonomy.json"
    path.write_text(json.dumps({"version": 1, "skills": skills}))
    return path


def test_duplicate_alias_is_rejected(tmp_path):
    path = _write(
        tmp_path,
        [
            {"canonical": "TensorFlow", "category": "ml", "aliases": ["tf"], "parents": []},
            {"canonical": "Terraform", "category": "devops", "aliases": ["tf"], "parents": []},
        ],
    )
    with pytest.raises(ValueError, match="tf"):
        SkillTaxonomy(path)


def test_unknown_parent_is_rejected(tmp_path):
    path = _write(tmp_path, [{"canonical": "A", "category": "x", "aliases": [], "parents": ["Nope"]}])
    with pytest.raises(ValueError, match="unknown parent"):
        SkillTaxonomy(path)


def test_parent_cycle_does_not_loop_forever(tmp_path):
    path = _write(
        tmp_path,
        [
            {"canonical": "A", "category": "x", "aliases": [], "parents": ["B"]},
            {"canonical": "B", "category": "x", "aliases": [], "parents": ["A"]},
        ],
    )
    assert SkillTaxonomy(path).implied_skills({"A"}) == {"A", "B"}
