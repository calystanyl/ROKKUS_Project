"""Pengujian menyeluruh integrasi data aktual (data/final/hasil_analisis_stok.json)."""

import json
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from src.adapters.ds_dataset_adapter import DS_ACTUAL_DATA_SOURCE, DSDatasetAdapter
from src.api.v1.endpoints.summary import get_summary_service
from src.main import app
from src.services.summary_llm import BaseSummaryLLMService, MockSummaryLLMService
from src.services.summary_service import DailySummaryService


def test_adapter_loads_actual_json_preserving_nulls_and_metadata():
    adapter = DSDatasetAdapter()
    req, meta = adapter.load_actual_analysis_json()

    assert req.basis_data == "aktual"
    assert req.periode_analisis == "2026-12"
    assert req.tanggal_catatan_aktual == "2026-12-07"
    assert req.status_prediksi == "TIDAK_DILAKUKAN_DATA_HISTORIS_TIDAK_CUKUP"
    assert len(req.items) == 5
    # Nilai null tidak boleh diubah menjadi 0
    assert req.items[0].stok_akhir_pcs is None
    assert req.items[0].stok_minimum_pcs is None
    # Metadata aktual terpisah dari data sintetis
    assert meta["is_synthetic"] is False
    assert meta["source"] == DS_ACTUAL_DATA_SOURCE
    assert "disclaimer" not in meta


def test_adapter_actual_json_errors(tmp_path):
    adapter = DSDatasetAdapter()

    with pytest.raises(FileNotFoundError):
        adapter.load_actual_analysis_json(tmp_path / "tidak_ada.json")

    bad_json = tmp_path / "bad.json"
    bad_json.write_text("{not-valid-json", encoding="utf-8")
    with pytest.raises(ValueError, match="Format JSON tidak valid"):
        adapter.load_actual_analysis_json(bad_json)

    bad_schema = tmp_path / "bad_schema.json"
    bad_schema.write_text(json.dumps({"metadata": {}}), encoding="utf-8")
    with pytest.raises(ValueError, match="Struktur JSON"):
        adapter.load_actual_analysis_json(bad_schema)


def test_actual_endpoint_success_and_butter_note():
    app.dependency_overrides[get_summary_service] = lambda: DailySummaryService(llm_service=MockSummaryLLMService())
    try:
        client = TestClient(app)
        res = client.post("/api/v1/summary/actual")
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "success"
        assert body["is_synthetic"] is False
        assert body["source"] == "ds_final_actual_dec2026"
        assert "TIDAK_DILAKUKAN_DATA_HISTORIS_TIDAK_CUKUP" in body["ml_skipped_reason"]
        assert "2026-12-07" in body["summary"]
        assert "Butter/Margarine (RM004): keluar 2 pcs" in body["summary"]
        assert len(body["items"]) == 5
    finally:
        app.dependency_overrides.clear()


def test_actual_endpoint_error_404_and_422():
    client = TestClient(app)
    with patch.object(DSDatasetAdapter, "load_actual_analysis_json", side_effect=FileNotFoundError("missing")):
        res_404 = client.post("/api/v1/summary/actual")
        assert res_404.status_code == 404

    with patch.object(DSDatasetAdapter, "load_actual_analysis_json", side_effect=ValueError("invalid json")):
        res_422 = client.post("/api/v1/summary/actual")
        assert res_422.status_code == 422


def test_actual_endpoint_gemini_valid_and_timeout_fallback():
    class ValidGeminiMock(BaseSummaryLLMService):
        @property
        def provider_name(self) -> str:
            return "gemini-3.8-flash"

        async def generate_summary_json(self, system_prompt, user_prompt, valid_item_refs, context):
            return json.dumps({
                "summary": "Snapshot aktual 2026-12-07 mencatat 5 bahan baku; Butter/Margarine keluar 2 pcs, stok akhir belum tersedia."
            })

    class TimeoutGeminiMock(BaseSummaryLLMService):
        @property
        def provider_name(self) -> str:
            return "gemini-3.8-flash"

        async def generate_summary_json(self, system_prompt, user_prompt, valid_item_refs, context):
            raise TimeoutError("504 DEADLINE_EXCEEDED")

    client = TestClient(app)
    app.dependency_overrides[get_summary_service] = lambda: DailySummaryService(llm_service=ValidGeminiMock())
    try:
        res_ok = client.post("/api/v1/summary/actual")
        assert res_ok.status_code == 200
        body_ok = res_ok.json()
        assert body_ok["provider"] == "gemini-3.8-flash"
        assert "Butter/Margarine keluar 2 pcs" in body_ok["summary"]
    finally:
        app.dependency_overrides.clear()

    app.dependency_overrides[get_summary_service] = lambda: DailySummaryService(llm_service=TimeoutGeminiMock())
    try:
        res_fb = client.post("/api/v1/summary/actual")
        assert res_fb.status_code == 200
        body_fb = res_fb.json()
        assert body_fb["provider"] == "deterministic_fallback"
        assert "Stok fisik akhir belum tersedia (null)" in body_fb["summary"]
    finally:
        app.dependency_overrides.clear()
