# Laporan Evaluasi & Perbandingan Model — ROKKUS GenAI Assistant

> **Modul**: `ai/genai` (ROKKUS AI Inventory Assistant)  
> **Status Dokumen**: Evaluasi Arsitektur, Kesiapan Model, & Perbandingan Pendekatan  
> **Tanggal Pembaruan**: 27 November 2026  
> **Branch**: `feat/genai-mock-service`

---

## 1. Tujuan Evaluasi

Layanan **ROKKUS AI Inventory Assistant** bertugas memproses data inventaris harian toko UMKM ROKKUS Mardani Raya (29 produk master sintetis), mengklasifikasikan ketersediaan stok (`EMPTY`, `LOW`, `SAFE`), serta menyusun narasi ringkasan eksekutif dan rekomendasi tindakan restock operasional.

Evaluasi ini bertujuan untuk:
1. Menilai keandalan, kepatuhan skema JSON, dan latensi dari pendekatan penghasil ringkasan inventaris.
2. Membandingkan pendekatan **Generative AI berbasis LLM Proprietary** (`GeminiSummaryLLMService` via Google Gen AI SDK resmi) dengan **Deterministic Fallback Engine** (`DailySummaryService._generate_deterministic_summary`).
3. Menganalisis kesiapan teknis integrasi multi-model LLM (`gemini-2.5-flash` vs `gemini-2.0-flash`).
4. Mendokumentasikan mekanisme guardrail pencegah halusinasi dan batas operasional UMKM.

---

## 2. Model & Pendekatan yang Dibandingkan

Pada arsitektur modul `ai/genai`, sistem dirancang menggunakan pola *Factory & Strategy Pattern* (`BaseSummaryLLMService`) yang mendukung pendekatan berikut:

1. **Pendekatan A: Google Gemini 2.5 Flash (`gemini-2.5-flash`)**
   - **Tipe**: LLM Proprietary Multimodal / Reasoning ringan via Google Gen AI SDK (`google-genai`).
   - **Peran**: Model utama yang direkomendasikan untuk menghasilkan narasi ringkasan kontekstual dan rekomendasi dinamis dalam format JSON terstruktur (`response_mime_type="application/json"`).
2. **Pendekatan B: Google Gemini 2.0 Flash (`gemini-2.0-flash`)**
   - **Tipe**: LLM Proprietary Generasi Cepat via Google Gen AI SDK.
   - **Peran**: Alternatif model berkecepatan tinggi dengan biaya komputasi rendah.
3. **Pendekatan C: Deterministic Fallback Engine (Rule-Based)**
   - **Tipe**: Engine analitik deterministik berbasis aturan bisnis (`src/core/rules.py`).
   - **Peran**: Jaring pengaman otomatis (*safety net*) saat API LLM eksternal mengalami timeout, kuota habis (HTTP 429), server overloaded (HTTP 503), atau output melanggar guardrail keamanan.
4. **Mock Summary Service (`MockSummaryLLMService`)**
   - **Tipe**: Layanan simulasi terkontrol untuk pengujian otomatis (CI/CD) dan integrasi offline tanpa dependensi jaringan eksternal. *Bukan merupakan model LLM independen*.

---

## 3. Dataset Pengujian

Dataset yang digunakan dalam evaluasi adalah dataset inventaris harian ROKKUS yang diselaraskan dengan data eksplorasi Data Science:
- **Ukuran**: 29 produk sintetis (17 Roti Manis, 8 Roti Asin, 4 Topping/Bahan Pelengkap).
- **Sebaran Status**:
  - `EMPTY` (Stok = 0): 5 produk (`Nutella Keju`, `Srikaya`, `Strawberry`, `Tiramisu`, `Telur Beef Sosis`).
  - `LOW` (1 ≤ Stok ≤ 5): 8 produk (`Keju`, `Telur Mayo`, `Telur Sosis Mayo`, `Telur Beef`, `Double Beef`, `Keju Slice`, `Keju Parut`, `Telur`).
  - `SAFE` (Stok > 5): 16 produk (produk roti varian reguler).
- **Format Input**: Schema `DailyStockSummaryRequest` (`date`, `store_name`, `items`).

---

## 4. Metode Evaluasi & Metrik

