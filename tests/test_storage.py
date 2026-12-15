from src.storage.cache import cache_get, cache_set, cached_embedder


def test_cache_roundtrip_and_overwrite(db):
    assert cache_get(db, "extraction", "k") is None
    cache_set(db, "extraction", "k", "v1")
    assert cache_get(db, "extraction", "k") == "v1"
    cache_set(db, "extraction", "k", "v2")
    assert cache_get(db, "extraction", "k") == "v2"


def make_fake():
    calls: list[list[str]] = []

    def fake(texts):
        calls.append(list(texts))
        return [[float(len(t)), 1.0] for t in texts]

    return fake, calls


def test_cached_embedder_only_embeds_new_texts(db):
    fake, calls = make_fake()
    embed = cached_embedder(db, fake, "m")
    assert embed(["aa", "bbb"]) == [[2.0, 1.0], [3.0, 1.0]]
    assert embed(["bbb", "aa", "c"]) == [[3.0, 1.0], [2.0, 1.0], [1.0, 1.0]]
    embed(["aa"])
    assert calls == [["aa", "bbb"], ["c"]]       # the third call never reached the API


def test_duplicate_texts_in_one_call_are_embedded_once(db):
    fake, calls = make_fake()
    assert cached_embedder(db, fake, "m")(["aa", "aa"]) == [[2.0, 1.0], [2.0, 1.0]]
    assert calls == [["aa"]]


def test_cache_is_separate_per_model(db):
    fake, calls = make_fake()
    cached_embedder(db, fake, "m1")(["aa"])
    cached_embedder(db, fake, "m2")(["aa"])
    assert len(calls) == 2
