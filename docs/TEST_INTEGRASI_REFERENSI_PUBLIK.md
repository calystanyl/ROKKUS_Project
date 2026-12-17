# Hasil Pemeriksaan Kode Integrasi Referensi Publik

Tanggal pemeriksaan: 9 Desember 2026

## Data
- File kandidat sumber: `DATASET_REFERENSI_KANDIDAT_346.csv`
- Record yang dibundel: 346
- Kolom sumber: 13
- ID bahan baku yang memiliki kandidat aktif: 17
- Status kandidat: 318 belum final, 25 perlu verifikasi format, 2 belum terverifikasi, 1 parsial.
- BB001 tidak memiliki kandidat aktif yang cocok; record yang ditolak tetap berada pada audit lengkap di luar katalog aktif.

## Pemeriksaan otomatis yang dijalankan
- [x] JSON kandidat dapat dibaca.
- [x] Jumlah record JSON = 346.
- [x] Kunci kandidat (material_id, source_dataset, reference_no) unik.
- [x] Tidak ada record berstatus `JANGAN GUNAKAN` dalam katalog aktif.
- [x] Syntax check Node.js untuk seed script, controller, route, dan entrypoint backend.
- [x] Syntax compile Python untuk halaman Streamlit dan layanan RAG.
- [x] Dokumen kandidat publik berhasil dimuat ke RAG: 346 dokumen.
- [x] JSX halaman referensi berhasil ditranspilasi untuk pemeriksaan sintaks.

## Belum dapat diuji dari sesi ini
- Koneksi ke PostgreSQL lokal/hosting karena file `.env` dan kredensial database tidak disertakan.
- Eksekusi `npm run seed:material-references` terhadap database aktif.
- Uji end-to-end login, endpoint API, dan tampilan browser.
- Build Vite penuh karena `node_modules` tidak disertakan pada ZIP sumber.

## Catatan penggunaan
Katalog publik terpisah dari tabel stok dan transaksi. Integrasi ini tidak mengubah jumlah stok, transaksi, penjualan, atau harga aktual. Semua merek dan produk masih berstatus kandidat sampai dikonfirmasi pihak UMKM.
