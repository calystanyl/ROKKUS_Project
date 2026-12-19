# ROKKUS — Sistem Pengelolaan & Pemantauan Stok Harian UMKM

**ROKKUS** adalah aplikasi web pengelolaan dan pemantauan stok harian untuk **UMKM ROKKUS Mardani Raya** yang menggabungkan web full-stack, Machine Learning (klasifikasi & forecasting stok), Generative AI (ringkasan harian & asisten inventaris), analisis Data Science, serta notifikasi peringatan stok via Telegram.

---

## A. Project Overview
- **Permasalahan UMKM:** Pencatatan stok harian roti dan bahan baku masih rentan terlewat, tidak memiliki peringatan dini saat stok menipis/habis, dan belum memiliki ringkasan kondisi stok otomatis.
- **Target Pengguna:** Pemilik (*Owner*) dan Pengelola Stok (*Manager*) UMKM ROKKUS Mardani Raya.
- **Tujuan & Manfaat:** Memantau stok secara real-time melalui PostgreSQL, memberikan prediksi risiko & forecasting 7 hari (ML), menyusun ringkasan harian & tanya-jawab inventaris berbahasa Indonesia (GenAI), serta mengirim peringatan stok menipis/habis ke Telegram.

---

## B. Features & Status Implementasi

| Fitur | Status | Keterangan |
| :--- | :---: | :--- |
| Authentication & Role-Based Access (JWT) | **Terintegrasi** | Login Pemilik & Pengelola Stok (`backend/src/middlewares/authMiddleware.js`). |
| Dashboard Inventaris & Pengelolaan Stok | **Terintegrasi** | CRUD stok, pencatatan barang masuk/keluar, riwayat transaksi (`frontend/` + `backend/` + PostgreSQL). |
| Daily Stock Summary (`/api/v1/summary/daily`) | **Terintegrasi** | Ringkasan harian berbahasa Indonesia dengan guardrails & deterministic fallback (`ai/genai/`). |
| Analisis Snapshot Aktual (`/api/v1/summary/actual`) | **Modul Mandiri** | Membaca `data/final/hasil_analisis_stok.json` secara *read-only* tanpa mengarang nilai `null`. |
| Machine Learning (`/ml/predict-status`, `/ml/forecast-stock`) | **Terintegrasi** | Klasifikasi status stok & forecasting 7 hari (`ai/ml/`). |
| Inventory Assistant Chatbot (`/api/v1/assistant/chat`) | **Siap Integrasi** | Tersedia di `ai/genai/` dengan Gemini, guardrails, & fallback; menunggu proxy JWT Backend & widget Frontend. |
| Chatbot WhatsApp & RAG (`/api/v1/whatsapp/*`) | **Modul Mandiri** | RAG ChromaDB + 5-intent classifier + order extractor; belum diuji live Meta Cloud API. |
| Notifikasi Stok Telegram | **Terintegrasi** | Mengirim peringatan `MENIPIS`/`HABIS` via Telegram Bot API (`backend/src/services/telegramAlertService.js`). |

---

## C. Technology Stack
- **Frontend:** React, Vite, Tailwind CSS, Recharts (`frontend/`)
- **Backend:** Node.js, Express, `pg` (PostgreSQL), `axios`, `jsonwebtoken` (`backend/`)
- **Database:** PostgreSQL (`users`, `items`, `stock_transactions`, `ai_summaries`)
- **Machine Learning:** Python 3.12, FastAPI, scikit-learn `1.9.1`, pandas, joblib (`ai/ml/`)
- **Generative AI:** Python 3.12, FastAPI, Google Gen AI SDK (`google-genai`), ChromaDB, Pydantic (`ai/genai/`)
- **External API:** Google Gemini API (`gemini-3.8-flash`), Telegram Bot API (`sendMessage`)
- **Testing Tools:** `pytest` (ML & GenAI), `node --test` (Backend), `vite build` (Frontend)

---

## D. System Architecture

```mermaid
flowchart LR
    FE["React + Vite Frontend"] -->|JWT REST API| BE["Node.js + Express Backend"]
    BE <--> PG[("PostgreSQL")]
    BE -->|Notifikasi MENIPIS/HABIS| TG["Telegram Bot API"]
    BE -->|POST /api/v1/summary/daily| GENAI["GenAI FastAPI (:8002)"]
    GENAI -->|HTTP /ml/predict-status & /ml/forecast-stock| ML["ML FastAPI (:8001)"]
    GENAI -->|LLM Generation| GEM["Google Gemini API"]
    BE -.->|"Planned Proxy JWT -> /api/v1/assistant/chat"| GENAI
```