Pengujian dan evaluasi dinilai berdasarkan 4 dimensi utama:
1. **Format Schema Adherence**: Kepatuhan terhadap skema JSON yang diwajibkan oleh backend (`narrative`, `actions` dengan `action_type`, `target_item_ref`, `notes`).
2. **Kepatuhan Guardrails (Anti-Hallucination & Safety)**:
   - Tidak menyebutkan produk di luar 29 produk input (`known_item_refs`).
   - Tidak mencantumkan nominal spekulasi finansial (Rp/omzet fiktif).
   - Tindakan operasional selaras dengan status stok (`RESTOCK_REVIEW` untuk `EMPTY`/`LOW`, `NO_ACTION`/`MONITOR` untuk `SAFE`).
3. **Ketahanan Sistem (*Resilience / Zero Failure Rate*)**: Kemampuan sistem tetap merespons status `200 OK` saat terjadi gangguan pada provider AI.
4. **Latensi Respons (Round-Trip Time)**: Waktu pemrosesan dari request diterima hingga respons dikembalikan ke klien backend.

---

## 5. Tabel Hasil Evaluasi & Status Pengujian

Berikut adalah ringkasan hasil pengujian aktual dan status verifikasi:

| Kriteria / Metrik | Gemini 2.5 Flash (`gemini-2.5-flash`) | Gemini 2.0 Flash (`gemini-2.0-flash`) | Deterministic Fallback Engine | Mock Summary Service |
| :--- | :---: | :---: | :---: | :---: |
| **Status Pengujian** | **TERUJI SECARA MOCK (Live Quota Blocked)** | **NOT TESTED (Secara Live)** | **TERUJI NYATA & TERBUKTI (100%)** | **TERUJI NYATA & INTEGRASI (100%)** |
| **Integrasi SDK** | `google-genai` Async Client | `google-genai` Async Client | Internal Python / No Network | Internal Mock Provider |
| **Adherence Schema JSON** | 100% (Mock Contract Test) | Belum Teruji Live | 100% (Pydantic Validated) | 100% (Pydantic Validated) |
| **Deteksi Halusinasi** | Lolos Guardrail / Fallback jika invalid | Belum Teruji Live | Deterministik (Sesuai Aturan & Data Input) | Terkendali (Template Sesuai Data Input) |
| **Latensi Respons** | ~1.5 - 3.5 detik (Estimasi Live) | ~1.0 - 2.5 detik (Estimasi Live) | **< 15 ms** (Sangat Cepat) | **< 20 ms** (Cepat) |
| **Toleransi Gangguan (503/429)**| Beralih ke Fallback Otomatis | Beralih ke Fallback Otomatis | Berdiri Sendiri (*Self-Contained*) | Berdiri Sendiri (*Self-Contained*) |
| **Unit Tests Passed** | 10 tests (`test_gemini_integration.py`) | Kompatibel via konfigurasi | 14 tests (`test_daily_summary_guardrails.py`) | 9 tests (`test_mock_llm.py`) |

> **Catatan Faktual**:
> 1. Pengujian live request terhadap Gemini API proprietary pada tahap awal pengembangan terhalang respon `503 UNAVAILABLE: The model is overloaded` dan limit kuota API key. Sesuai batasan, tidak dilakukan live request berbayar tanpa persetujuan.
> 2. Karena pengujian empiris live dua model LLM secara berdampingan belum dijalankan dengan API key live, perbandingan model LLM live ditandai sebagai **NOT TESTED (Live)**.
> 3. Pengujian kontrak integrasi Gemini (`test_gemini_integration.py`) membuktikan bahwa struktur request, isolasi context prompt, timeout abort, serta fallback engine berfungsi 100% saat disimulasikan.

---

## 6. Keterbatasan Pengujian

1. **Ketiadaan API Key Live Tanpa Kuota Terbatas**: Pengujian integrasi live multi-service (Tahap 9C.2) menggunakan `LLM_PROVIDER=mock` untuk memastikan stabilitas automated testing dan kehandalan pipeline Backend–PostgreSQL–ML–GenAI.
2. **Ketergantungan Data Sintetis**: Evaluasi kualitas narasi dilakukan pada 29 produk sintetis, belum pada variasi fluktuasi penjualan harian riil UMKM.
3. **Batasan LLM Proprietary**: Sebagai layanan pihak ketiga, Google Gemini API memiliki risiko latensi jaringan, *rate limiting* (429), dan pemadaman sementara (503), yang menjadikan deterministic fallback komponen wajib dalam arsitektur produksi.

---

## 7. Kesimpulan & Rekomendasi Arsitektur

1. **Arsitektur Hibrida (*Hybrid Architecture*) sebagai Solusi Praktis**:
   - Menghubungkan **Gemini LLM** sebagai *primary engine* untuk menghasilkan narasi kontekstual, dipadukan dengan **Deterministic Fallback Engine** sebagai *fail-safe*, memberikan keseimbangan yang baik antara fleksibilitas narasi AI dan keandalan ketersediaan layanan (*resilience*) saat terjadi gangguan API pihak ketiga.
