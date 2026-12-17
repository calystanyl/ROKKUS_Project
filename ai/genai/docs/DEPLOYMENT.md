# Panduan Deployment Production — Modul GenAI ROKKUS

Dokumen ini menjelaskan konfigurasi, keamanan, dependensi, dan langkah verifikasi untuk men-deploy layanan `ai/genai/` secara online agar dapat diakses oleh Backend Express.

---

## 1. Arsitektur Deployment GenAI

- **Service:** FastAPI + Uvicorn (`src.main:app`)
- **Fitur Aktif di Production:**
  - `GET /api/v1/health` (Readiness & health check tanpa token)
  - `POST /api/v1/summary/daily` (Daily Stock Summary + integrasi ML Service via `ML_API_URL`)
  - `POST /api/v1/summary/actual` (Analisis snapshot data aktual DS)
  - `POST /api/v1/assistant/chat` (Inventory Assistant Chatbot menggunakan `gemini-3.5-flash-lite`)
- **Modul Non-Aktif di Production:** Endpoint `/api/v1/whatsapp/*` dinonaktifkan secara default saat `ENVIRONMENT=production` (`WHATSAPP_ENABLED=false`).

---

## 2. Runtime, Build, & Start Command

- **Python Runtime:** Python `3.11` atau `3.12` (Linux/Cloud)
- **Root Directory / Build Context:** `ai/genai`
- **Build Command (Production Ringan):**
  ```bash
  pip install --no-cache-dir -r requirements-production.txt
  ```
- **Start Command:**
  ```bash
  uvicorn src.main:app --host 0.0.0.0 --port ${PORT:-8002}
  ```

---

## 3. Environment Variables

### Wajib di Production
| Variabel | Contoh Nilai (Placeholder) | Keterangan |
| :--- | :--- | :--- |
| `ENVIRONMENT` | `production` | Mengaktifkan proteksi auth, CORS ketat, menonaktifkan Swagger & WhatsApp. |
| `LLM_PROVIDER` | `gemini` | Mengaktifkan Google Gemini SDK. |
| `GEMINI_API_KEY` | `<your_gemini_api_key>` | API key Google Gemini (jangan di-hardcode). |
| `INTERNAL_API_KEY` | `<strong_random_secret>` | Token rahasia untuk header `X-Internal-API-Key`. |
| `ALLOWED_ORIGINS` | `https://api-rokkus.example.com` | Daftar origin yang diizinkan (dipisah koma, tanpa `*`). |
| `ML_API_URL` | `https://ml-rokkus.example.com` | URL service ML Husain. |
| `ML_INTERNAL_API_KEY` | `<strong_ml_random_secret>` | Token rahasia terpisah untuk header `X-Internal-API-Key` ke ML Service. |
| `ML_MOCK_MODE` | `false` | Wajib `false` agar memanggil ML Service nyata. |

### Opsional
| Variabel | Default | Keterangan |
| :--- | :--- | :--- |
| `GEMINI_MODEL_NAME` | `gemini-2.5-flash` | Model untuk Daily Stock Summary (mis. `gemini-3.8-flash`). |
| `GEMINI_CHATBOT_MODEL_NAME` | `None` (fallback ke `GEMINI_MODEL_NAME`) | Set `gemini-3.5-flash-lite` untuk Inventory Assistant Chatbot. |
| `GEMINI_TIMEOUT_SECONDS` | `10.0` | Timeout pemanggilan Gemini API (disarankan `15.0`). |
| `WHATSAPP_ENABLED` | `false` (di production) | Biarkan `false` pada aplikasi akhir. |

---

## 4. Kontrak Integrasi Backend Express (Axios)

Seluruh endpoint AI (`/api/v1/summary/daily`, `/api/v1/summary/actual`, `/api/v1/assistant/chat`) dilindungi oleh header `X-Internal-API-Key`.

```javascript
const axios = require("axios");

const genaiClient = axios.create({
  baseURL: process.env.GENAI_SERVICE_URL, // contoh: https://genai-rokkus.onrender.com
  timeout: 20000,
  headers: {
    "Content-Type": "application/json",
    "X-Internal-API-Key": process.env.GENAI_INTERNAL_API_KEY,
  },
});
```

