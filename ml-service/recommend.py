from pathlib import Path

import joblib
import pandas as pd
from sklearn.metrics.pairwise import cosine_similarity

import text_utils  # noqa: F401  (must be importable: the vectorizer pickles text_utils.analyze)
from text_utils import analyze, parse_query

BASE_DIR = Path(__file__).resolve().parent
artifacts = joblib.load(BASE_DIR / "recommender_artifacts.joblib")
vectorizer = artifacts["vectorizer"]
food_matrix = artifacts["food_matrix"]
df = artifacts["food_data"]

OUTPUT_COLUMNS = ["id", "name", "price", "rating", "time", "veg", "similarity_score", "match_type"]
W_SIMILARITY, W_RATING, W_PRICE_FIT = 0.75, 0.15, 0.10


def recommend_foods(query, budget, vegetarian_only=False, spicy_only=False, max_time=None, top_n=5):
    """Rank available foods for a free-text craving.

    Diet / spice / time words inside `query` ("non veg", "not spicy", "in 30 minutes") are applied as
    filters, never as search words. Explicit arguments win over what the text says.

    match_type: "semantic"  - at least one dish word matched; only matching foods are returned
                "popular"   - the text had no dish words ("I am very hungry"); ranked by rating / price fit
    A query with dish words that match nothing (e.g. "coffee") returns an empty frame instead of random foods.
    """
    flags = parse_query(query)
    veg_only = bool(vegetarian_only) or flags["veg_only"]
    non_veg_only = flags["non_veg_only"] and not vegetarian_only
    spicy = bool(spicy_only) or flags["spicy_only"]
    avoid_spicy = flags["avoid_spicy"] and not spicy_only
    limit_time = max_time if max_time is not None else flags["max_time"]
    if flags["budget"] is not None:
        budget = min(float(budget), flags["budget"])  # "under 60" in the text can only tighten the budget

    results = df.copy()
    tokens = analyze(flags["clean_query"])
    if tokens:
        results["similarity_score"] = cosine_similarity(vectorizer.transform([flags["clean_query"]]), food_matrix).flatten()
        match_type = "semantic"
    else:
        results["similarity_score"] = 0.0
        match_type = "popular"

    mask = results["available"] & (results["price"] <= budget)
    if veg_only:
        mask &= results["veg"]
    if non_veg_only:
        mask &= ~results["veg"]
    if spicy:
        mask &= results["spicy"]
    if avoid_spicy:
        mask &= ~results["spicy"]
    if limit_time is not None:
        mask &= results["time"] <= limit_time
    if match_type == "semantic":
        mask &= results["similarity_score"] > 0
    else:
        # No dish words ("I am hungry"): recommend meals, not drinks or desserts.
        mask &= ~results["tags"].str.contains("beverage|dessert", regex=True)
    results = results[mask].copy()
    if results.empty:
        empty = results.reindex(columns=OUTPUT_COLUMNS).assign(match_type=match_type)
        empty.attrs["match_type"] = match_type
        return empty

    price_fit = (1 - results["price"] / float(budget)).clip(lower=0, upper=1)
    results["match_type"] = match_type
    results["score"] = W_SIMILARITY * results["similarity_score"] + W_RATING * results["rating"] / 5 + W_PRICE_FIT * price_fit
    if match_type == "popular":
        results["score"] = 0.6 * results["rating"] / 5 + 0.4 * price_fit
    sort_keys = ["score", "price", "name"]
    ascending = [False, True, True]
    if match_type == "popular" and flags["cheap"]:
        sort_keys, ascending = ["price", "score", "name"], [True, False, True]
    results = results.sort_values(sort_keys, ascending=ascending, kind="mergesort")
    top = results[OUTPUT_COLUMNS].head(top_n)
    top.attrs["match_type"] = match_type
    return top
