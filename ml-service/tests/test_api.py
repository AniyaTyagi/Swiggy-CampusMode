import pytest
from fastapi.testclient import TestClient

import app as appmod

H = {"x-api-key": "secret"}
BODY = {"query": "spicy dinner", "budget": 150}


@pytest.fixture(autouse=True)
def key(monkeypatch):
    monkeypatch.setenv("ML_API_KEY", "secret")


client = TestClient(appmod.app)


def test_health_and_root():
    assert client.get("/").status_code == 200
    assert client.get("/health").json() == {"status": "ok"}


def test_missing_server_key_is_503(monkeypatch):
    monkeypatch.delenv("ML_API_KEY")
    assert client.post("/recommend", json=BODY, headers=H).status_code == 503


@pytest.mark.parametrize("headers", [{}, {"x-api-key": "wrong"}, {"x-api-key": "secre"}, {"x-api-key": "secret2"}])
def test_bad_keys_are_401(headers):
    assert client.post("/recommend", json=BODY, headers=headers).status_code == 401


def test_non_ascii_key_is_401_not_500():
    assert client.post("/recommend", json=BODY, headers={"x-api-key": "séçret".encode("latin-1")}).status_code == 401


def test_valid_request_schema_and_budget():
    r = client.post("/recommend", json=BODY, headers=H)
    assert r.status_code == 200
    j = r.json()
    assert set(j) == {"count", "recommendations", "provider", "match_type"}
    assert j["count"] == len(j["recommendations"]) > 0
    assert all(x["price"] <= 150 and isinstance(x["id"], str) for x in j["recommendations"])
    assert j["match_type"] == "semantic"


def test_zero_match_is_200_with_empty_list():
    r = client.post("/recommend", json={"query": "sushi", "budget": 500}, headers=H)
    assert r.status_code == 200 and r.json()["count"] == 0 and r.json()["match_type"] == "semantic"


def test_time_only_prompt_returns_popular_within_limits():
    r = client.post("/recommend", json={"query": "hungry in 30 minutes", "budget": 150, "max_time": 30}, headers=H).json()
    assert r["count"] > 0 and r["match_type"] == "popular"
    assert all(x["time"] <= 30 and x["price"] <= 150 for x in r["recommendations"])


@pytest.mark.parametrize("body", [
    {"query": "", "budget": 100}, {"query": "a", "budget": 0}, {"query": "a", "budget": -5}, {"query": "a", "budget": 100, "top_n": 0},
    {"query": "a", "budget": 100, "top_n": 21}, {"query": "a", "budget": 100, "max_time": 0}, {"query": "x" * 501, "budget": 100},
    {"budget": 100}, {"query": "a", "budget": "abc"}, {"query": "a", "budget": 100001},
])
def test_validation_errors_are_422(body):
    assert client.post("/recommend", json=body, headers=H).status_code == 422