---

## 5. Health Check & Smoke Testing Online

1. **Health Check (tanpa token):**
   ```bash
   curl https://<genai-host>/api/v1/health
   ```
   Pastikan `status: "healthy"`, `active_provider: "gemini"`, dan `gemini_configured: true`.
2. **Uji Auth (tanpa token harus HTTP 401):**
   ```bash
   curl -X POST https://<genai-host>/api/v1/assistant/chat -H "Content-Type: application/json" -d '{"message":"cek stok"}'
   ```
3. **Uji Chatbot dengan Token Valid:**
   ```bash
   curl -X POST https://<genai-host>/api/v1/assistant/chat \
     -H "Content-Type: application/json" \
     -H "X-Internal-API-Key: <your_internal_api_key>" \
     -d '{"message":"cek stok","inventory_items":[{"item_id":"1","name":"Roti Kukus Coklat","current_stock":25,"minimum_stock":10,"unit":"pcs"}]}'
   ```

---

## 6. Troubleshooting Singkat

- **HTTP 401:** Header `X-Internal-API-Key` tidak dikirim atau tidak cocok dengan `INTERNAL_API_KEY`.
- **HTTP 403:** Endpoint WhatsApp dipanggil saat `WHATSAPP_ENABLED=false` / `ENVIRONMENT=production`.
- **HTTP 503 (`Internal API authentication is not configured`):** `ENVIRONMENT=production` aktif tetapi `INTERNAL_API_KEY` belum diset.
- **HTTP 429 / 503 Gemini:** Kuota/beban Gemini tinggi; sistem otomatis mengembalikan `HTTP 200` melalui *deterministic fallback*.
- **Timeout / Cold Start:** Pada hosting gratis (Render Free), cold start pertama dapat memakan waktu 15–30 detik; set timeout Axios Backend minimal `20000` ms.

---

## 7. Kebutuhan Resource & Checklist

- **Minimum Resource:** 0.5 vCPU, **512 MB RAM** (cukup dengan `requirements-production.txt` tanpa `chromadb`), 500 MB storage.
- **Checklist:** `ENVIRONMENT=production` aktif, `INTERNAL_API_KEY` terisi, `ALLOWED_ORIGINS` tanpa `*`, `ML_MOCK_MODE=false`, `ML_API_URL` mengarah ke ML online (legacy fallback: `ML_SERVICE_URL`), `/docs` nonaktif di production, dan `/api/v1/health` mengembalikan `200 OK`.
- **Persyaratan Payload ML (`/api/v1/summary/daily`):** Agar item diproses oleh ML (`/ml/predict-status` & `/ml/forecast-stock`), item harus memiliki `category` yang valid (mis. `roti_kukus`), `minimum_stock > 0`, serta histori 7 hari (`avg_keluar_7h`, `total_masuk_7h`, `total_keluar_7h`).
- **Status Verifikasi Lokal & Cloud (Railway):**
  - Integrasi GenAI → ML terverifikasi pada environment production lokal terisolasi (`ML_MOCK_MODE=false`, `LLM_PROVIDER=mock`, `ml_predictions=1`, `ml_forecasts=1`).
  - **Railway Production Smoke Test (16 Des 2026, 17:21 WIB, Deployment `a67d8b81`):** Service GenAI online di `https://rokkusproject-production.up.railway.app` (paket trial) menggunakan `gemini-3.5-flash-lite` untuk `/api/v1/assistant/chat` dan `/api/v1/summary/daily`. Seluruh 8 skenario smoke test & proteksi keamanan (`401` auth, `403` WhatsApp, `404` `/docs`) **PASS** (`fallback_applied: false`). Detail lengkap: [production_smoke_test.md](../reports/production_smoke_test.md).
  - **Outstanding:** `ML_API_URL` belum dikonfigurasi di Railway (deployment ML online masih menjadi tanggung jawab Husain), dan integrasi Backend Express + Frontend online belum terverifikasi end-to-end.
