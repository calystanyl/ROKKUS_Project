"""Unit & integration tests untuk alur Hybrid AI (Discriminative ML + Generative AI)."""

from datetime import datetime
import json

from src.adapters.ml_integration_adapter import MLGenAIIntegrator, MLServiceClient
from src.core.guardrails import SummaryOutputGuardrail
from src.core.prompt_builder import SummaryPromptBuilder
from src.core.rules import StockStatus
from src.schemas.summary import ProcessedStockItem, StockStatusCounts


def test_compute_7d_features_from_transactions():
    txs = [
        {"product_id": "PR001", "tanggal": "2026-09-24 10:00:00", "jenis_transaksi": "KELUAR", "jumlah": 7},
        {"product_id": "PR001", "tanggal": "2026-09-25 10:00:00", "jenis_transaksi": "MASUK", "jumlah": 10},
        {"product_id": "PR001", "tanggal": "2026-09-30 10:00:00", "jenis_transaksi": "KELUAR", "jumlah": 7},
        # Di luar jendela 7 hari (2026-09-20)
        {"product_id": "PR001", "tanggal": "2026-09-20 10:00:00", "jenis_transaksi": "KELUAR", "jumlah": 99},
    ]
    feats = MLGenAIIntegrator.compute_7d_features_from_transactions(txs, reference_date=datetime(2026, 9, 30, 23, 59))
    assert "PR001" in feats
    assert feats["PR001"]["total_masuk_7h"] == 10.0
    assert feats["PR001"]["total_keluar_7h"] == 14.0
    assert feats["PR001"]["avg_keluar_7h"] == 2.0


def test_build_ml_inputs_from_ds_skips_missing_batas_minimum_and_zero_avg():
    integrator = MLGenAIIntegrator()
    ds_rows = [
        {
            "product_id": "PR001",
            "product_name": "Lotus Biscoff",
            "category": "Roti Manis",
            "stok_akhir": 12,
            "total_masuk": 35,
            "total_keluar": 39,
            "batas_minimum": 5.0,
        },
        {
            "product_id": "PR002",
            "product_name": "Coklat Keju",
            "category": "Roti Manis",
            "stok_akhir": 48,
            "total_masuk": 47,
            "total_keluar": 28,
            # batas_minimum tidak ada -> wajib dilewati
        },
        {
            "product_id": "PR003",
            "product_name": "Coklat Kacang",
            "category": "Roti Manis",
            "stok_akhir": 14,
            "total_masuk": 23,
            "total_keluar": 33,
            "batas_minimum": 5.0,
        },
    ]
    features_7d = {
        "PR001": {"total_masuk_7h": 10.0, "total_keluar_7h": 14.0, "avg_keluar_7h": 2.0},
        "PR002": {"total_masuk_7h": 5.0, "total_keluar_7h": 7.0, "avg_keluar_7h": 1.0},
        "PR003": {"total_masuk_7h": 0.0, "total_keluar_7h": 0.0, "avg_keluar_7h": 0.0},
    }
    predict_in, forecast_in, skipped = integrator.build_ml_inputs_from_ds(ds_rows, features_7d)
    assert len(predict_in) == 1
    assert predict_in[0].rasa == "Lotus Biscoff"
    assert len(forecast_in) == 2
    assert any("PR002" in r for r in skipped)
    assert any("PR003" in r for r in skipped)


def test_run_hybrid_ml_analysis_and_fallback():
    integrator = MLGenAIIntegrator(ml_client=MLServiceClient(mock_mode=True))
    ds_rows = [
        {
            "product_id": "PR001",
            "product_name": "Lotus Biscoff",
            "category": "Roti Manis",
            "stok_akhir": 12,
            "total_masuk": 35,
            "total_keluar": 39,
            "batas_minimum": 5.0,
        }
    ]
    features_7d = {"PR001": {"total_masuk_7h": 10.0, "total_keluar_7h": 14.0, "avg_keluar_7h": 2.0}}
    predict_in, forecast_in, _ = integrator.build_ml_inputs_from_ds(ds_rows, features_7d)
    result = integrator.run_hybrid_ml_analysis(predict_in, forecast_in, horizon_days=7)

    assert len(result["ml_predictions"]) == 1
    assert len(result["ml_forecasts"]) == 1
    assert result["ml_forecasts"][0]["horizon_days"] == 7
    assert result["ml_errors"] == []

    # Fallback saat live ML gagal (port tidak aktif)
    failing_integrator = MLGenAIIntegrator(
        ml_client=MLServiceClient(base_url="http://127.0.0.1:59999", timeout=0.2, mock_mode=False)
    )
    fail_res = failing_integrator.run_hybrid_ml_analysis(predict_in, forecast_in, horizon_days=7)
    assert fail_res["ml_predictions"] == []
    assert fail_res["ml_forecasts"] == []
    assert len(fail_res["ml_errors"]) == 2


