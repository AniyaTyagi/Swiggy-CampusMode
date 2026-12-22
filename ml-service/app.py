import json
import os
import secrets

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from recommend import recommend_foods

app = FastAPI(title="Campus Mode Food Recommendation API", description="TF-IDF and cosine-similarity food recommendations", version="2.0")


class RecommendationRequest(BaseModel):
    query: str = Field(min_length=1, max_length=500)
    budget: float = Field(gt=0, le=100000)
    vegetarian_only: bool = False
    spicy_only: bool = False
    max_time: int | None = Field(default=None, gt=0, le=240)
    top_n: int = Field(default=5, ge=1, le=20)


@app.get("/")
def home():
    return {"message": "Campus Mode Recommendation API is running!"}


@app.get("/health")
def health():
    return {"status": "ok"}


def _authorize(x_api_key: str | None) -> None:
    expected_key = os.environ.get("ML_API_KEY")
    if not expected_key:
        raise HTTPException(status_code=503, detail="ML API key is not configured")
    # Compare bytes: compare_digest raises TypeError (HTTP 500) for non-ASCII str input.
    if not x_api_key or not secrets.compare_digest(x_api_key.encode("utf-8"), expected_key.encode("utf-8")):
        raise HTTPException(status_code=401, detail="Unauthorized")


@app.post("/recommend")
def get_recommendations(
    request: RecommendationRequest,
    x_api_key: str | None = Header(default=None),
):
    _authorize(x_api_key)
    results = recommend_foods(
        query=request.query,
        budget=request.budget,
        vegetarian_only=request.vegetarian_only,
        spicy_only=request.spicy_only,
        max_time=request.max_time,
        top_n=request.top_n,
    )
    match_type = results.attrs.get("match_type")
    recommendations = json.loads(results.drop(columns=["match_type"]).to_json(orient="records"))
    return {"count": len(recommendations), "recommendations": recommendations, "provider": "campus-mode-tfidf", "match_type": match_type}
