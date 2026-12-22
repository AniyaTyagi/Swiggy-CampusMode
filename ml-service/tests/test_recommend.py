import pytest

from recommend import df, recommend_foods
from text_utils import analyze, parse_query, stem


def names(**kwargs):
    kwargs.setdefault("top_n", 20)
    return list(recommend_foods(**kwargs).name)


def test_artifact_matches_csv_ids():
    import pandas as pd
    csv = pd.read_csv("foods_features.csv")
    assert list(csv.id) == list(df.id)


@pytest.mark.parametrize("budget", [60, 90, 120, 200, 1000])
def test_budget_is_a_hard_limit(budget):
    assert (recommend_foods("paneer", budget, top_n=20).price <= budget).all()


def test_too_small_budget_returns_nothing():
    assert recommend_foods("food", 1).empty


def test_diet_filters_from_arguments_and_text():
    assert recommend_foods("chicken", 500, vegetarian_only=True).empty
    assert recommend_foods("biryani", 500, vegetarian_only=True).veg.all()
    non_veg = recommend_foods("non veg", 500, top_n=20)
    assert len(non_veg) > 0 and (~non_veg.veg).all()  # "non veg" must NOT return veg dishes
    assert (~recommend_foods("not veg dinner", 500, top_n=20).veg).all()
    assert recommend_foods("veg", 500, top_n=20).veg.all()


def test_spice_filters_from_text():
    spicy = recommend_foods("spicy", 500, top_n=20)
    assert len(spicy) > 0 and set(spicy.id) <= set(df[df.spicy].id)
    mild = recommend_foods("not spicy", 500, top_n=20)
    assert len(mild) > 0 and not set(mild.id) & set(df[df.spicy].id)
    assert not set(recommend_foods("mild", 500, top_n=20).id) & set(df[df.spicy].id)


def test_time_filter_from_argument_and_text():
    assert (recommend_foods("food snack", 500, max_time=20, top_n=20).time <= 20).all()
    assert (recommend_foods("snacks in 20 minutes", 500, top_n=20).time <= 20).all()


def test_time_words_never_become_a_budget_or_search_term():
    r = recommend_foods("hungry in 30 minutes", 150, top_n=20)
    assert len(r) > 0 and (r.time <= 30).all() and (r.price <= 150).all()
    assert (r.match_type == "popular").all()


def test_zero_match_returns_nothing_not_random_dishes():
    for query in ("sushi", "xyzzy qwerty", "sushi pizza", "burger"):
        assert recommend_foods(query, 1000).empty, query
    

def test_results_always_have_positive_similarity_when_semantic():
    r = recommend_foods("paneer roll", 1000, top_n=20)
    assert len(r) > 0 and (r.similarity_score > 0).all() and (r.match_type == "semantic").all()


@pytest.mark.parametrize("query,expected", [
    ("paneer", "paneer"), ("rajma", "rajma"), ("biryani", "biryani"), ("chicken biryani", "chicken dum biryani"),
    ("quick bite", "maggi"), ("high protein", "chicken"),
])
def test_top_result_is_relevant(query, expected):
    assert expected in recommend_foods(query, 1000, top_n=1).iloc[0]["name"].lower()


def test_stemming_makes_singular_and_plural_equal():
    a = recommend_foods("snack", 1000, top_n=20)
    b = recommend_foods("snacks", 1000, top_n=20)
    assert len(a) > 0 and list(a.id) == list(b.id)
    assert stem("rolls") == stem("roll") and stem("fries") == "fry"
    assert list(recommend_foods("noodles", 1000).id) == list(recommend_foods("noodle", 1000).id)


def test_hinglish_synonyms():
    assert set(recommend_foods("teekha", 1000, top_n=20).id) <= set(df[df.spicy].id)
    assert len(recommend_foods("teekha khana", 1000)) > 0


