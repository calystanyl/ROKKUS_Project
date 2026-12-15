"""Client dan adapter simulasi integrasi Machine Learning (ML) ROKKUS (Tahap 6B).

Menghubungkan GenAI dengan model ML Husain (POST /ml/predict-status)
dengan kemampuan mock offline, penanganan timeout/503/koneksi gagal (resilience),
dan pemisahan semantik antara:
1. Status stok aktual (DS/GenAI: EMPTY, LOW, SAFE)
2. Prediksi risiko stok masa depan (ML: habis, menipis, aman)
"""

from __future__ import annotations

from datetime import datetime, timedelta
import logging
from typing import Any, Dict, List, Optional, Tuple

from ..schemas.ml_integration import (
    MLForecastItemInput,
    MLForecastRequest,
    MLForecastResponse,
    MLForecastResultItem,
    MLItemFeatureInput,
    MLItemRiskEnrichment,
    MLPredictRequest,
    MLPredictResponse,
    MLPrediksiItem,
)
from ..schemas.summary import (
    DailyStockItemInput,
    DailyStockSummaryRequest,
    DailyStockSummaryResponse,
    ProcessedStockItem,
)
from ..core.rules import StockStatus

logger = logging.getLogger(__name__)


class MLServiceClient:
    """Client untuk berinteraksi dengan layanan ML Husain (POST /ml/predict-status).

    Dapat beroperasi dalam mode mock offline (default untuk pengujian) maupun
    terhubung ke service nyata via HTTP client.
    """

    def __init__(
        self,
        base_url: str = "http://localhost:8001",
        timeout: float = 3.0,
        mock_mode: bool = True,
        mock_response_generator: Optional[callable] = None,
    ):
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.mock_mode = mock_mode
        self.mock_response_generator = mock_response_generator

    def _build_headers(self) -> dict[str, str]:
        """Menambahkan header X-Internal-API-Key jika ML_INTERNAL_API_KEY dikonfigurasi."""
        import os
        ml_key = os.getenv("ML_INTERNAL_API_KEY", "").strip()
        if not ml_key:
            try:
                from ..core.config import settings
                ml_key = (getattr(settings, "ML_INTERNAL_API_KEY", None) or "").strip()
            except Exception:
                ml_key = ""
        return {"X-Internal-API-Key": ml_key} if ml_key else {}

    def predict_status(self, request: MLPredictRequest) -> MLPredictResponse:
        """Memanggil endpoint POST /ml/predict-status atau menghasilkan mock response."""
        if self.mock_mode:
            if self.mock_response_generator:
                return self.mock_response_generator(request)
            return self._default_mock_predict(request)

        # Mode live HTTP client (jika service aktif di masa depan)
        try:
            import httpx
            with httpx.Client(timeout=self.timeout) as client:
                res = client.post(
                    f"{self.base_url}/ml/predict-status",
                    json=request.model_dump(),
                    headers=self._build_headers(),
                )
                if res.status_code == 200:
                    return MLPredictResponse(**res.json())
                elif res.status_code == 503:
                    raise RuntimeError("ML Service Unavailable (503): Model belum siap.")
                else:
                    raise RuntimeError(f"ML Service HTTP Error {res.status_code}: {res.text}")
        except Exception as e:
            logger.warning(f"[MLServiceClient] Gagal memanggil ML Service: {e}")
            raise

    def _default_mock_predict(self, request: MLPredictRequest) -> MLPredictResponse:
        """Mock inferensi deterministik yang meniru perilaku model ML terbaik Husain."""
        predictions: List[MLPrediksiItem] = []
        for item in request.items:
            stok = item.stok_saat_ini
            bmin = item.batas_minimum
            doc = item.days_of_cover

            # Aturan inferensi mock sesuai konfigurasi ML Husain
            if stok == 0:
                status = "habis"
                proba = {"habis": 0.95, "menipis": 0.05, "aman": 0.0}
            elif (stok <= bmin) or (doc < 2.0):
                status = "menipis"
                proba = {"habis": 0.1, "menipis": 0.85, "aman": 0.05}
            else:
                status = "aman"
                proba = {"habis": 0.0, "menipis": 0.1, "aman": 0.9}

            predictions.append(
                MLPrediksiItem(
                    status=status,
                    probabilitas=proba,
                    versi_model="rf_v1.0.0_mock",
                )
            )

        return MLPredictResponse(
            total_items=len(predictions),
            prediksi=predictions,
        )

    def forecast_stock(self, request: MLForecastRequest) -> MLForecastResponse:
        """Memanggil endpoint POST /ml/forecast-stock atau menghasilkan mock response.

        Catatan: Kontrak model forecasting Husain saat ini mewajibkan horizon_days=7.
        """
        if self.mock_mode:
            if self.mock_response_generator:
                return self.mock_response_generator(request)
            return self._default_mock_forecast(request)

        # Mode live HTTP client
        try:
            import httpx
            with httpx.Client(timeout=self.timeout) as client:
                res = client.post(
                    f"{self.base_url}/ml/forecast-stock",
                    json=request.model_dump(),
                    headers=self._build_headers(),
                )
                if res.status_code == 200:
                    return MLForecastResponse(**res.json())
                elif res.status_code == 400:
                    raise ValueError(f"ML Forecast Bad Request (400): {res.text}")
                elif res.status_code == 503:
                    raise RuntimeError("ML Forecast Service Unavailable (503): Model belum siap.")
                else:
                    raise RuntimeError(f"ML Forecast HTTP Error {res.status_code}: {res.text}")
        except Exception as e:
            logger.warning(f"[MLServiceClient] Gagal memanggil ML Forecast Service: {e}")
            raise

    def _default_mock_forecast(self, request: MLForecastRequest) -> MLForecastResponse:
        """Mock inferensi forecasting deterministik untuk horizon 7 hari."""
        results: List[MLForecastResultItem] = []
        for item in request.items:
            # Estimasi stok masa depan T+7: stok_saat_ini + (barang_masuk/7 * 7) - (avg_keluar_7h * 7)
            current = item.stok_saat_ini
            avg_out = item.avg_keluar_7h
            bmin = item.batas_minimum
            projected = max(0.0, round(current - (avg_out * request.horizon_days) + (item.barang_masuk), 1))

            if projected <= 0:
                pred_status = "habis"
            elif projected <= bmin:
                pred_status = "menipis"
            else:
                pred_status = "aman"

            results.append(
                MLForecastResultItem(
                    id_barang=item.id_barang,
                    nama_barang=item.nama_barang or item.rasa,
                    horizon_days=request.horizon_days,
                    predicted_stock=projected,
                    predicted_status=pred_status,
                    batas_minimum=bmin,
                    model_version="forecast_v1_mock",
                    notes=None,
                )
            )

        return MLForecastResponse(
            total_items=len(results),
            results=results,
            status="ok",
            model_ready=True,
            versi_model="forecast_v1_mock",
            keterangan="Forecast mock berhasil",
        )


