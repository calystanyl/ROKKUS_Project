"""Unit tests untuk keamanan deployment production pada modul ML (ai/ml)."""

import importlib
from fastapi.testclient import TestClient

from src import api as ml_api


client = TestClient(ml_api.app)


def _sample_predict_payload() -> dict:
    return {
        "items": [
            {
                "id_barang": 1,
                "nama_barang": "Roti Kukus",
                "kategori": "Roti Manis",
                "rasa": "Cokelat",
                "stok_akhir": 2,
                "batas_minimum": 5,
                "total_masuk": 5,
                "total_keluar": 3,
                "avg_keluar_7h": 1.0,
                "total_masuk_7h": 10,
                "total_keluar_7h": 7,
            }
        ]
    }


class TestMLDeploymentSecurity:
    """Menguji internal API authentication, Swagger disabled, dan model loading."""

    def test_ml_health_accessible_without_token(self, monkeypatch):
        monkeypatch.setenv("ENVIRONMENT", "production")
        monkeypatch.setenv("INTERNAL_API_KEY", "ml-secret-123")

        resp = client.get("/ml/health")
        assert resp.status_code != 401
        assert resp.json()["model_ready"] is True

    def test_ml_production_missing_and_invalid_token_returns_401(self, monkeypatch):
        monkeypatch.setenv("ENVIRONMENT", "production")
        monkeypatch.setenv("INTERNAL_API_KEY", "ml-secret-123")

        resp_missing = client.post("/ml/predict-status", json=_sample_predict_payload())
        assert resp_missing.status_code == 401

        resp_invalid = client.post(
            "/ml/predict-status",
            json=_sample_predict_payload(),
            headers={"X-Internal-API-Key": "wrong-token"},
        )
        assert resp_invalid.status_code == 401

    def test_ml_production_valid_token_succeeds(self, monkeypatch):
        monkeypatch.setenv("ENVIRONMENT", "production")
        monkeypatch.setenv("INTERNAL_API_KEY", "ml-secret-123")

        resp = client.post(
            "/ml/predict-status",
            json=_sample_predict_payload(),
            headers={"X-Internal-API-Key": "ml-secret-123"},
        )
        assert resp.status_code != 401

    def test_ml_production_without_internal_api_key_returns_503(self, monkeypatch):
        monkeypatch.setenv("ENVIRONMENT", "production")
        monkeypatch.delenv("INTERNAL_API_KEY", raising=False)

        resp = client.post("/ml/forecast-stock", json={"items": [], "horizon_days": 7})
        assert resp.status_code == 503

    def test_ml_development_compatibility_without_token(self, monkeypatch):
        monkeypatch.setenv("ENVIRONMENT", "development")
        monkeypatch.delenv("INTERNAL_API_KEY", raising=False)

        resp = client.post("/ml/predict-status", json=_sample_predict_payload())
        assert resp.status_code != 401

    def test_ml_production_disables_swagger_and_openapi(self, monkeypatch):
        monkeypatch.setenv("ENVIRONMENT", "production")
        reloaded = importlib.reload(ml_api)
        try:
            prod_client = TestClient(reloaded.app)
            assert prod_client.get("/ml/docs").status_code == 404
            assert prod_client.get("/ml/redoc").status_code == 404
            assert prod_client.get("/openapi.json").status_code == 404
        finally:
            monkeypatch.setenv("ENVIRONMENT", "development")
            importlib.reload(ml_api)
