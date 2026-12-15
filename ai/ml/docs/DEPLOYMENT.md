# Panduan Deployment Production — Modul Machine Learning ROKKUS (`ai/ml`)

Dokumen ini menjelaskan konfigurasi, keamanan, dependensi, dan langkah verifikasi untuk men-deploy layanan `ai/ml/` secara online agar dapat diakses oleh GenAI FastAPI dan Backend Express.

---

## 1. Runtime & Model Artifacts

- **Python Runtime:** Python `3.11` atau `3.12` (Linux/Cloud)
- **Root Directory / Build Context:** `ai/ml`
- **Model Artifacts (tersedia di `ai/ml/models/`, tanpa Git LFS):**
  - `best_model.joblib` (~425 KB) — Stock Classification (`scikit-learn==1.9.1`)
  - `forecast_model.joblib` (~73.5 KB) — Stock Forecasting
  - `metadata.json` & `forecast_metadata.json`
- Seluruh inferensi berjalan mandiri di dalam `ai/ml/` tanpa membutuhkan file di luar `ai/ml/`.

---

## 2. Build Command & Start Command

- **Build Command (Production Ringan):**
  ```bash
  pip install --no-cache-dir -r requirements-production.txt
  ```
- **Start Command:**
  ```bash
  uvicorn src.api:app --host 0.0.0.0 --port ${PORT:-8001}
  ```

---

## 3. Environment Variables

| Variabel | Contoh Nilai (Placeholder) | Wajib di Production | Keterangan |
| :--- | :--- | :---: | :--- |
| `ENVIRONMENT` | `production` | Ya | Mengaktifkan auth `X-Internal-API-Key` dan menonaktifkan Swagger/ReDoc/OpenAPI. |
| `INTERNAL_API_KEY` | `<strong_ml_random_secret>` | Ya | Token rahasia terpisah dari GenAI untuk header `X-Internal-API-Key`. |
| `PORT` | `8001` | Opsional (otomatis di cloud) | Port dinamis dari platform hosting. |

---

## 4. Kontrak Integrasi (GenAI & Backend Express)

Seluruh endpoint inferensi (`POST /ml/predict-status`, `POST /ml/forecast-stock`, `POST /ml/status`) dilindungi oleh header `X-Internal-API-Key` pada `ENVIRONMENT=production`. `GET /ml/health` tetap dapat diakses tanpa token.

- **GenAI FastAPI (`ai/genai/`):**
  - `ML_API_URL=https://<ml-host>`
  - `ML_INTERNAL_API_KEY=<strong_ml_random_secret>`
  - `ML_MOCK_MODE=false`
- **Backend Express (`backend/`):**
  - `ML_API_URL=https://<ml-host>`
  - `ML_INTERNAL_API_KEY=<strong_ml_random_secret>`
  - Pada pemanggilan fallback `axios.post` ke `/ml/predict-status` dan `/ml/forecast-stock` di `dashboardController.js`, sertakan header `"X-Internal-API-Key": process.env.ML_INTERNAL_API_KEY`.

---

## 5. Health Check & Smoke Testing Online

1. **Health Check (tanpa token):**
   ```bash
   curl https://<ml-host>/ml/health
   ```
   Pastikan `HTTP 200` dan `model_ready: true`.
2. **Uji Auth (tanpa token harus HTTP 401):**
   ```bash
   curl -X POST https://<ml-host>/ml/predict-status -H "Content-Type: application/json" -d '{}'
   ```
3. **Smoke Test Classification & Forecasting dengan Token Valid:**
   ```bash
   curl -X POST https://<ml-host>/ml/predict-status \
     -H "Content-Type: application/json" \
     -H "X-Internal-API-Key: <your_ml_internal_api_key>" \
     -d '{"items":[{"id_barang":1,"nama_barang":"Roti Kukus","kategori":"roti_manis","rasa":"coklat","stok_akhir":2,"batas_minimum":5,"total_masuk":5,"total_keluar":3,"avg_keluar_7h":1.0,"total_masuk_7h":10,"total_keluar_7h":7}]}'
   ```

---

## 6. Troubleshooting & Checklist

- **HTTP 401:** Header `X-Internal-API-Key` kosong atau tidak cocok dengan `INTERNAL_API_KEY`.
- **HTTP 503 (`Internal API authentication is not configured`):** `ENVIRONMENT=production` aktif tetapi `INTERNAL_API_KEY` belum diset.
- **Model Load Error:** Pastikan `scikit-learn==1.9.1` terinstal sesuai `requirements-production.txt`.
- **Checklist:** `ENVIRONMENT=production`, `INTERNAL_API_KEY` terisi, `/ml/docs` nonaktif, `/ml/health` mengembalikan `model_ready: true`.