def test_prompt_builder_includes_ml_outputs():
    items = [
        ProcessedStockItem(
            id="PR001",
            name="Lotus Biscoff",
            category="Roti Manis",
            current_stock=12.0,
            minimum_stock=5.0,
            unit="porsi",
            status=StockStatus.SAFE,
            status_description="Stok aman",
        )
    ]
    counts = StockStatusCounts(total_items=1, empty=0, low=0, safe=1)
    prompt = SummaryPromptBuilder.build_user_prompt(
        date_str="2026-09-30",
        store_name="UMKM ROKKUS Mardani Raya",
        processed_items=items,
        status_counts=counts,
        ml_predictions=[{"rasa": "Lotus Biscoff", "status": "aman"}],
        ml_forecasts=[{"id_barang": "PR001", "horizon_days": 7, "predicted_stock": 8.0, "predicted_status": "aman"}],
    )
    assert "ml_predictions" in prompt
    assert "ml_forecasts" in prompt
    assert '"horizon_days": 7' in prompt


def test_guardrail_allows_ml_horizon_and_rejects_speculation():
    guardrail = SummaryOutputGuardrail()
    valid_refs = {"PR001": object()}
    ml_forecasts = [{"id_barang": "PR001", "horizon_days": 7, "predicted_stock": 8.0, "predicted_status": "aman"}]

    valid_output = json.dumps({
        "narrative": "Berdasarkan model forecasting ML untuk 7 hari ke depan, stok Lotus Biscoff diprediksi aman sebesar 8.0 unit.",
        "actions": [{"action_type": "NO_ACTION", "target_item_ref": "PR001", "notes": "Stok aman"}],
        "data_limitations_note": None,
    })
    res_ok = guardrail.validate(valid_output, valid_refs, ml_forecasts=ml_forecasts)
    assert res_ok.is_valid, res_ok.violations

    # Tanpa ml_forecasts, "7 hari ke depan" harus ditolak sebagai spekulasi
    res_no_ml = guardrail.validate(valid_output, valid_refs, ml_forecasts=None)
    assert not res_no_ml.is_valid

    # Horizon yang tidak ada di ml_forecasts ("3 hari ke depan") harus ditolak
    bad_horizon = json.dumps({
        "narrative": "Stok Lotus Biscoff diperkirakan cukup untuk 3 hari ke depan.",
        "actions": [{"action_type": "NO_ACTION", "target_item_ref": "PR001", "notes": "Stok aman"}],
        "data_limitations_note": None,
    })
    res_bad_horizon = guardrail.validate(bad_horizon, valid_refs, ml_forecasts=ml_forecasts)
    assert not res_bad_horizon.is_valid


def test_summary_endpoint_calls_hybrid_ml_and_fallback():
    from fastapi.testclient import TestClient
    from src.main import app
    from src.api.v1.endpoints.summary import get_ml_integrator, get_summary_service
    from src.services.summary_service import DailySummaryService
    from src.services.summary_llm import MockSummaryLLMService

    called = {"count": 0}

    class SpyIntegrator(MLGenAIIntegrator):
        def run_hybrid_ml_analysis(self, predict_inputs, forecast_inputs, horizon_days=7):
            called["count"] += 1
            return {
                "ml_predictions": [{"rasa": "Lotus Biscoff", "status": "aman"}],
                "ml_forecasts": [{"id_barang": "PR001", "horizon_days": 7, "predicted_stock": 8.0, "predicted_status": "aman"}],
                "ml_errors": [],
            }

    app.dependency_overrides[get_ml_integrator] = lambda: SpyIntegrator()
    app.dependency_overrides[get_summary_service] = lambda: DailySummaryService(llm_service=MockSummaryLLMService())
    try:
        client = TestClient(app)
        res = client.post(
            "/api/v1/summary/daily",
            json={
                "date": "2026-09-30",
                "store_name": "UMKM ROKKUS Mardani Raya",
                "items": [
                    {
                        "id": "PR001",
                        "name": "Lotus Biscoff",
                        "category": "Roti Manis",
                        "current_stock": 12.0,
                        "minimum_stock": 5.0,
                        "unit": "porsi",
                    }
                ],
            },
        )
        assert res.status_code == 200
        assert called["count"] == 1
    finally:
        app.dependency_overrides.clear()