---

## E. Repository Structure
- `frontend/` — Antarmuka web React + Vite.
- `backend/` — REST API Express, koneksi PostgreSQL, dan layanan notifikasi Telegram.
- `ai/ml/` — Service FastAPI model klasifikasi stok & forecasting 7 hari.
- `ai/genai/` — Service FastAPI ringkasan harian, analisis aktual, chatbot inventaris, dan WhatsApp RAG.
- `data/` — Dataset Data Science (`data/data-science/`, `data/final/`).
- `docs/` — Dokumentasi laporan Capstone.

---

## F. Dataset
- **Dataset Sintetis (Prototipe Awal):** `data/data-science/data/processed/dataset_stok_rokkus_final.csv` (29 produk jadi) & `transaksi_stok.csv` (300 baris transaksi sintetis).
- **Dataset Aktual UMKM (`data/final/`):** `hasil_analisis_stok.json`, `analisis_stok_bahan_baku.csv`, `master_bahan_baku.csv`, dan `data_dictionary.csv` (5 bahan baku aktual periode `2026-12`, catatan `2026-12-07`, dengan stok fisik akhir `null` dan `status_prediksi: TIDAK_DILAKUKAN_DATA_HISTORIS_TIDAK_CUKUP`).

---

## G. AI Implementation
- **Machine Learning (`ai/ml/`):** Model klasifikasi status stok (`best_model.joblib`, versi `1.0.0`) dan model forecasting 7 hari (`forecast_model.joblib`, `forecast_v1`).
- **Generative AI (`ai/genai/`):** Menggunakan `gemini-3.8-flash` melalui `google-genai` SDK dengan prompt terisolasi (`<inventory_data>`), guardrails deterministik (anti-halusinasi angka/entitas/prediksi), serta *deterministic fallback* saat timeout/429/503/504.
- **RAG & Intent Classification:** ChromaDB (`hnsw:space: cosine`) + TF-IDF L2-normalized embedding serta `TF-IDF + LogisticRegression` (5 intent) untuk modul WhatsApp.

---

## H. Installation and Configuration
1. **Backend (`backend/`):** `npm install`, salin `.env.example` ke `.env`, jalankan `backend/database/schema.sql` pada PostgreSQL, lalu `npm start` (port `5000`).
2. **Frontend (`frontend/`):** `npm install`, salin `.env.example` ke `.env` (`VITE_USE_MOCK=false`), lalu `npm run dev`.
3. **ML Service (`ai/ml/`):** Buat `.venv`, `pip install -r requirements.txt`, lalu `uvicorn src.api:app --host 127.0.0.1 --port 8001`.
4. **GenAI Service (`ai/genai/`):** Buat `.venv`, `pip install -r requirements.txt`, atur `.env` (`LLM_PROVIDER=gemini`, `GEMINI_API_KEY`, `GEMINI_MODEL_NAME=gemini-3.8-flash`), lalu `uvicorn src.main:app --host 127.0.0.1 --port 8002`.

---

## I. API Documentation
- **Backend:** `GET /api/dashboard`, `GET/POST/PUT/DELETE /api/v1/stocks`, `POST /api/v1/transactions`.
- **ML (`:8001/ml/docs`):** `GET /ml/health`, `POST /ml/predict-status`, `POST /ml/forecast-stock`, `POST /ml/status`.
- **GenAI (`:8002/docs`):** `GET /api/v1/health`, `POST /api/v1/summary/daily`, `POST /api/v1/summary/actual`, `POST /api/v1/assistant/chat`, `GET/POST /api/v1/whatsapp/webhook`.
- **Dokumen Terkait:** [CHATBOT_INTEGRATION.md](ai/genai/docs/CHATBOT_INTEGRATION.md) | [TELEGRAM_ALERT.md](backend/TELEGRAM_ALERT.md)

---