class MLGenAIIntegrator:
    """Orkestrator integrasi ML dan GenAI.

    Tanggung Jawab:
    1. Mengidentifikasi kelengkapan fitur dari item GenAI / dataset DS.
    2. Jika 11 fitur lengkap, memanggil MLServiceClient untuk mendapatkan prediksi risiko.
    3. Jika fitur tidak lengkap (misal DS hanya punya 1 snapshot tanpa histori 7 hari),
       TIDAK mengarang data histori, melainkan menandai ketiadaan fitur ML secara jujur.
    4. Menggabungkan rekomendasi dan wawasan risiko ML ke narasi/suggested_actions GenAI
       tanpa merusak status stok faktual (EMPTY, LOW, SAFE).
    """

    def __init__(self, ml_client: Optional[MLServiceClient] = None):
        self.ml_client = ml_client or MLServiceClient(mock_mode=True)

    def extract_ml_features_from_ds_row(
        self,
        ds_row: Dict[str, str | float],
    ) -> Tuple[Optional[MLItemFeatureInput], Optional[str]]:
        """Memeriksa apakah satu baris data dari dataset DS memiliki 11 fitur ML lengkap.

        Returns:
            (MLItemFeatureInput, None) jika lengkap,
            (None, reason_str) jika terdapat fitur yang hilang.
        """
        required_7d_features = [
            "avg_keluar_7h",
            "days_of_cover",
            "rasio_stok",
            "total_masuk_7h",
            "total_keluar_7h",
        ]
        missing = [f for f in required_7d_features if f not in ds_row or ds_row[f] is None]
        if missing:
            return None, f"Dataset DS tidak memiliki histori 7 hari: {missing}"

        try:
            feat = MLItemFeatureInput(
                stok_saat_ini=float(ds_row.get("stok_akhir", ds_row.get("stok_saat_ini", 0))),
                batas_minimum=float(ds_row.get("batas_minimum", 5.0)),
                barang_masuk=float(ds_row.get("total_masuk", ds_row.get("barang_masuk", 0))),
                barang_keluar=float(ds_row.get("total_keluar", ds_row.get("barang_keluar", 0))),
                avg_keluar_7h=float(ds_row["avg_keluar_7h"]),
                days_of_cover=float(ds_row["days_of_cover"]),
                rasio_stok=float(ds_row["rasio_stok"]),
                total_masuk_7h=float(ds_row["total_masuk_7h"]),
                total_keluar_7h=float(ds_row["total_keluar_7h"]),
                kategori=str(ds_row.get("kategori", "roti_kukus")),
                rasa=str(ds_row.get("rasa", ds_row.get("product_name", "original"))),
            )
            return feat, None
        except Exception as e:
            return None, f"Gagal validasi fitur ML: {e}"

    def enrich_summary_with_ml_insights(
        self,
        summary_response: DailyStockSummaryResponse,
        ml_inputs: Optional[List[MLItemFeatureInput]] = None,
    ) -> Tuple[DailyStockSummaryResponse, Optional[str]]:
        """Memperkaya ringkasan harian GenAI dengan prediksi risiko ML secara non-destruktif.

        Jika ML tidak tersedia (resilience mode), ringkasan GenAI asli tetap utuh
        dan status degradasi dicatat.
        """
        if not ml_inputs:
            return summary_response, "Fitur ML tidak disertakan (menggunakan evaluasi stok faktual DS)."

        try:
            predict_req = MLPredictRequest(items=ml_inputs)
            predict_res = self.ml_client.predict_status(predict_req)

            # Petakan hasil prediksi ke suggested_actions tanpa mengubah status_counts faktual
            high_risk_alerts = []
            for item_input, pred in zip(ml_inputs, predict_res.prediksi):
                # Catat prediksi risiko ML ("habis", "menipis", "aman")
                if pred.status in ("habis", "menipis"):
                    conf = pred.probabilitas.get(pred.status, 0.0) * 100
                    high_risk_alerts.append(
                        f"[ML_RISK_PREDICTION] {item_input.rasa}: Prediksi risiko '{pred.status}' "
                        f"(probabilitas {conf:.1f}%, model: {pred.versi_model})"
                    )

            if high_risk_alerts:
                # Tambahkan ke suggested_actions tanpa menghapus rekomendasi operasional GenAI
                summary_response.data.suggested_actions.extend(high_risk_alerts)

            return summary_response, None

        except Exception as e:
            logger.warning(f"[MLGenAIIntegrator] Gagal memperkaya ringkasan dengan ML: {e}")
            # Resilience fallback: kembalikan response GenAI asli tanpa gagal
            return summary_response, f"Layanan ML tidak tersedia atau gagal: {e}"

    @staticmethod
    def compute_7d_features_from_transactions(
        transactions: List[Dict[str, Any]],
        reference_date: Optional[datetime] = None,
    ) -> Dict[str, Dict[str, float]]:
        """Menghitung total_masuk_7h, total_keluar_7h, dan avg_keluar_7h per product_id secara deterministik."""
        if not transactions:
            return {}

        parsed_rows: List[Tuple[str, datetime, str, float]] = []
        for row in transactions:
            pid = str(row.get("product_id", "")).strip()
            tgl_raw = row.get("tanggal")
            jenis = str(row.get("jenis_transaksi", "")).strip().upper()
            try:
                jumlah = float(row.get("jumlah", 0))
            except (TypeError, ValueError):
                continue
            if not pid or not tgl_raw or jenis not in ("MASUK", "KELUAR") or jumlah < 0:
                continue
            try:
                tgl_dt = datetime.fromisoformat(str(tgl_raw).split(".")[0])
            except ValueError:
                continue
            parsed_rows.append((pid, tgl_dt, jenis, jumlah))

        if not parsed_rows:
            return {}

        max_dt = reference_date or max(r[1] for r in parsed_rows)
        window_start = (max_dt - timedelta(days=6)).replace(hour=0, minute=0, second=0, microsecond=0)

        agg: Dict[str, Dict[str, float]] = {}
        for pid, tgl_dt, jenis, jumlah in parsed_rows:
            if pid not in agg:
                agg[pid] = {"total_masuk_7h": 0.0, "total_keluar_7h": 0.0, "avg_keluar_7h": 0.0}
            if tgl_dt >= window_start:
                if jenis == "MASUK":
                    agg[pid]["total_masuk_7h"] += jumlah
                elif jenis == "KELUAR":
                    agg[pid]["total_keluar_7h"] += jumlah

        for pid, vals in agg.items():
            vals["avg_keluar_7h"] = round(vals["total_keluar_7h"] / 7.0, 4)

        return agg

    @staticmethod
    def map_ds_category_to_ml(ds_category: str) -> Optional[str]:
        """Memetakan kategori DS ke kategori model ML hanya jika valid, tanpa menebak."""
        cat = ds_category.strip().lower()
        mapping = {
            "roti manis": "roti_kukus",
            "roti asin": "roti_kukus",
            "roti_kukus": "roti_kukus",
            "roti_bakar": "roti_bakar",
        }
        return mapping.get(cat)

    def build_ml_inputs_from_ds(
        self,
        ds_rows: List[Dict[str, Any]],
        features_7d: Dict[str, Dict[str, float]],
    ) -> Tuple[List[MLItemFeatureInput], List[MLForecastItemInput], List[str]]:
        """Membangun input /ml/predict-status dan /ml/forecast-stock secara jujur tanpa mengarang nilai."""
        predict_inputs: List[MLItemFeatureInput] = []
        forecast_inputs: List[MLForecastItemInput] = []
        skipped_reasons: List[str] = []

        for row in ds_rows:
            pid = str(row.get("product_id", "")).strip()
            pname = str(row.get("product_name", "")).strip()
            bmin_raw = row.get("batas_minimum")
            if bmin_raw is None:
                skipped_reasons.append(f"{pid}: batas_minimum tidak tersedia di dataset DS.")
                continue

            try:
                batas_min = float(bmin_raw)
                stok_akhir = float(row["stok_akhir"])
                total_masuk = float(row["total_masuk"])
                total_keluar = float(row["total_keluar"])
            except (KeyError, TypeError, ValueError) as e:
                skipped_reasons.append(f"{pid}: kolom stok tidak lengkap/valid ({e}).")
                continue

            if batas_min <= 0:
                skipped_reasons.append(f"{pid}: batas_minimum <= 0 tidak valid untuk rasio_stok.")
                continue

            ml_cat = self.map_ds_category_to_ml(str(row.get("category", "")))
            if not ml_cat:
                skipped_reasons.append(f"{pid}: kategori '{row.get('category')}' tidak memiliki pemetaan ML yang valid.")
                continue

            hist = features_7d.get(pid)
            if not hist:
                skipped_reasons.append(f"{pid}: histori transaksi 7 hari tidak tersedia.")
                continue

            forecast_inputs.append(
                MLForecastItemInput(
                    id_barang=pid,
                    nama_barang=pname,
                    batas_minimum=batas_min,
                    stok_saat_ini=stok_akhir,
                    barang_masuk=total_masuk,
                    barang_keluar=total_keluar,
                    avg_keluar_7h=hist["avg_keluar_7h"],
                    total_masuk_7h=hist["total_masuk_7h"],
                    total_keluar_7h=hist["total_keluar_7h"],
                    kategori=ml_cat,
                    rasa=pname,
                )
            )

            if hist["avg_keluar_7h"] <= 0:
                skipped_reasons.append(f"{pid}: avg_keluar_7h == 0 sehingga days_of_cover tidak terdefinisi untuk /ml/predict-status.")
                continue

            predict_inputs.append(
                MLItemFeatureInput(
                    stok_saat_ini=stok_akhir,
                    batas_minimum=batas_min,
                    barang_masuk=total_masuk,
                    barang_keluar=total_keluar,
                    avg_keluar_7h=hist["avg_keluar_7h"],
                    days_of_cover=round(stok_akhir / hist["avg_keluar_7h"], 4),
                    rasio_stok=round(stok_akhir / batas_min, 4),
                    total_masuk_7h=hist["total_masuk_7h"],
                    total_keluar_7h=hist["total_keluar_7h"],
                    kategori=ml_cat,
                    rasa=pname,
                )
            )

        return predict_inputs, forecast_inputs, skipped_reasons

    def run_hybrid_ml_analysis(
        self,
        predict_inputs: List[MLItemFeatureInput],
        forecast_inputs: List[MLForecastItemInput],
        horizon_days: int = 7,
    ) -> Dict[str, Any]:
        """Menjalankan /ml/predict-status dan /ml/forecast-stock (horizon=7) dengan fallback aman."""
        ml_predictions: List[Dict[str, Any]] = []
        ml_forecasts: List[Dict[str, Any]] = []
        errors: List[str] = []

        if predict_inputs:
            try:
                pred_res = self.ml_client.predict_status(MLPredictRequest(items=predict_inputs))
                for item_in, pred in zip(predict_inputs, pred_res.prediksi):
                    ml_predictions.append({
                        "rasa": item_in.rasa,
                        "status": pred.status,
                        "probabilitas": pred.probabilitas,
                        "versi_model": pred.versi_model,
                    })
            except Exception as e:
                errors.append(f"predict-status gagal: {e}")

        if forecast_inputs:
            try:
                fc_res = self.ml_client.forecast_stock(
                    MLForecastRequest(items=forecast_inputs, horizon_days=horizon_days)
                )
                for res in fc_res.results:
                    ml_forecasts.append(res.model_dump())
            except Exception as e:
                errors.append(f"forecast-stock gagal: {e}")

        return {
            "ml_predictions": ml_predictions,
            "ml_forecasts": ml_forecasts,
            "ml_errors": errors,
        }