def test_summary_endpoint_with_and_without_7d_history():
    from fastapi.testclient import TestClient
    from src.main import app
    from src.api.v1.endpoints.summary import get_ml_integrator, get_summary_service
    from src.services.summary_service import DailySummaryService
    from src.services.summary_llm import MockSummaryLLMService

    captured = []

    class CaptureIntegrator(MLGenAIIntegrator):
        def run_hybrid_ml_analysis(self, predict_inputs, forecast_inputs, horizon_days=7):
            captured.append((len(predict_inputs), len(forecast_inputs)))
            return super().run_hybrid_ml_analysis(predict_inputs, forecast_inputs, horizon_days=horizon_days)

    app.dependency_overrides[get_ml_integrator] = lambda: CaptureIntegrator(ml_client=MLServiceClient(mock_mode=True))
    app.dependency_overrides[get_summary_service] = lambda: DailySummaryService(llm_service=MockSummaryLLMService())
    try:
        client = TestClient(app)
        # 1. Dengan histori 7 hari
        res_with = client.post(
            "/api/v1/summary/daily",
            json={
                "date": "2026-09-30",
                "items": [{
                    "id": "PR001",
                    "name": "Lotus Biscoff",
                    "category": "Roti Manis",
                    "current_stock": 12.0,
                    "minimum_stock": 5.0,
                    "unit": "porsi",
                    "total_masuk": 35.0,
                    "total_keluar": 39.0,
                    "avg_keluar_7h": 2.0,
                    "total_masuk_7h": 10.0,
                    "total_keluar_7h": 14.0,
                }],
            },
        )
        assert res_with.status_code == 200
        body_with = res_with.json()
        assert body_with["ml_predictions"] is not None
        assert len(body_with["ml_predictions"]) == 1
        assert body_with["ml_forecasts"] is not None
        assert len(body_with["ml_forecasts"]) == 1
        assert body_with["data"]["summary"]
        # 2. Tanpa histori 7 hari (backward compatible)
        res_without = client.post(
            "/api/v1/summary/daily",
            json={
                "date": "2026-09-30",
                "items": [{
                    "id": "PR001",
                    "name": "Lotus Biscoff",
                    "category": "Roti Manis",
                    "current_stock": 12.0,
                    "minimum_stock": 5.0,
                    "unit": "porsi",
                }],
            },
        )
        assert res_without.status_code == 200
        body_without = res_without.json()
        assert body_without["ml_predictions"] is None
        assert body_without["ml_forecasts"] is None
        assert captured == [(1, 1), (0, 0)]
    finally:
        app.dependency_overrides.clear()


def test_summary_endpoint_ml_failure_returns_safe_fallback():
    from fastapi.testclient import TestClient
    from src.main import app
    from src.api.v1.endpoints.summary import get_ml_integrator, get_summary_service
    from src.services.summary_service import DailySummaryService
    from src.services.summary_llm import MockSummaryLLMService

    failing_integrator = MLGenAIIntegrator(
        ml_client=MLServiceClient(base_url="http://127.0.0.1:59999", timeout=0.2, mock_mode=False)
    )
    app.dependency_overrides[get_ml_integrator] = lambda: failing_integrator
    app.dependency_overrides[get_summary_service] = lambda: DailySummaryService(llm_service=MockSummaryLLMService())
    try:
        client = TestClient(app)
        res = client.post(
            "/api/v1/summary/daily",
            json={
                "date": "2026-09-30",
                "items": [{
                    "id": "PR001",
                    "name": "Lotus Biscoff",
                    "category": "Roti Manis",
                    "current_stock": 12.0,
                    "minimum_stock": 5.0,
                    "unit": "porsi",
                    "total_masuk": 35.0,
                    "total_keluar": 39.0,
                    "avg_keluar_7h": 2.0,
                    "total_masuk_7h": 10.0,
                    "total_keluar_7h": 14.0,
                }],
            },
        )
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "success"
        assert body["ml_predictions"] is None
        assert body["ml_forecasts"] is None
        assert body["data"]["summary"]
    finally:
        app.dependency_overrides.clear()


