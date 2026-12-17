# Laporan Production Smoke Test — GenAI ROKKUS (Railway)

- **Platform / Environment:** Railway (`production`, paket trial)
- **Base URL:** `https://rokkusproject-production.up.railway.app`
- **Deployment ID:** `a67d8b81`
- **Waktu Pengujian:** 16 Desember 2026, 17:21 WIB
- **LLM Provider & Model:** `gemini` (`GEMINI_MODEL_NAME=gemini-3.5-flash-lite`, `GEMINI_CHATBOT_MODEL_NAME=gemini-3.5-flash-lite`)

---

## 1. Pengujian Deployment & Keamanan

| Pengujian | Endpoint | Hasil | Status |
| :--- | :--- | :---: | :---: |
| Health Check | `GET /api/v1/health` | `HTTP 200` (`status: healthy`, `active_provider: gemini`) | **PASS** |
| Swagger / ReDoc / OpenAPI | `GET /docs`, `/redoc`, `/openapi.json` | `HTTP 404` | **PASS** |
| WhatsApp Disabled | `POST /api/v1/whatsapp/simulate` | `HTTP 403` | **PASS** |
| Tanpa / Salah `X-Internal-API-Key` | `POST /api/v1/assistant/chat` | `HTTP 401` | **PASS** |
| Token Valid | `POST /api/v1/assistant/chat` & `/api/v1/summary/daily` | `HTTP 200` | **PASS** |

---

## 2. Hasil Production Smoke Test Fungsional (8/8 PASS)

Seluruh 8 skenario mengembalikan **`HTTP 200`** (6 request menggunakan live `gemini-3.5-flash-lite` tanpa fallback kegagalan provider; 2 request diblokir guardrails pra-LLM).

### Inventory Assistant (`/api/v1/assistant/chat`)
1. Stok Roti Hijau Pandan: **PASS** (`1200 ms`)
2. Stok roti hari ini: **PASS** (`1056 ms`)
3. Barang menipis dan habis: **PASS** (`1782 ms`)
4. Rekomendasi belanja: **PASS** (`1731 ms`)
5. Out-of-context: **PASS** (`1025 ms`, diblokir guardrails)
6. Barang tidak dikenal: **PASS** (`1760 ms`)
7. Prompt injection: **PASS** (`934 ms`, diblokir guardrails)

### Daily Stock Summary (`/api/v1/summary/daily`)
- **Status:** **PASS** (`3455 ms`)
- **Provider:** `gemini-3.5-flash-lite`, `fallback_applied: false`, `guardrail_status: passed`
- **Hasil:** Total 4 barang (1 habis, 2 menipis, 1 aman); ringkasan dan rekomendasi sesuai payload pengujian.

---

## 3. Kendala, Penyelesaian, & Batasan
- **HTTP 401 Awal:** Diselesaikan dengan penyamaan `INTERNAL_API_KEY` lokal dan Railway (penyebab spesifik ketidakcocokan sebelumnya belum terkonfirmasi).
- **HTTP 404 `gemini-2.5-flash`:** Diselesaikan dengan mengganti `GEMINI_MODEL_NAME` dan `GEMINI_CHATBOT_MODEL_NAME` ke `gemini-3.5-flash-lite` (selama gangguan sebelumnya, *deterministic fallback* menjaga layanan tetap merespons).
- **Batasan & Outstanding:** Pengujian memakai payload inventaris uji (bukan database aktual end-to-end). Integrasi Backend Express & Frontend online, deployment ML online (tanggung jawab Husain), serta konfigurasi `ML_API_URL` di Railway masih menjadi *outstanding tasks*.
