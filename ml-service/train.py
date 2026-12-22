"""Rebuild recommender_artifacts.joblib from foods_features.csv.

    python train.py

Re-run this whenever foods_features.csv or text_utils.py changes. The CSV `id`s must match the
menu_items ids in Supabase, because the edge function discards any id it does not recognise.
"""
from pathlib import Path

import joblib
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer

from text_utils import analyze

BASE_DIR = Path(__file__).resolve().parent
CSV_PATH = BASE_DIR / "foods_features.csv"
ARTIFACT_PATH = BASE_DIR / "recommender_artifacts.joblib"
REQUIRED = ["id", "name", "restaurant", "cuisine", "category", "price", "rating", "time", "veg", "spicy", "tags", "available"]


def build_document(row: pd.Series) -> str:
    # The dish name is repeated so a name match outweighs a tag or cuisine match.
    name = str(row["name"])
    parts = [name, name, row["cuisine"], row["category"], row["tags"], row.get("description", "")]
    return " ".join(str(part) for part in parts if pd.notna(part))


def main() -> None:
    df = pd.read_csv(CSV_PATH)
    missing = [column for column in REQUIRED if column not in df.columns]
    if missing:
        raise SystemExit(f"{CSV_PATH.name} is missing columns: {missing}")
    if df["id"].duplicated().any():
        raise SystemExit("Duplicate ids in foods_features.csv")
    for column in ("veg", "spicy", "available"):
        df[column] = df[column].astype(bool)
    df["food_text"] = df.apply(build_document, axis=1)

    vectorizer = TfidfVectorizer(analyzer=analyze, sublinear_tf=True)
    food_matrix = vectorizer.fit_transform(df["food_text"])
    joblib.dump({"vectorizer": vectorizer, "food_matrix": food_matrix, "food_data": df, "version": 2}, ARTIFACT_PATH)
    print(f"Saved {ARTIFACT_PATH.name}: {food_matrix.shape[0]} foods, {food_matrix.shape[1]} terms")


if __name__ == "__main__":
    main()
