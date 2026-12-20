# ROKKUS Backend — REST API Pengelolaan Stok & Operasional Harian

**Capstone Asah 2026 | Tim A26-CS159**  
Use Case: Aplikasi Pengelolaan dan Pemantauan Stok Harian Terintegrasi pada UMKM **ROKKUS Mardani Raya**

---

## 1. Tech Stack & Peran Backend

Layanan backend berperan sebagai **REST API terpusat (`/api/v1`)** yang menghubungkan Frontend React, database PostgreSQL, layanan FastAPI **GenAI** & **ML**, serta **Telegram Bot API**.

| Komponen | Teknologi / Paket Aktual (`backend/package.json`) | Peran |
|---|---|---|
| Runtime & Web Framework | Node.js (≥ 18), Express `5.3.0`, `cors` `2.8.6` | Routing REST API `/api/v1`, middleware keamanan & error handling |
| Database Client | `pg` `8.23.1` (PostgreSQL ≥ 15) | Connection pooling lokal (`DB_*`) & cloud Neon (`DATABASE_URL` SSL) |
| Autentikasi & Keamanan | `jsonwebtoken` `9.0.3`, `bcryptjs` `3.0.3` | Login berbasis email, JWT 24 jam, RBAC (`pemilik` & `manajer`) |
| Validasi Input | `joi` `18.3.2` | Validasi skema payload request sebelum masuk controller |
| HTTP Client & Config | `axios` `1.21.1`, `dotenv` `18.0.10` | Integrasi ke FastAPI GenAI/ML & Telegram Bot API |
| Dev Tooling | `nodemon` `3.1.14`, `node:test` (bawaan Node) | Auto-reload development & unit testing otomatis |

---

## 2. Struktur Folder `backend/`