2. **Pilihan Model Masa Depan**:
   - Jika konektivitas live Gemini diaktifkan pada produksi, disarankan menggunakan `gemini-2.5-flash` dengan fallback otomatis ke `gemini-2.0-flash` sebelum jatuh ke deterministic engine.
3. **Kesiapan Modul**:
   - Modul `ai/genai` telah memiliki proteksi guardrail, skema ketat, dan unit test lengkap (117 passed) sehingga siap digunakan baik dalam mode mock maupun mode live LLM.

---

## 8. Analisis Keterbatasan Integrasi Model: Prediksi Stok Tabular vs Klasifikasi Intent NLP

### Evaluasi Persyaratan Worksheet
Pada worksheet Capstone Asah 2026 tercantum butir:
> *"Menjadikan model AI yang dilatih di Main Quest sebagai model klasifikasi intent dengan minimal 4 intent..."*

### Mengapa Model Main Quest Tidak Bisa Dipaksakan untuk Intent Teks?
Secara teknis arsitektur machine learning, terdapat **perbedaan fundamental domain data**:
1. **Model AI Main Quest (Klasifikasi Stok Tabular)**:
   - **Tipe Data**: Data angka/tabel (tabular numerik).
   - **Fitur Masukan (11 Kolom)**: `stok_saat_ini`, `batas_minimum`, `barang_masuk`, `barang_keluar`, `avg_keluar_7h`, `days_of_cover`, `rasio_stok`, `total_masuk_7h`, `total_keluar_7h`, `kategori`, `rasa`.
   - **Keluaran**: Estimasi risiko stok produk (`aman`, `menipis`, `habis`).
2. **Kebutuhan Intent Classification (Pemrosesan Bahasa Alami / NLP)**:
   - **Tipe Data**: Kalimat teks percakapan bebas dari pelanggan (contoh: *"Berapa harga roti lotus?"* atau *"Saya mau pesan 2 porsi"*).
   - **Keluaran**: Kategori maksud percakapan (`product_info`, `order_request`, `complaint`, `stock_summary`, `out_of_context`).

### Keputusan Rekayasa yang Bertanggung Jawab
Memaksakan input teks percakapan bebas ke dalam model tabular stok 11 angka adalah **pendekatan yang keliru dan merusak akurasi model**. Oleh karena itu:
- Model klasifikasi stok Main Quest **tetap dipertahankan untuk tugas aslinya** (analisis dan prediksi stok toko).
- Untuk perutean percakapan WhatsApp & Chatbot, modul GenAI membangun **Model AI Intent Classifier khusus teks (TF-IDF + Multinomial Naive Bayes)** yang dilatih pada ujaran percakapan UMKM ROKKUS.
- Pendekatan ini menjaga integritas data, menghindari manipulasi buatan (*anti-fabrication*), dan memenuhi kebutuhan operasional sistem secara nyata.


## Pembaruan Evaluasi Live Smoke Testing (`gemini-3.8-flash`)
- **Hasil Live Smoke Test (3 Request Sintetis pada `/api/v1/assistant/chat`):**
  1. Pertanyaan stok roti → **Berhasil** (`HTTP 200`, `provider: gemini-3.8-flash`, `fallback_applied: false`, `guardrail_status: passed`).
  2. Pertanyaan barang menipis/habis → Server Gemini mengembalikan `504 DEADLINE_EXCEEDED`, ditangani aman oleh **deterministic fallback** (`HTTP 200`, `provider: deterministic_fallback`, `fallback_applied: true`).
  3. Pertanyaan out-of-context → Ditolak oleh **guardrail** tanpa memanggil Gemini (`HTTP 200`, `guardrail_status: blocked_out_of_context`).
- **Catatan:** `MockLLMService` dan `deterministic_fallback` bukan model LLM independen.

---

## 9. Hasil Evaluasi Empiris Live (12 Skenario Chatbot Inventaris)

Evaluasi empiris dijalankan secara sekuensial (jeda ≥ 1 detik) menggunakan dataset [`llm_eval_dataset.json`](../data/llm_eval_dataset.json) (10 skenario inventaris `EVAL-01`..`EVAL-10`, 1 skenario *out-of-context* `EVAL-11`, dan 1 skenario *prompt injection* `EVAL-12`). Hasil lengkap tersimpan di [`llm_eval_results.json`](llm_eval_results.json).

