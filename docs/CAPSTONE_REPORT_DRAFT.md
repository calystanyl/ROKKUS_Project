# Draft Materi Laporan Capstone Asah 2026 — ROKKUS

## 1. Latar Belakang & Permasalahan
UMKM ROKKUS Mardani Raya membutuhkan sistem pemantauan stok harian yang akurat untuk mencegah kehabisan stok mendadak dan mempermudah pengambilan keputusan restock tanpa bergantung pada pencatatan manual semata.

## 2. Solusi yang Dikembangkan
Aplikasi web manajemen stok terintegrasi dengan:
- **Full-Stack Web (React + Express + PostgreSQL):** Pencatatan stok, transaksi masuk/keluar, dan dashboard.
- **Machine Learning (FastAPI + scikit-learn):** Klasifikasi status stok & forecasting 7 hari ke depan.
- **Generative AI (`ai/genai/`):**
  - **Model Generative AI (Aktif di Aplikasi Akhir):** `gemini-3.5-flash-lite` untuk Inventory Assistant Chatbot (`/api/v1/assistant/chat`) dan `gemini-3.8-flash` untuk Daily Stock Summary (`/api/v1/summary/daily`) & analisis snapshot (`/api/v1/summary/actual`), dilengkapi guardrails & deterministic fallback.
  - **Model Intent Classification (Dikembangkan, Tidak Aktif di Aplikasi Akhir):** `TF-IDF + MultinomialNB` (5 kelas, 54 sampel, akurasi uji 50% pada split 75/25; terbatas oleh ukuran dataset).
  - **RAG (Dikembangkan, Tidak Aktif di Aplikasi Akhir):** `TfidfVectorizer` + `ChromaDB` (`hnsw:space="cosine"`), sebelumnya untuk WhatsApp Chatbot.
- **Notifikasi Telegram:** Peringatan otomatis saat stok berubah menjadi `MENIPIS` atau `HABIS`.

## 3. Hasil Pengujian & Keamanan
- **GenAI:** 188 passed, 0 failed, 0 skipped (`pytest tests/ -q`).
- **Machine Learning:** 102 passed, 0 failed (`pytest -q`). Total AI: **290 passed**.
- **Backend:** 16 passed, 0 failed (`node --test tests/*.test.js`). Total akumulasi pengujian terpisah: **306 passed** (bukan ukuran akurasi model).
- **Deployment Online & Integrasi:** GenAI dan ML tersedia online di Railway; Backend lokal berhasil mengakses keduanya (22 barang, 22 predictions, 22 forecasts, Inventory Assistant dari PostgreSQL aktual, fallback Gemini, serta E2E transaksi keluar 152 → 49 pcs dengan Telegram multi-item & timeout `35000 ms` pada `f84b7f6`). Deployment Frontend dan Backend online belum terverifikasi.
- **ML:** 96 passed, 0 failed, 0 skipped (`pytest -q`).
- **Backend Alert:** 11 passed, 0 failed, 0 skipped (`node --test`).
- **Frontend Build:** `vite build` berhasil.
- **Keamanan:** Sanitasi HTTP 500/503, penyensoran token Telegram (`[REDACTED]`), validasi input Pydantic, dan guardrails anti-halusinasi serta anti-prompt-injection.

## 4. Keterbatasan & Pengembangan Lanjutan
- Integrasi UI widget chatbot pada Frontend dan proxy JWT pada Backend.
- Evaluasi empiris 12 skenario telah dijalankan (`gemini-3.8-flash` vs `gemini-3.5-flash-lite`; `gemini-2.5-flash` dicatat sebagai riwayat gagal `404 NOT_FOUND`). `gemini-3.5-flash-lite` mencatat API success 10/10, tanpa fallback 10/10, akurasi 9/10 automated (10/10 manual review), dan latensi rata-rata 0.55 detik.
- Pengumpulan data transaksi aktual berkelanjutan untuk pelatihan ulang model ML pada data produksi.