```text
backend/
├── README.md                                  ← Dokumentasi teknis Backend ini
├── TELEGRAM_ALERT.md                          ← Dokumentasi konfigurasi & uji Telegram Alert
├── WHATSAPP_ALERT.md                          ← Dokumentasi modul WhatsApp Alert (legacy/non-aktif)
├── .env.example                               ← Template variabel environment aman
├── package.json                               ← Dependencies & npm scripts (start, dev, seed)
├── database/
│   ├── schema.sql                             ← Skema utama & migrasi idempoten 7 tabel inti
│   ├── seedUsers.js                           ← Seeder akun peran pemilik & manajer (idempoten)
│   ├── seedFromDataScience.js                 ← Seeder utama dataset operasional DS + 50 item
│   ├── seedFromFrontend.js                    ← Seeder alternatif katalog & histori frontend
│   └── seedItems.js                           ← Seeder ringkas item master
├── src/
│   ├── index.js                               ← Entry point Express, registrasi route `/api/v1`, listener Telegram
│   ├── config/
│   │   └── db.js                              ← Konfigurasi PostgreSQL Pool (lokal & DATABASE_URL SSL)
│   ├── controllers/
│   │   ├── authController.js                  ← Login email, JWT, logout, current user
│   │   ├── stockController.js                 ← CRUD barang/menu, anti-duplikat, trigger & rekap Telegram
│   │   ├── transactionController.js           ← Transaksi masuk/keluar atomik & validasi satuan topping
│   │   ├── dashboardController.js             ← Ringkasan stok, orkestrasi GenAI/ML, cache 5 menit & fallback
│   │   ├── assistantController.js             ← Proxy JWT ke GenAI `/api/v1/assistant/chat` + fallback lokal
│   │   ├── dailyNoteController.js             ← Catatan Harian tutup toko & sinkronisasi bahan terhitung
│   │   └── financeController.js               ← Laporan Rekap Bulanan, ringkasan harian, & rekap stok bulanan
│   ├── middlewares/
│   │   ├── authMiddleware.js                  ← Verifikasi Bearer JWT & otorisasi peran (`pemilik`/`manajer`)
│   │   └── validateMiddleware.js              ← Middleware validasi skema Joi
│   ├── routes/                                ← Definisi seluruh route `/api/v1/*`
│   ├── services/
│   │   ├── telegramAlertService.js            ← Evaluasi stok kritis, rekap Telegram, & bot `/cekstok`/`/stok`
│   │   └── whatsappAlertService.js            ← Layanan WhatsApp Alert (legacy/non-aktif)
│   └── validations/
│       └── schemas.js                         ← Skema validasi Joi (login, stock, transaction, dailyNote, chat)
└── tests/
    ├── telegramAlertService.test.js           ← 11 unit test Telegram alert, format angka, rekap, & CRUD stok
    └── whatsappAlertService.test.js           ← 5 unit test WhatsApp alert (legacy)
```

---

## 3. Skema Database & Seeder

### Daftar Tabel PostgreSQL Aktual (7 Tabel)

| Tabel | Sumber Skema | Kolom Penting & Fungsi |
|---|---|---|
| `users` | `schema.sql` | `id`, `nama`, `username`, `email` (UNIQUE NOT NULL), `password_hash`, `role` (`pemilik` / `manajer`). |
| `items` | `schema.sql` | `id`, `kode_barang` (UNIQUE), `nama_barang`, `kategori`, `satuan`, `stok_awal`, `stok_terkini`, `batas_minimum` (`NUMERIC(12,2)`), `harga_jual`, `harga_beli`, `harga`, `penanda`, `status_manual` (`Aman`/`Hampir Habis`/`Habis`). |
| `stock_transactions` | `schema.sql` | `id`, `kode_transaksi` (UNIQUE), `item_id` (FK), `user_id` (FK), `tipe_transaksi` (`masuk`/`keluar`), `jumlah`, `stok_sebelum`, `stok_sesudah`, `harga_beli`, `total_nominal`, `tanggal_transaksi`, `catatan`. |
| `ai_summaries` | `schema.sql` | Riwayat ringkasan harian hasil Generative AI (`ringkasan`, `sumber`, `created_at`). |
| `daily_notes` | `schema.sql` | Catatan Harian tutup toko per `note_date` (JSONB `stok_bahan_terhitung`, `barang_kosong`, `pengeluaran`; `uang_cash`, `modal_kembalian_awal`, `transfer`, `roti_terjual` manual override). |
| `daily_financial_summaries` | `schema.sql` | Ringkasan penjualan & estimasi laba harian ternormalisasi, disinkronkan otomatis dari `daily_notes`. |
| `monthly_stock_recaps` | `schema.sql` | Rekap stok bulanan & analisis bahan baku per `(periode_bulan, kode_bahan_baku)` dengan relasi opsional `item_id`. |

`schema.sql` bersifat **idempoten** (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, dan sinkronisasi `setval` sequence `SERIAL` di akhir skrip).

### Skrip Seeder & Keamanan Data

| Skrip | Perintah | Fungsi & Pola Keamanan |
|---|---|---|
| `database/seedUsers.js` | `npm run seed` | Upsert akun peran `pemilik` dan `manajer` berbasis email (tanpa mengubah tabel stok/transaksi). |
| `database/seedFromDataScience.js` | `node database/seedFromDataScience.js` | Seeder utama: mengisi 50 item master (1 `bahan_utama`, 21 `topping`, 16 `Roti Manis`, 8 `Roti Asin`, 4 `Tambahan`), transaksi, catatan harian, ringkasan keuangan, dan rekap bulanan secara idempoten dalam transaksi `BEGIN`/`COMMIT`. Tidak ada `TRUNCATE` otomatis; pembersihan tabel operasional hanya aktif jika flag `--reset` diberikan secara eksplisit (tabel `users` tetap dipertahankan). |
| `database/seedFromFrontend.js` / `seedItems.js` | `node database/seedFromFrontend.js` | Seeder alternatif berbasis katalog frontend (mendukung `--reset` eksplisit tanpa menghapus `users` & `ai_summaries`). |

---

## 4. Konfigurasi Environment (`backend/.env`)

Salin `.env.example` menjadi `.env`. File `.env` diabaikan oleh `.gitignore` dan **tidak boleh di-commit**.

| Kelompok | Variabel | Contoh / Placeholder Aman | Keterangan |
|---|---|---|---|
| **Server & Auth** | `PORT` | `5000` | Port server Express (otomatis diisi Railway di cloud) |
| | `JWT_SECRET` | `<STRING_ACAK_AMAN>` | Kunci penandatanganan token JWT (masa berlaku 24 jam) |
| **PostgreSQL Lokal** | `DB_HOST`, `DB_PORT` | `localhost`, `5432` | Dipakai jika `DATABASE_URL` tidak diset |
| | `DB_USER`, `DB_PASSWORD`, `DB_NAME` | `postgres`, `<PASSWORD_DB_LOKAL>`, `rokkus_db` | Kredensial PostgreSQL lokal |
| **PostgreSQL Cloud** | `DATABASE_URL` | `<URL_NEON_POSTGRESQL>` | Jika diset, `src/config/db.js` otomatis memakai connection string ini dengan SSL (`rejectUnauthorized: false`) |
| **Integrasi AI & ML** | `GENAI_API_URL` | `http://127.0.0.1:8000` atau URL Railway GenAI | URL dasar layanan FastAPI GenAI (trailing slash dinormalisasi) |
| | `ML_API_URL` | `http://127.0.0.1:8001` atau URL Railway ML | URL dasar layanan FastAPI ML (fallback kondisional) |
| | `GENAI_INTERNAL_API_KEY` | `<KUNCI_INTERNAL_GENAI>` | Dikirim via header `X-Internal-API-Key` ke GenAI (fallback: `INTERNAL_API_KEY`) |
| | `ML_INTERNAL_API_KEY` | `<KUNCI_INTERNAL_ML>` | Dikirim via header `X-Internal-API-Key` ke ML (fallback: `INTERNAL_API_KEY`) |
| **Telegram Bot** | `TELEGRAM_ENABLED` | `false` / `true` | Mengaktifkan pengiriman notifikasi Telegram & listener bot |
| | `TELEGRAM_DRY_RUN` | `true` / `false` | `true` untuk simulasi tanpa HTTP nyata; `false` untuk kirim live |
| | `TELEGRAM_BOT_TOKEN` | `<TOKEN_BOT_TELEGRAM>` | Token dari `@BotFather` (otomatis disensor `[REDACTED]` pada log error) |
| | `TELEGRAM_CHAT_ID` | `<CHAT_ID_TUJUAN>` | Satu atau beberapa Chat ID tujuan (dipisahkan koma) |

---

## 5. Cara Menjalankan Secara Lokal

```powershell
# 1. Masuk ke folder backend & instal dependensi
cd backend
npm install

# 2. Salin template environment lalu lengkapi nilainya di .env
Copy-Item .env.example .env

# 3. Pastikan database PostgreSQL `rokkus_db` sudah dibuat, lalu jalankan migrasi SQL
#    (melalui psql / pgAdmin / SQL Editor):
#    - backend/database/schema.sql

# 4. Jalankan seeder yang dibutuhkan
npm run seed
node database/seedFromDataScience.js

# 5. Jalankan server
npm run dev    # mode development (nodemon)
# atau
npm start      # mode production
```

Verifikasi server aktif di `GET http://localhost:5000/api/v1/health` (harus mengembalikan HTTP `200` dengan `"Backend ROKKUS aktif"`).

---

## 6. Daftar Endpoint REST API (`/api/v1`)

Seluruh endpoint selain `/health`, `/auth/login`, dan `/auth/logout` membutuhkan header `Authorization: Bearer <jwt_token>`.

| Metode | Endpoint | Akses / Role | Fungsi Singkat |
|---|---|---|---|
| `GET` | `/api/v1/health` | Publik | Health check status server backend |
| `POST` | `/api/v1/auth/login` | Publik | Login berbasis email & kata sandi, mengembalikan token JWT & profil user |
| `GET` | `/api/v1/auth/me` | `pemilik`, `manajer` | Mengambil profil pengguna aktif dari payload JWT |
| `POST` | `/api/v1/auth/logout` | Publik / Klien | Konfirmasi logout sesi pengguna |
| `GET` | `/api/v1/stocks` | `pemilik`, `manajer` | Daftar seluruh stok & menu (dukung filter `?kategori=`) |
| `POST` | `/api/v1/stocks/notify-telegram` | `pemilik`, `manajer` | Mengirim rekap daftar stok kritis (habis/menipis) secara manual ke Telegram |
| `GET` | `/api/v1/stocks/:id` | `pemilik`, `manajer` | Detail satu barang berdasarkan `id` numerik atau `kode_barang` |
| `POST` | `/api/v1/stocks` | `pemilik` | Menambah barang/menu baru (cek anti-duplikat & auto-generate `kode_barang`) |
| `PUT` | `/api/v1/stocks/:id` | `pemilik` | Memperbarui data barang/menu/topping (`status_manual`, `penanda`, harga, stok) & memicu rekap Telegram saat kritis |
| `DELETE` | `/api/v1/stocks/:id` | `pemilik` | Menghapus barang/menu & menginvalidasi cache AI |
| `GET` | `/api/v1/transactions` | `pemilik`, `manajer` | Riwayat transaksi stok (dukung `?item_id=&tipe_transaksi=&from=&to=`) |
| `POST` | `/api/v1/transactions` | `pemilik` | Mencatat transaksi `masuk`/`keluar` secara atomik, memperbarui stok, & memicu rekap Telegram saat kritis |
| `GET` | `/api/v1/dashboard` | `pemilik`, `manajer` | Ringkasan stok fisik, transaksi terbaru, prediksi & forecast ML, serta ringkasan GenAI (dukung `?refresh_ai=true`) |
| `GET` | `/api/v1/dashboard/summary` | `pemilik`, `manajer` | Alias endpoint dashboard utama (kompatibilitas layanan frontend) |
| `GET` | `/api/v1/dashboard/ai-summary` | `pemilik`, `manajer` | Alias endpoint dashboard + ringkasan AI (dukung `?refresh_ai=true`) |
| `GET` | `/api/v1/dashboard/actual-analysis` | `pemilik`, `manajer` | Proxy ke GenAI `POST /api/v1/summary/actual` dengan fallback snapshot lokal `data/final/hasil_analisis_stok.json` |
| `POST` | `/api/v1/assistant/chat` | `pemilik`, `manajer` | Proxy JWT ke GenAI `POST /api/v1/assistant/chat` dengan konteks stok fisik PostgreSQL & fallback lokal |
| `GET` | `/api/v1/daily-notes/status` | `pemilik`, `manajer` | Status kelengkapan pencatatan harian 30 hari terakhir & pengeluaran topping hari ini |
| `GET` | `/api/v1/daily-notes/suggestions` | `pemilik`, `manajer` | Saran otomatis pos pengeluaran, bahan terhitung, dan tag barang kosong |
| `GET` | `/api/v1/daily-notes` | `pemilik`, `manajer` | Daftar catatan harian (dukung `?from=&to=`) |
| `GET` | `/api/v1/daily-notes/:date` | `pemilik`, `manajer` | Detail catatan harian untuk tanggal `YYYY-MM-DD` |
| `POST` | `/api/v1/daily-notes` | `pemilik` | Menyimpan/upsert catatan harian, menyinkronkan `daily_financial_summaries` & bahan terhitung |
| `PUT` | `/api/v1/daily-notes/:date` | `pemilik` | Memperbarui catatan harian (mendukung input manual `roti_terjual` untuk tanggal selain hari ini) |
| `GET` | `/api/v1/finance/monthly-report` | `pemilik`, `manajer` | Laporan Rekap Bulanan terpadu (`?month=YYYY-MM`) termasuk perbandingan bulan sebelumnya |
| `GET` | `/api/v1/finance/daily-summaries` | `pemilik`, `manajer` | Daftar ringkasan keuangan harian (`?from=&to=`) |
| `GET` | `/api/v1/finance/stock-recaps` | `pemilik`, `manajer` | Daftar rekap stok & analisis bahan baku bulanan (`?month=YYYY-MM`) |

---

## 7. Aturan Bisnis, Validasi & Integrasi Utama

- **Validasi Skema & Integritas Data:** Seluruh payload divalidasi dengan Joi (`src/validations/schemas.js`). Transaksi stok menggunakan `BEGIN` / `FOR UPDATE` / `COMMIT` / `ROLLBACK` dan menolak barang keluar yang melebihi `stok_terkini` (`400`).
- **Anti-Duplikat Menu & Kategori `Tambahan`:** `createStock` dan `updateStock` memblokir duplikat nama secara *case-insensitive* (`LOWER(TRIM(nama_barang))`) dengan pemisahan scope menu (`Roti Manis`, `Roti Asin`, `Tambahan`) vs bahan fisik. Transaksi item berkategori `Tambahan` (*add-on*) dicatat ke riwayat tanpa memotong stok roti utama (`Stok Roti Hijau Pandan`).
- **Satuan Topping & Status Manual:** Mendukung 4 satuan standar (`gram`, `kg`, `pack`, `toples`) dengan aturan konversi ketat hanya antar satuan berat (`gram` ↔ `kg`); pencampuran satuan kemasan (`pack`/`toples`) ditolak (`400`). Kolom `status_manual` (`Aman`, `Hampir Habis`, `Habis`) disimpan permanen di PostgreSQL.
- **Orkestrasi AI/ML (`dashboardController.js` & `assistantController.js`):**
  - Hanya mengirim inventaris fisik (`bahan_utama` dan `topping`, 22 item) dan mengecualikan varian menu (`Roti Manis`, `Roti Asin`, `Tambahan`).
  - Memakai `GENAI_API_URL` sebagai jalur utama tunggal dan `ML_API_URL` sebagai *fallback* kondisional, dengan header `X-Internal-API-Key`, `timeout` `35.000 ms` (siap *cold start* Railway), *cache* 5 menit (`?refresh_ai=true` & `invalidateAiCache()`), serta *single-flight lock* (`aiInFlightPromise`) untuk mencegah request ganda paralel.
  - Menyimpan narasi ringkasan harian ke `ai_summaries`, menjamin `Stok Roti Hijau Pandan` selalu berada di posisi pertama panel ML, dan membulatkan proyeksi stok ke bilangan bulat.
- **Notifikasi & Bot Telegram (`telegramAlertService.js`):**
  - Memantau transisi efektif (gabungan angka stok & `status_manual`) untuk kategori fisik (`bahan_utama` & `topping`), mengirim rekap terkelompok (`STOK HABIS` & `STOK MENIPIS`) tanpa angka `.00` saat terjadi eskalasi kritis dari `updateStock`, transaksi keluar, maupun `dailyNoteController`.
  - Listener *long-polling* otomatis (aktif saat `TELEGRAM_ENABLED=true`, `TELEGRAM_DRY_RUN=false`, dan `NODE_ENV !== 'test'`) melayani perintah **`/cekstok`** dan **`/stok`** dari `TELEGRAM_CHAT_ID`. Detail lengkap lihat [TELEGRAM_ALERT.md](TELEGRAM_ALERT.md).

---

## 8. Pengujian Otomatis (Unit Test)

Jalankan seluruh unit test backend dari root repositori:

```powershell
node --test backend/tests/telegramAlertService.test.js backend/tests/whatsappAlertService.test.js
```

| File Pengujian | Jumlah Tes | Cakupan |
|---|---:|---|
| `backend/tests/telegramAlertService.test.js` | **11 passed** | Evaluasi status `HABIS`/`MENIPIS`/`AMAN`, pencegahan duplikasi transisi, penerima `TELEGRAM_CHAT_ID`, mode *dry-run*, penyensoran token saat API gagal, format angka tanpa `.00`, alert topping (`stok_terkini` & `status_manual`), pengecualian kategori menu, builder rekap kritis, endpoint `POST /api/v1/stocks/notify-telegram`, dan regresi CRUD `stockController`. |
| `backend/tests/whatsappAlertService.test.js` | **5 passed** | Unit test modul WhatsApp alert (legacy). |

---

## 9. Deployment Produksi (Railway + Neon PostgreSQL)

- **Platform Backend:** **Railway** (`Root Directory: backend`, `Start Command: npm start`, *Auto-Deploy* dari branch `main`).
- **Database Cloud:** **Neon PostgreSQL** (terhubung melalui `DATABASE_URL` dengan SSL & *connection pooling* pada `src/config/db.js`).
- **Catatan Operasional:** Layanan cloud paket gratis/trial (Railway & Neon) dapat mengalami *sleep / cold start* setelah periode tidak aktif sehingga request pertama membutuhkan waktu 2–4 detik (timeout panggilan AI sudah disiapkan `35.000 ms`).

### URL Publik Produksi
- **Base API:** `https://rokkusproject-production-2c2e133a.up.railway.app/api/v1`
- **Health Check:** `https://rokkusproject-production-2c2e133a.up.railway.app/api/v1/health`
- **Integrasi AI Online (dikonfigurasi via Environment Variables Railway):**
  - `GENAI_API_URL`: `https://rokkusproject-production.up.railway.app`
  - `ML_API_URL`: `https://rokkusproject-production-f03761f2.up.railway.app`

### Hasil Smoke Test API Produksi (Postman)

| Endpoint | Status | Waktu & Ukuran | Hasil Ringkas |
|---|---|---|---|
| `GET /api/v1/health` | `200 OK` | `318 ms`, `416 B` | Mengembalikan `"Backend ROKKUS aktif"` |
| `POST /api/v1/auth/login` | `200 OK` | `3,08 s`, `849 B` | Mengembalikan `"Login berhasil"`, token JWT, dan data akun peran `pemilik` |
| `GET /api/v1/stocks` (*Bearer Token*) | `200 OK` | `2,02 s`, `16,5 KB` | Mengembalikan `"Data stok barang berhasil diambil"`, `total: 50` item (termasuk `RM001 - Stok Roti Hijau Pandan`) |
