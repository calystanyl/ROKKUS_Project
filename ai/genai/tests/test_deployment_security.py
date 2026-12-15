"""Unit tests untuk keamanan deployment production, internal auth, CORS, dan feature flags."""

from unittest.mock import patch
from fastapi.testclient import TestClient

from src.main import app
from src.core import security
from src.api.v1.endpoints.chat import get_assistant_service


client = TestClient(app)


class TestDeploymentSecurity:
    """Menguji internal API authentication, CORS, WhatsApp flag, dan proteksi production."""

    def test_health_check_accessible_without_token(self, monkeypatch):
        """GET /api/v1/health tetap dapat diakses tanpa token dan tidak membocorkan secret."""
        monkeypatch.setattr(security.settings, "ENVIRONMENT", "production")
        monkeypatch.setattr(security.settings, "INTERNAL_API_KEY", "super-secret-token")

        resp = client.get("/api/v1/health")
        assert resp.status_code == 200
        body = resp.json()
        assert "status" in body
        assert "super-secret-token" not in resp.text

    def test_production_auth_missing_and_invalid_token_returns_401(self, monkeypatch):
        """Pada production, request tanpa token atau token salah mengembalikan HTTP 401."""
        monkeypatch.setattr(security.settings, "ENVIRONMENT", "production")
        monkeypatch.setattr(security.settings, "INTERNAL_API_KEY", "valid-secret-123")

        payload = {
            "message": "cek stok",
            "inventory_items": [
                {"item_id": "1", "name": "Roti Kukus", "current_stock": 10, "minimum_stock": 5, "unit": "pcs"}
            ],
        }

        resp_missing = client.post("/api/v1/assistant/chat", json=payload)
        assert resp_missing.status_code == 401

        resp_invalid = client.post(
            "/api/v1/assistant/chat",
            json=payload,
            headers={"X-Internal-API-Key": "wrong-token"},
        )
        assert resp_invalid.status_code == 401

    def test_production_auth_valid_token_succeeds(self, monkeypatch):
        """Pada production, token valid pada X-Internal-API-Key mengizinkan akses."""
        monkeypatch.setattr(security.settings, "ENVIRONMENT", "production")
        monkeypatch.setattr(security.settings, "INTERNAL_API_KEY", "valid-secret-123")

        payload = {
            "message": "cek stok",
            "inventory_items": [
                {"item_id": "1", "name": "Roti Kukus", "current_stock": 10, "minimum_stock": 5, "unit": "pcs"}
            ],
        }
        resp = client.post(
            "/api/v1/assistant/chat",
            json=payload,
            headers={"X-Internal-API-Key": "valid-secret-123"},
        )
        assert resp.status_code == 200

    def test_production_without_internal_api_key_returns_503(self, monkeypatch):
        """Pada production, jika INTERNAL_API_KEY tidak diset, akses ditolak dengan HTTP 503."""
        monkeypatch.setattr(security.settings, "ENVIRONMENT", "production")
        monkeypatch.setattr(security.settings, "INTERNAL_API_KEY", None)

        resp = client.post("/api/v1/summary/actual", json={})
        assert resp.status_code == 503

    def test_development_compatibility_without_token(self, monkeypatch):
        """Pada development tanpa INTERNAL_API_KEY, endpoint tetap dapat diakses untuk uji lokal."""
        monkeypatch.setattr(security.settings, "ENVIRONMENT", "development")
        monkeypatch.setattr(security.settings, "INTERNAL_API_KEY", None)

        resp = client.post(
            "/api/v1/assistant/chat",
            json={"message": "cek stok"},
        )
        assert resp.status_code == 200

    def test_production_cors_excludes_wildcard(self, monkeypatch):
        """Pada production, get_allowed_origins tidak mengizinkan wildcard '*'."""
        monkeypatch.setattr(security.settings, "ENVIRONMENT", "production")
        monkeypatch.setattr(security.settings, "ALLOWED_ORIGINS", "*, https://app.rokkus.id")

        origins = security.get_allowed_origins()
        assert "*" not in origins
        assert origins == ["https://app.rokkus.id"]

    def test_whatsapp_disabled_in_production_returns_403(self, monkeypatch):
        """Endpoint WhatsApp diblokir dengan HTTP 403 pada production."""
        monkeypatch.setattr(security.settings, "ENVIRONMENT", "production")
        monkeypatch.setattr(security.settings, "WHATSAPP_ENABLED", None)

        resp = client.post(
            "/api/v1/whatsapp/simulate",
            json={"sender": "628123", "message": "halo"},
        )
        assert resp.status_code == 403

    def test_production_disables_mock_fallback_on_assistant(self, monkeypatch):
        """Pada production, AssistantService tidak menggunakan mock fallback secara diam-diam."""
        monkeypatch.setattr("src.api.v1.endpoints.chat.settings.ENVIRONMENT", "production")
        service = get_assistant_service()
        assert service.allow_mock_fallback is False

    def test_ml_connection_failure_falls_back_gracefully(self, monkeypatch):
        """Kegagalan koneksi ML Service pada summary/daily tetap ditangani aman tanpa crash."""
        monkeypatch.setattr(security.settings, "ENVIRONMENT", "development")
        monkeypatch.setattr(security.settings, "INTERNAL_API_KEY", None)
        monkeypatch.setenv("ML_MOCK_MODE", "false")
        monkeypatch.setenv("ML_API_URL", "http://127.0.0.1:59999")

        resp = client.post(
            "/api/v1/summary/daily",
            json={
                "date": "2026-12-14",
                "store_name": "ROKKUS",
                "items": [
                    {
                        "item_id": "1",
                        "name": "Roti Kukus",
                        "current_stock": 2,
                        "minimum_stock": 5,
                        "unit": "pcs",
                        "total_masuk": 5,
                        "total_keluar": 3,
                        "avg_keluar_7h": 1.0,
                        "total_masuk_7h": 10,
                        "total_keluar_7h": 7,
                    }
                ],
            },
        )
        assert resp.status_code == 200
        assert resp.json()["status"] == "success"

    def test_ml_client_sends_internal_api_key_header(self, monkeypatch):
        """MLServiceClient mengirimkan X-Internal-API-Key saat ML_INTERNAL_API_KEY diset."""
        from src.adapters.ml_integration_adapter import MLServiceClient

        monkeypatch.setenv("ML_INTERNAL_API_KEY", "ml-secret-xyz")
        ml_client = MLServiceClient(base_url="http://127.0.0.1:8001", mock_mode=False)
        assert ml_client._build_headers() == {"X-Internal-API-Key": "ml-secret-xyz"}

    def test_ml_api_url_prioritized_over_legacy_ml_service_url(self, monkeypatch):
        """ML_API_URL diprioritaskan, ML_SERVICE_URL didukung sebagai fallback, dan prod tidak pakai localhost."""
        from src.api.v1.endpoints.summary import get_ml_integrator

        monkeypatch.setattr(security.settings, "ENVIRONMENT", "development")
        monkeypatch.setenv("ML_API_URL", "https://ml-primary.example.com")
        monkeypatch.setenv("ML_SERVICE_URL", "https://ml-legacy.example.com")
        assert get_ml_integrator().ml_client.base_url == "https://ml-primary.example.com"

        monkeypatch.delenv("ML_API_URL", raising=False)
        assert get_ml_integrator().ml_client.base_url == "https://ml-legacy.example.com"

        monkeypatch.delenv("ML_SERVICE_URL", raising=False)
        assert get_ml_integrator().ml_client.base_url == "http://127.0.0.1:8001"

        monkeypatch.setattr(security.settings, "ENVIRONMENT", "production")
        assert get_ml_integrator().ml_client.base_url == ""
