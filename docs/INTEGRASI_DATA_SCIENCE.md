# Integrasi Dashboard Data Science dengan Website FSD

Dokumen teknis Tahap 1. Status pengujian ada di bagian [Status Verifikasi](#status-verifikasi); jangan menganggap fitur lulus bila belum tertulis di sana.

## Arsitektur
- **Website FSD** (React + Vite, `frontend/`) dan **backend Express + PostgreSQL** (`backend/`) tidak diubah fungsinya.
- **Dashboard Data Science** (Streamlit, `data/data-science/rokkus-dashboard/`) berjalan sebagai aplikasi terpisah di port **8501**.
- Website menampilkannya lewat **iframe** pada menu **Dashboard Analitik** (`/analitik`). Setiap analisis punya `url_path` Streamlit tetap, sehingga tab React cukup mengganti `src` iframe.
- Dashboard Manajer FSD (`/dashboard`) dan Dashboard Analitik adalah dua halaman terpisah.

| Tab di website | Alamat Streamlit | File view |
|---|---|---|
| Kondisi Stok | `/kondisi-stok` | `views/stock_condition.py` |
| Produk Terlaris | `/produk-terlaris` | `views/best_sellers.py` |
| Pola Harian | `/penjualan-harian` | `views/daily_sales.py` |
| Perputaran Stok | `/perputaran-stok` | `views/stock_turnover.py` |
| Harga Bahan Baku | `/harga-bahan-baku` | `views/material_price.py` |

Logika hitung kelima analisis ada di `utils/analytics.py` (tanpa Streamlit, sehingga bisa diuji).

## Akses dan peran
Menu dan rute `/analitik` hanya untuk role **`manajer`**, mengikuti implementasi FSD: `ROLES.MANAJER` di `AppRoutes.jsx`, menu di cabang Manajer pada `DashboardLayout.jsx`, dan teks `AksesDitolak.jsx` ("analitik tingkat lanjut dikhususkan untuk Manajer"). Pemilik yang membuka `/analitik` diarahkan ke `/akses-ditolak`. Autentikasi dan role FSD tidak diubah.

> Catatan: `frontend/README.md` bagian "Akun Demo & Akses Peran" masih menyebut role lama (`pengelola`) dan tidak sesuai kode saat ini. Tidak diubah di Tahap 1.

Perlindungan ini berlaku di **frontend saja**. Aplikasi Streamlit di port 8501 tidak memeriksa JWT; siapa pun yang tahu alamat `http://host:8501` dapat membukanya langsung. Datanya sintetis dan hanya-baca, tetapi untuk produksi batasi akses jaringan atau letakkan di balik reverse proxy yang memeriksa autentikasi.

## Cara menjalankan (lokal)
Butuh: Node.js 18+, Python 3.10+. PostgreSQL hanya bila memakai mode API.

**1. Dashboard Data Science**
```bash
cd data/data-science/rokkus-dashboard
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
streamlit run app.py                                    # http://localhost:8501
```
**2. Frontend**
```bash
cd frontend
cp .env.example .env          # atur VITE_ANALYTICS_URL bila alamat Streamlit berbeda
npm install
npm run dev                   # http://localhost:5173
```
**3.** Login sebagai **Manajer** (mode mock: akun `manajer`, password bebas minimal 4 karakter), buka **Dashboard Analitik**.

**Mode API (opsional, backend + PostgreSQL):** di `frontend/.env` set `VITE_USE_MOCK=false` dan `VITE_API_BASE_URL=http://localhost:5000/api/v1` (backend memakai prefiks `/api/v1`; nilai `.../api` pada `.env.example` bawaan FSD tidak mencakup prefiks itu). Backend: lihat `backend/README.md` (`.env`, `schema.sql`, seed).

Bila Streamlit belum berjalan, halaman `/analitik` menampilkan pesan kesalahan berisi alamat dan perintah yang perlu dijalankan (bukan iframe kosong).

## Konfigurasi
| Variabel / file | Fungsi | Bawaan |
|---|---|---|
| `VITE_ANALYTICS_URL` (`frontend/.env`) | Alamat dasar Streamlit untuk iframe dan tombol "Buka dashboard lengkap" | `http://localhost:8501` |
| `.streamlit/config.toml` | Tema, `maxUploadSize`, matikan telemetri | sudah ada |
| `requirements.txt` dashboard | `streamlit>=1.40,<1.50`, `pandas>=2.1,<3`, `plotly>=5.24`, `jinja2>=3.1` | sudah ada |

Perubahan `.env` frontend membutuhkan restart `npm run dev`.

## Produksi
- Proxy yang menyajikan Streamlit **tidak boleh** mengirim `X-Frame-Options: DENY/SAMEORIGIN` atau CSP `frame-ancestors` yang melarang domain website, dan harus meneruskan WebSocket (`/_stcore/stream`).
- Website HTTPS membutuhkan Streamlit HTTPS (mixed content diblokir browser; halaman akan menampilkan pesan "belum dapat dihubungi").
- Build frontend membaca `VITE_ANALYTICS_URL` saat **build**, bukan saat runtime.

## Sumber data dan API existing
- Kelima analisis memakai CSV Data Science **sintetis** (1 s.d. 30 September 2026). Tiga CSV dashboard identik dengan `data/data-science/data/processed/` dan `transaksi_stok.csv` identik dengan `data/data-science/data/raw/` (diperiksa checksum oleh tes otomatis). `backend/database/seedFromDataScience.js` membaca berkas yang sama. Salinan di `data/*.csv` (root) tidak diperiksa.
- Dashboard **tidak memakai API operasional**: API dilindungi JWT (token tidak boleh diteruskan ke iframe lewat URL) dan tidak menyediakan penjualan per produk. Tidak ada database baru, tidak ada perubahan skema atau endpoint.
- Metodologi: dataset tidak punya kolom penjualan, jadi **stok KELUAR dipakai sebagai proxy penjualan**. "Estimasi nilai" = harga x unit keluar. Ambang perputaran (Cepat >= 2, Lambat < 1) adalah konvensi sederhana di `utils/analytics.py`.
- **Harga Bahan Baku:** dataset bahan baku tidak memiliki data harga. Halaman menampilkan keadaan kosong beserta kalkulator simulasi (harga diisi manual, tidak disimpan, berlabel DATA SIMULASI). Tidak ada harga yang dikarang.

## Perubahan Tahap 1
Ditambah: `frontend/src/pages/DashboardAnalitik.jsx`, `frontend/src/utils/analyticsEmbed.js` + `.test.js`, `data/data-science/rokkus-dashboard/utils/analytics.py`, lima view analisis (tabel di atas), `tests/` dashboard, dokumen ini.
Diubah (hanya penambahan): `frontend/src/routes/AppRoutes.jsx` (1 import + 1 rute), `frontend/src/layouts/DashboardLayout.jsx` (1 ikon + 1 menu Manajer), `frontend/.env.example` (`VITE_ANALYTICS_URL`), `frontend/package.json` (script `test`), `rokkus-dashboard/app.py` (navigasi 10 halaman, lima di antaranya ber-`url_path`; sebelumnya 5 halaman).
Tidak diubah: `backend/`, `ai/`, skema/seed database, halaman dan service FSD, dataset.

## Pengujian otomatis
```bash
cd frontend && npm test                                           # 6 tes Node (tab, URL, rute, role)
cd data/data-science/rokkus-dashboard && python -m unittest discover -s tests -v   # 16 tes
```
Tes Python: logika lima analisis pada data nyata + kasus tepi (data kosong, rata-rata stok 0, filter tanpa hasil), konsistensi CSV dashboard dengan sumber seed backend, dan struktur `app.py`. `test_views_smoke.py` menjalankan tiap view dengan **stub** Streamlit/Plotly bila keduanya tidak terpasang (dilewati bila terpasang); ini hanya jaring pengaman logika, **bukan** uji render Streamlit sungguhan.

## Status Verifikasi
| Item | Status |
|---|---|
| `node --test` analyticsEmbed (6 tes) | PASS (Node 22, sandbox) |
| `python -m unittest` dashboard (16 tes, pandas 3.0.6) | PASS (sandbox) |
| `py_compile` semua file `.py` dashboard | PASS |
| Pemeriksaan lintas-dataset bawaan DS (`run_checks`) | 20 PASS, 5 INFO, 0 FAIL |
| Resolusi import dan keseimbangan kurung file frontend yang diubah | PASS (pemeriksaan statis, bukan build) |
| `npm install`, `npm run build`, `npm run dev` | **BELUM DIUJI** (sandbox tanpa jaringan) |
| `pip install` dan `streamlit run app.py`, render kelima halaman | **BELUM DIUJI** |
| Iframe memuat Streamlit di browser; login Manajer vs Pemilik | **BELUM DIUJI** |
| Kompatibilitas dengan pandas 2.x (`requirements` membatasi `<3`) | **BELUM DIUJI** (tes dijalankan di pandas 3.0.6) |
| Backend / PostgreSQL / mode API | **BELUM DIUJI** (tidak disentuh) |

## Daftar uji manual (Tahap 2)
1. `npm install && npm run build` selesai tanpa error; `npm run dev` terbuka.
2. `pip install -r requirements.txt` berhasil; `streamlit run app.py` terbuka tanpa traceback.
3. Buka langsung lima alamat: `:8501/kondisi-stok`, `/produk-terlaris`, `/penjualan-harian`, `/perputaran-stok`, `/harga-bahan-baku`. Semua tampil tanpa pesan error merah; grafik muncul.
4. Login **Manajer**: menu Dashboard Analitik muncul; lima tab berpindah dan masing-masing memuat halaman yang benar di iframe.
5. Login **Pemilik**: menu Dashboard Analitik tidak ada; mengetik `/analitik` di URL berakhir di `/akses-ditolak`. Belum login: diarahkan ke `/login`.
6. Matikan Streamlit lalu buka `/analitik`: muncul pesan kesalahan + tombol Coba Lagi; nyalakan lagi, klik Coba Lagi: iframe tampil.
7. Tombol "Buka dashboard lengkap" membuka Streamlit di tab baru.
8. Dengan `?embed=true`, periksa apakah tampilan di iframe rapi (header/footer tersembunyi, sidebar tidak mengganggu) dan tidak ada scroll ganda. Perilaku sidebar Streamlit pada mode embed **belum diverifikasi**.
9. Tampilan mobile/sempit: iframe tidak meluap.
10. Regresi FSD: Dashboard Manajer, Riwayat, Stok Topping (Manajer); Daftar Stok, Catat Transaksi, Riwayat, Stok Topping (Pemilik) berjalan seperti sebelumnya.
11. Tinjau isi kelima analisis bersama anggota tim Data Science: view di repo ini **tidak ada** sebelum Tahap 1 dan ditulis ulang dari dataset yang tersedia; definisi (proxy penjualan, ambang perputaran) perlu persetujuan mereka.
12. (Opsional) Mode API: `VITE_USE_MOCK=false` dengan backend dan PostgreSQL berjalan.

## Pemecahan masalah
| Gejala | Penyebab / tindakan |
|---|---|
| Halaman `/analitik` menampilkan "belum dapat dihubungi" | Streamlit mati, port/URL salah, atau mixed content (HTTPS website, HTTP Streamlit). Periksa `VITE_ANALYTICS_URL` dan `curl http://localhost:8501/_stcore/health` (harus `ok`). |
| Iframe putih/ditolak di produksi | Proxy mengirim `X-Frame-Options`/`frame-ancestors` yang melarang domain website. |
| `ModuleNotFoundError: plotly/streamlit` | `pip install -r requirements.txt` di virtualenv yang sama dengan `streamlit run`. |
| Perubahan `.env` tidak terbaca | Restart `npm run dev`. |
| Port 8501 terpakai | `streamlit run app.py --server.port 8502` dan samakan `VITE_ANALYTICS_URL`. |