def test_natural_indonesian_actions_and_concise_narrative():
    from datetime import date
    from src.core.guardrails import ActionType, StructuredActionItem
    from src.schemas.summary import DailyStockItemInput, DailyStockSummaryRequest
    from src.services.summary_llm import BaseSummaryLLMService, MockSummaryLLMService
    from src.services.summary_service import DailySummaryService

    service = DailySummaryService(llm_service=MockSummaryLLMService())

    # 1. Output rekomendasi tanpa kode teknis
    formatted = service._format_structured_actions(
        [
            StructuredActionItem(
                action_type=ActionType.RESTOCK_REVIEW,
                target_item_ref="PR001",
                notes="Segera restock",
            ),
            StructuredActionItem(
                action_type=ActionType.MONITOR,
                target_item_ref="PR002",
                notes="Pantau harian",
            ),
            StructuredActionItem(
                action_type=ActionType.NO_ACTION,
                target_item_ref="PR003",
                notes="Aman",
            ),
        ],
        {},
    )
    joined = " ".join(formatted)
    assert "[RESTOCK_REVIEW]" not in joined
    assert "[MONITOR]" not in joined
    assert "[NO_ACTION]" not in joined
    assert "Perlu cek stok ulang" in joined

    # 2. Ringkasan dengan banyak produk habis (5 produk EMPTY) + fallback saat LLM gagal
    class FailingLLM(BaseSummaryLLMService):
        @property
        def provider_name(self) -> str:
            return "failing-gemini"

        async def generate_summary_json(self, system_prompt, user_prompt, valid_item_refs, context):
            raise RuntimeError("503 UNAVAILABLE")

    failing_service = DailySummaryService(llm_service=FailingLLM())
    req_many_empty = DailyStockSummaryRequest(
        date=date(2026, 9, 30),
        items=[
            DailyStockItemInput(id=f"PR00{i}", name=f"Roti {i}", current_stock=0.0, minimum_stock=5.0, unit="porsi")
            for i in range(1, 6)
        ],
    )
    res_many = failing_service.generate_summary(req_many_empty)
    assert res_many.data.meta.fallback_applied is True
    assert "5 barang berstatus EMPTY" in res_many.data.summary
    assert "serta 2 barang lainnya" in res_many.data.summary

    # 3. Ringkasan tanpa produk bermasalah (semua SAFE)
    req_all_safe = DailyStockSummaryRequest(
        date=date(2026, 9, 30),
        items=[
            DailyStockItemInput(id="PR001", name="Lotus Biscoff", current_stock=20.0, minimum_stock=5.0, unit="porsi")
        ],
    )
    res_safe = failing_service.generate_summary(req_all_safe)
    assert "0 barang berstatus EMPTY" in res_safe.data.summary
    assert "1 barang berstatus SAFE" in res_safe.data.summary


def test_actual_summary_endpoint_basic():
    from fastapi.testclient import TestClient
    from src.main import app
    from src.api.v1.endpoints.summary import get_summary_service
    from src.services.summary_service import DailySummaryService
    from src.services.summary_llm import MockSummaryLLMService

    app.dependency_overrides[get_summary_service] = lambda: DailySummaryService(llm_service=MockSummaryLLMService())
    try:
        client = TestClient(app)
        res = client.post("/api/v1/summary/actual")
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "success"
        assert body["is_synthetic"] is False
        assert body["source"] == "ds_final_actual_dec2026"
        assert body["ml_skipped_reason"]
        assert len(body["items"]) == 5
        assert body["items"][0]["stok_akhir_pcs"] is None
    finally:
        app.dependency_overrides.clear()