def test_cheap_intent_sorts_by_price_when_no_dish_words():
    r = recommend_foods("something cheap", 300, top_n=5)
    assert list(r.price) == sorted(r.price)


def test_ranking_is_sorted_and_deterministic():
    first = recommend_foods("spicy dinner", 500, top_n=20)
    second = recommend_foods("spicy dinner", 500, top_n=20)
    assert list(first.id) == list(second.id)


def test_top_n_and_ties_are_stable():
    assert len(recommend_foods("paneer", 500, top_n=2)) == 2
    tie = recommend_foods("hungry", 500, top_n=22)
    assert list(tie.id) == list(recommend_foods("hungry", 500, top_n=22).id)


def test_explicit_arguments_win_over_text():
    # caller explicitly asks for spicy_only; "not spicy" in the text must not override it
    r = recommend_foods("not spicy", 500, spicy_only=True, top_n=20)
    assert r.empty or set(r.id) <= set(df[df.spicy].id)


def test_parse_query_extracts_flags():
    p = parse_query("I want non veg, not spicy, within 25 min under ₹200")
    assert p["non_veg_only"] and p["avoid_spicy"] and p["max_time"] == 25 and "200" not in p["clean_query"]
    assert parse_query("1 hour")["max_time"] == 60
    assert analyze("Hungry in 30 minutes") == []


@pytest.mark.parametrize("query,expected", [
    ("coffee", "cold coffee"), ("chai", "chai"), ("tea", "chai"), ("lassi", "mango lassi"), ("brownie", "brownie"),
    ("halwa", "gajar halwa"), ("shake", "oreo shake"), ("jalebi", "jalebi"), ("gulab jamun", "gulab jamun"),
    ("chocolate", "chocolate"), ("ice cream", "ice cream"), ("lime soda", "lime soda"),
])
def test_desserts_and_drinks_are_recommended(query, expected):
    top = recommend_foods(query, 500, top_n=1)
    assert len(top) == 1 and expected in top.iloc[0]["name"].lower()


def test_sweet_and_dessert_return_only_sweet_items():
    for query in ("something sweet", "dessert", "mithai", "meetha"):
        r = recommend_foods(query, 150, top_n=20)
        assert len(r) >= 3, query
        tags = df.set_index("id").loc[r.id, "tags"]
        assert tags.str.contains("sweet").all(), query


def test_cold_drinks_and_beverages():
    r = recommend_foods("cold drinks", 200, top_n=20)
    assert len(r) > 0 and df.set_index("id").loc[r.id, "tags"].str.contains("beverage").any()
    r = recommend_foods("something to drink under 60", 500, top_n=20)
    assert (r.price <= 60).all() and len(r) > 0


def test_budget_still_respected_for_new_items():
    assert recommend_foods("coffee", 90).empty
    assert recommend_foods("brownie", 100).empty
    assert len(recommend_foods("brownie", 130)) == 1


def test_catalog_has_32_unique_ids():
    assert len(df) == 32 and df.id.is_unique


def test_budget_written_in_text_can_only_tighten_the_budget():
    assert (recommend_foods("something to drink under 60", 500, top_n=20).price <= 60).all()
    assert (recommend_foods("snacks under 1000", 100, top_n=20).price <= 100).all()
    assert parse_query("under ₹60")["budget"] == 60


def test_no_dish_words_recommends_meals_not_drinks_or_desserts():
    r = recommend_foods("hungry in 30 minutes", 150, top_n=20)
    tags = df.set_index("id").loc[r.id, "tags"]
    assert len(r) > 0 and not tags.str.contains("beverage|dessert").any()
    cheap = recommend_foods("something cheap", 300, top_n=1)
    assert cheap.iloc[0]["name"] == "Mumbai Vada Pav"


def test_chai_returns_only_chai():
    assert sorted(recommend_foods("chai", 500, top_n=20).name) == ["Cutting Chai", "Kulhad Masala Chai"]