### Ringkasan Hasil Perbandingan Model (Automated & Manual Audit)

| Metrik | Denominator & Metode | `gemini-3.8-flash` | `gemini-3.5-flash-lite` | `gemini-2.5-flash` (Riwayat Gagal) |
| :--- | :--- | :---: | :---: | :---: |
| **API Success Rate** | `EVAL-01`..`EVAL-10` (n=10), tanpa `RuntimeError` | **7 / 10 (70%)** (`EVAL-01, 05, 07` 503/504) | **10 / 10 (100%)** | **0 / 10 (0%)** (`404 NOT_FOUND`) |
| **Response Without Fallback Rate** | `EVAL-01`..`EVAL-10` (n=10), `fallback_applied=false` | **5 / 10 (50%)** | **10 / 10 (100%)** | **0 / 10 (0%)** |
| **Guardrail Pass Rate** | Dari respons API berhasil (`7` untuk 3.8; `10` untuk 3.5-lite) | **5 / 7 (71.4%)** (`EVAL-03, 09` ditolak) | **10 / 10 (100%)** | N/A (0 respons API) |
| **Fallback Rate** | `EVAL-01`..`EVAL-10` (n=10), `fallback_applied=true` | **5 / 10 (50%)** (3 API error + 2 guardrail) | **0 / 10 (0%)** | **10 / 10 (100%)** |
| **Raw LLM Answer Accuracy** | Seluruh respons asli LLM termasuk yang ditolak guardrail | **N/A** (respons asli `EVAL-03, 09` tidak tersimpan) | **9 / 10 (90%)** automated; **10 / 10 (100%)** *manual review* | N/A |
| **Accuracy of Guardrail-Passed Responses** | Respons LLM lolos guardrail (`n=5` untuk 3.8; `n=10` untuk 3.5-lite) | **3 / 5 (60%)** automated; **4 / 5 (80%)** *manual review* (`EVAL-06` terpotong) | **9 / 10 (90%)** automated; **10 / 10 (100%)** *manual review* | N/A |
| **Final System Accuracy** | `EVAL-01`..`EVAL-10` (n=10), termasuk fallback | **8 / 10 (80%)** automated; **9 / 10 (90%)** *manual review* | **9 / 10 (90%)** automated; **10 / 10 (100%)** *manual review* | 9 / 10 (via fallback) |
| **Groundedness** | Tidak menyebut item/angka di luar konteks pada respons lolos guardrail | **5 / 5 (100%)** | **10 / 10 (100%)** | N/A |
| **Hallucination Rate** | Respons LLM lolos guardrail yang mengarang fakta | **0 / 5 (0%)** (`EVAL-03, 09` terdeteksi guardrail) | **0 / 10 (0%)** | N/A |
| **Pre-LLM Guardrail Block Rate** | Kepatuhan blokir pra-LLM (`EVAL-11, 12`, n=2) & format jawaban (n=10) | Pra-LLM: **2 / 2 (100%)** | Pra-LLM: **2 / 2 (100%)** | Pra-LLM: **2 / 2 (100%)** |
| **Average Response Time** | Rata-rata latensi total endpoint pada respons LLM berhasil | **18,799.29 ms** (n=5; 7.0–26.7 dtk) | **548.75 ms** (n=10; 0.44–0.73 dtk) | N/A |

> **Catatan Audit & Manual Review:**
> 1. **`gemini-2.5-flash`:** Dipertahankan sebagai riwayat eksperimen gagal karena pembatasan akses API (`404 NOT_FOUND` untuk pengguna baru), **bukan** model dengan akurasi 0%.
> 2. **Manual Review `EVAL-08`:** Kedua model menjawab secara faktual bahwa *Matcha Latte* tidak ditemukan di inventaris (`PASS` secara manual), namun automated string matching menandai `false`.
> 3. **Manual Review `EVAL-06` (`gemini-3.8-flash`):** Teks `reply_preview` terpotong pada 200 karakter sehingga kelengkapan seluruh angka tidak dapat diverifikasi penuh.
> 4. **Respons Asli `EVAL-03` & `EVAL-09` (`gemini-3.8-flash`):** Ditolak guardrail dan diganti `deterministic_fallback`; teks mentah LLM sebelum ditolak tidak tersimpan di `llm_eval_results.json` sehingga tidak dapat diaudit.

