# Draft Materi Laporan Capstone Asah 2026 — ROKKUS

## 1. Latar Belakang & Permasalahan
UMKM ROKKUS Mardani Raya membutuhkan sistem pemantauan stok harian yang akurat untuk mencegah kehabisan stok mendadak dan mempermudah pengambilan keputusan restock tanpa bergantung pada pencatatan manual semata.

## 2. Solusi yang Dikembangkan
Aplikasi web manajemen stok terintegrasi dengan:
- **Full-Stack Web (React + Express + PostgreSQL):** Pencatatan stok, transaksi masuk/keluar, dan dashboard.
- **Machine Learning (FastAPI + scikit-learn):** Klasifikasi status stok & forecasting 7 hari ke depan.
- **Generative AI (FastAPI + Gemini):** Ringkasan stok harian berbahasa Indonesia, analisis snapshot aktual, serta asisten chatbot inventaris dengan guardrails & deterministic fallback.
- **Notifikasi Telegram:** Peringatan otomatis saat stok berubah menjadi `MENIPIS` atau `HABIS`.

## 3. Hasil Pengujian & Keamanan
- **GenAI:** 145 passed, 0 failed, 0 skipped (`pytest tests/ -q`).
- **ML:** 96 passed, 0 failed, 0 skipped (`pytest -q`).
- **Backend Alert:** 11 passed, 0 failed, 0 skipped (`node --test`).
- **Frontend Build:** `vite build` berhasil.
- **Keamanan:** Sanitasi HTTP 500/503, penyensoran token Telegram (`[REDACTED]`), validasi input Pydantic, dan guardrails anti-halusinasi serta anti-prompt-injection.

## 4. Keterbatasan & Pengembangan Lanjutan
- Integrasi UI widget chatbot pada Frontend dan proxy JWT pada Backend.
- Perbandingan empiris minimal dua model LLM independen pada modul GenAI.
- Pengumpulan data transaksi aktual berkelanjutan untuk pelatihan ulang model ML pada data produksi.
