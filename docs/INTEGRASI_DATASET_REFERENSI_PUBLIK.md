# Integrasi Dataset Referensi Publik Bahan Baku ROKKUS

## Tujuan integrasi
Dataset referensi publik yang telah dikonsolidasikan (346 kandidat, 13 kolom; 17 ID memiliki kandidat aktif) kini dihubungkan ke:
1. Frontend React melalui halaman **Referensi Bahan Baku**.
2. Backend PostgreSQL melalui tabel `material_product_references` dan API read-only.
3. Dashboard Data Science Streamlit melalui halaman **Referensi Bahan Baku Publik**.
4. Layanan RAG WhatsApp/GenAI sebagai dokumen referensi kandidat, dengan metadata status verifikasi.

## Cakupan kandidat
- 346 kandidat aktif setelah record `JANGAN GUNAKAN` dipisahkan.
- Kandidat aktif mencakup 17 ID bahan baku.
- BB001 (Roti Kukus Hijau Polos) belum memiliki kandidat aktif yang cocok; record yang tidak sesuai tetap berada di dataset audit lengkap, bukan katalog aktif.

## Prinsip pemisahan data
Dataset publik hanya berisi kandidat identitas/atribut produk: nama bahan ROKKUS, produk publik, merek, barcode, kategori, negara yang tercantum, sumber, URL, dan status validasi.

Dataset publik TIDAK berisi stok awal, stok masuk, stok keluar, stok akhir, batas minimum, harga beli aktual, atau transaksi ROKKUS. Karena itu:
- Jangan mengganti angka stok/transaksi sintetis dengan data katalog publik.
- Angka stok dan transaksi tetap dikelola oleh modul stok/transaksi dan harus diganti dengan data operasional UMKM saat tersedia.
- Tabel `items` dan `stock_transactions` tidak dihapus atau diubah oleh proses impor referensi.
- Semua merek/SKU dalam katalog tetap kandidat sampai dikonfirmasi UMKM.

## File yang ditambahkan
- `data/data-science/data/reference/referensi_produk_bahan_baku_publik_346.csv`
- `data/data-science/data/reference/referensi_produk_bahan_baku_publik_346.json`
- `data/data-science/rokkus-dashboard/data/referensi_produk_bahan_baku_publik_346.csv`
- `data/data-science/rokkus-dashboard/views/material_reference.py`
- `backend/database/data/referensi_produk_bahan_baku_publik_346.json`
- `backend/database/migration_material_product_references.sql`
- `backend/database/seedMaterialReferences.js`
- `backend/src/controllers/materialReferenceController.js`
- `backend/src/routes/materialReferenceRoutes.js`
- `frontend/src/data/referensiProdukBahanBaku.json`
- `frontend/src/services/materialReferenceService.js`
- `frontend/src/pages/ReferensiBahanBaku.jsx`

## Cara menjalankan backend
Dari folder `backend`:
1. Pastikan konfigurasi PostgreSQL pada `.env` sudah benar.
2. Jalankan `npm install` bila dependencies belum terpasang.
3. Jalankan `npm run seed:material-references`.
   - Script membuat tabel `material_product_references` jika belum ada.
   - Script mengimpor/upsert kandidat secara idempotent.
   - Script tidak mengubah tabel `items` dan `stock_transactions`.
4. Jalankan backend dengan `npm run dev`.
5. Endpoint: `GET /api/v1/material-references`
   - Wajib login dengan role `pemilik` atau `manajer`.
   - Filter opsional: `material_id`, `status`, `q`, `page`, `limit`.

Contoh:
`GET /api/v1/material-references?material_id=BB004&q=Nutella&limit=100`

## Cara menjalankan frontend
- Mode demo/mock (default `VITE_USE_MOCK` selain `false`): halaman referensi membaca JSON publik yang dibundel di frontend.
- Mode backend (`VITE_USE_MOCK=false`): halaman referensi mengambil data dari endpoint backend; jalankan seed backend lebih dahulu.

Buka menu **Referensi Bahan Baku**. Menu tersedia untuk Pemilik dan Manajer (read-only).

## Cara menjalankan dashboard Data Science
Dari `data/data-science/rokkus-dashboard`:
`streamlit run app.py`

Buka halaman **Referensi Bahan Baku Publik**. Filter tersedia berdasarkan ID bahan, status, nama produk, merek, atau barcode.

## Validasi integrasi yang perlu dilakukan di lingkungan lokal
- [ ] Jalankan seed backend dan pastikan tabel berisi 346 record.
- [ ] Login sebagai Pemilik, buka Referensi Bahan Baku, cari merek/produk.
- [ ] Login sebagai Manajer, pastikan halaman dapat dilihat (tanpa hak ubah data).
- [ ] Set `VITE_USE_MOCK=false`, uji halaman melalui API.
- [ ] Jalankan Streamlit dan periksa filter serta unduh CSV.
- [ ] Uji GenAI/RAG dengan pertanyaan tentang kandidat produk; jawaban harus menyebut bahwa data masih kandidat publik.
- [ ] Pastikan stok dan transaksi tidak berubah setelah seed referensi.

## Catatan status
Integrasi kode dan file referensi sudah disiapkan di project. Keberhasilan koneksi PostgreSQL/API di komputer tim harus dikonfirmasi dengan menjalankan seed dan pengujian lokal karena file `.env`, database aktif, dan kredensial tidak termasuk dalam ZIP.