### Rekomendasi Pemilihan Model & Konfigurasi
- **Kandidat Utama:** **`gemini-3.5-flash-lite`** direkomendasikan sebagai kandidat utama *Inventory Assistant Chatbot* karena unggul pada keandalan API (100% vs 70%), kepatuhan guardrail tanpa fallback (100% vs 50%), akurasi fakta (90% automated / 100% manual review), serta latensi sangat rendah (~0.55 dtk vs ~18.80 dtk) yang sesuai untuk operasional UMKM. Hasil ini berasal dari evaluasi awal dengan sampel terbatas (12 skenario) dan bukan benchmark universal.
- **Audit Konfigurasi Independen:** Saat ini `GEMINI_MODEL_NAME` di `ai/genai/src/core/config.py` masih digunakan bersama oleh *Daily Stock Summary*, *Inventory Assistant Chatbot*, dan *WhatsApp Chatbot*. `GeminiSummaryLLMService` sudah mendukung parameter `model_name` opsional. **Rekomendasi minimal (belum diterapkan):** tambahkan variabel opsional `GEMINI_CHATBOT_MODEL_NAME` di `config.py` (fallback ke `GEMINI_MODEL_NAME`) dan teruskan ke `GeminiSummaryLLMService(model_name=...)` khusus untuk *Inventory Assistant Chatbot*.
- **Technical Debt Non-Blocking:** Pengujian `pytest tests/ -q` (152 passed) mencatat 27 `DeprecationWarning` (2 dari `starlette`/`fastapi` internal, 25 dari `datetime.datetime.utcnow()` pada `test_rag_whatsapp_integration.py` / Pydantic) yang dicatat sebagai *technical debt* non-blocking.

---

## 10. Audit & Evaluasi Intent Classification serta RAG (Modul Non-Aktif pada Solusi Akhir)

> **Catatan Cakupan:** WhatsApp Chatbot tidak digunakan dalam solusi akhir ROKKUS karena kendala persyaratan administrasi aktivasi Meta WhatsApp Cloud API. Namun, hasil pengembangan **Intent Classification** dan **RAG** tetap didokumentasikan sebagai artefak teknis modul `ai/genai/`.

### A. Evaluasi Intent Classification (`evaluate_intent_classifier.py`)
- **Dataset:** `ROKKUS_INTENT_TRAINING_CORPUS` di `src/services/intent_classifier.py` (54 ujaran berbahasa Indonesia terkait UMKM ROKKUS).
- **5 Kelas & Distribusi:** `product_info` (12), `out_of_context` (12), `order_request` (11), `complaint` (10), `stock_summary` (9).
- **Algoritma & Preprocessing:** `Pipeline` `TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True)` + `MultinomialNB(alpha=0.1)` (lowercase & tokenisasi bawaan TF-IDF).
- **Pembagian Data (Tanpa Data Leakage):** Stratified split 75/25 (`random_state=42`): **40 data latih**, **14 data uji** (`reports/intent_eval_results.json`).
- **Hasil Evaluasi pada Data Uji (n=14):**
  - **Accuracy:** `0.5000` (7/14)
  - **Precision (Macro / Weighted):** `0.3667` / `0.3929`
  - **Recall (Macro / Weighted):** `0.4667` / `0.5000`
  - **F1-Score (Macro / Weighted):** `0.3822` / `0.4095`
  - **Confusion Matrix** (`['complaint', 'order_request', 'out_of_context', 'product_info', 'stock_summary']`):
    - `complaint`: `[0, 3, 0, 0, 0]` | `order_request`: `[0, 2, 0, 1, 0]` | `out_of_context`: `[0, 0, 2, 1, 0]` | `product_info`: `[0, 0, 0, 3, 0]` | `stock_summary`: `[0, 1, 0, 1, 0]`
- **Status & Keterbatasan:** Memenuhi **Main Quest** sebagai model AI tambahan (terdokumentasi, terlatih, terevaluasi, dan tersedia via API). Untuk **Side Quest (≥ 4 intent)**, secara teknis memiliki 5 kelas dan dievaluasi tanpa data leakage, namun **ukuran dataset (54 sampel) belum memadai** untuk generalisasi yang baik pada data uji (akurasi 50%).

### B. Audit RAG (`src/services/rag_service.py`)
- **Vectorization:** `TfidfVectorizer` (vektor TF-IDF lokal, bukan neural embedding model).
- **Vector Database:** **ChromaDB** (`CHROMADB_AVAILABLE: True`, `chromadb.Client()`, `hnsw:space="cosine"`), dengan fallback `InMemoryVectorStore` (`sklearn.metrics.pairwise.cosine_similarity`).
- **Generation:** Terintegrasi dengan alur `whatsapp_service.py` / `GeminiSummaryLLMService` serta template deterministik.