## J. Testing and Evaluation
- **GenAI (`ai/genai/`):** `pytest tests/ -q` → **187 passed, 0 failed, 0 skipped**.
- **Machine Learning (`ai/ml/`):** `pytest -q` → **102 passed, 0 failed** (Total AI: **290 passed**, GenAI: **188 passed**).
- **Integrasi & Deployment Railway:** GenAI (`https://rokkusproject-production.up.railway.app`) dan ML (`https://rokkusproject-production-f03761f2.up.railway.app`) tersedia online di Railway. Pengujian Backend lokal → Railway memverifikasi Daily Stock Summary (22 barang), ML (22 classification predictions & 22 forecasts), Inventory Assistant dengan data PostgreSQL aktual, guardrails, prompt injection protection, fallback Gemini, serta transaksi barang keluar (`Roti Hijau Pandan` 152 → 49 pcs) yang tercermin di dashboard, chatbot, dan Telegram multi-item (timeout `35000 ms` pada `f84b7f6`). Deployment Frontend dan Backend online belum terverifikasi.
- **Evaluasi Empiris LLM (`ai/genai/reports/model_comparison.md`):** Perbandingan live 12 skenario antara `gemini-3.8-flash` (API success 7/10, tanpa fallback 5/10, akurasi LLM 3/5 = 60%, latensi rata-rata 18.80 dtk) dan `gemini-3.5-flash-lite` (API success 10/10, tanpa fallback 10/10, akurasi LLM 9/10 = 90%, latensi rata-rata 0.55 dtk); `gemini-2.5-flash` dicatat sebagai riwayat eksperimen gagal (`404 NOT_FOUND`).
- **Intent Classification & RAG (Artefak Modul Non-Aktif di Aplikasi Akhir):** Model Intent Classification (`TF-IDF + MultinomialNB`, 5 kelas: `product_info`, `order_request`, `complaint`, `stock_summary`, `out_of_context`; 54 sampel; split 75/25 menghasilkan akurasi uji **50%** karena keterbatasan ukuran dataset) dan RAG (`TfidfVectorizer` + `ChromaDB` `hnsw:space="cosine"` dengan fallback `InMemoryVectorStore` + Gemini) dikembangkan dalam Main Quest/modul GenAI, namun **tidak digunakan** dalam aplikasi akhir (WhatsApp Chatbot tidak diaktifkan karena kendala administrasi Meta). Solusi akhir tetap menggunakan **Inventory Assistant Chatbot** dan **Notifikasi Telegram**.
- **ML (`ai/ml/`):** `python -m pytest -q` → **96 passed, 0 failed, 0 skipped**.
- **Backend (`backend/`):** `node --test tests/*.test.js` → **16 passed, 0 failed** (termasuk Telegram multi-item alert; total akumulasi pengujian terpisah ketiga modul: **306 passed** — bukan satu *integrated test suite* dan bukan ukuran akurasi model). Catatan: `status_manual` topping pada Telegram dapat berbeda dari status numerik GenAI.
- **Frontend (`frontend/`):** `npm run build` (`vite build`) → **BERHASIL**.

---

## K. Limitations and Future Improvements
- Proxy JWT di Backend dan widget UI di Frontend untuk `/api/v1/assistant/chat` masih menjadi *outstanding task* Full-Stack.
- Endpoint *Catatan Harian* di Backend belum tersedia (Frontend menggunakan workaround `VITE_ENABLE_FINANCE=false`).
- Ketergantungan pada kuota/ketersediaan Gemini API (ditangani dengan *deterministic fallback*).

---

## L. Team and Contributions
Tim Capstone **A26-CS159 (ROKKUS)**: Data Science, Machine Learning, Generative AI, dan Full-Stack (Backend & Frontend).

---

## M. Deployment and Demo
- Status deployment cloud & link demo publik: **Pending** (saat ini dijalankan dan diuji pada lingkungan lokal).


---

## Unduhan Model Machine Learning

Artefak model Machine Learning ROKKUS tersedia melalui Google Drive:
🔗 **[Download Model ML ROKKUS (Google Drive)](https://drive.google.com/drive/folders/14hMasEnLQcziLKpnxq8Ct1g_tEx1K1BA?usp=sharing)**

- `best_model.joblib`: Model **Stock Classification** (`RandomForest`).
- `forecast_model.joblib`: Model **Stock Forecasting** (prediksi stok T+7).
- `metadata.json` & `forecast_metadata.json`: Metadata versi, fitur, dan metrik evaluasi model.

Untuk petunjuk penempatan file, pemuatan model (`joblib`), dan cara menjalankan layanan ML, lihat [ai/ml/README.md](ai/ml/README.md).
