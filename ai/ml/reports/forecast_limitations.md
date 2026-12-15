# Keterbatasan Forecasting ML ROKKUS

Dokumen ini menjelaskan apa yang **sudah dievaluasi** dan apa yang **hanya proyeksi** pada
`POST /ml/forecast-stock`. Angka metrik lengkap ada di `models/forecast_metadata.json`
(dibuat otomatis oleh `train_and_evaluate_forecast()`).

## Yang dievaluasi langsung
- **Dataset**: `data/data-science/data/raw/transaksi_stok.csv` (300 transaksi, 29 SKU),
  didukung `stok_awal.csv` dan `dataset_produk_jadi_final.csv`.
- **Periode**: 30 hari (2026-09-01 s/d 2026-09-30), data sparse (median ~8 hari aktif per SKU).
- **Target evaluasi**: kebutuhan (`barang_keluar`) **hari berikutnya (t+1)**.
- **Metode**: chronological split (cutoff 2026-09-24), pembanding NaiveForecast dan MovingAverage7,
  metrik MAE, RMSE, WAPE.

## Yang BUKAN hasil evaluasi langsung
- **Horizon 7, 14, dan 30 hari adalah proyeksi**, bukan evaluasi langsung per horizon.
- Rumus proyeksi: `stok_masa_depan = max(0, stok_saat_ini - prediksi_keluar_harian(t+1) * horizon)`.
- Asumsi yang dipakai:
  1. Kebutuhan harian dianggap **tetap** sepanjang horizon.
  2. **Tidak ada stok masuk** di masa depan (tidak ada jadwal restock).
  3. Hari tanpa transaksi dianggap `barang_masuk = 0` dan `barang_keluar = 0`
     (asumsi; dataset tidak membedakan "tidak ada penjualan" dari "tidak dicatat").
- Model **belum tervalidasi** untuk horizon 7, 14, maupun 30 hari. Ketidakpastian membesar
  seiring horizon; hasilnya harus diperlakukan sebagai **estimasi**.

## Perilaku error API
Jika prediksi gagal, API **tidak** mengembalikan nilai default. Kode HTTP yang dipakai:

| Kondisi | Status |
|---|---|
| Horizon di luar 1-30 | 400 |
| Input tidak valid (validasi schema, atau item tidak dapat diproses) | 422 |
| Model forecasting tidak tersedia | 503 |
| Kesalahan internal tak terduga | 500 |

Jika salah satu item dalam batch gagal, seluruh request gagal dan `detail.id_barang`
menunjukkan item penyebabnya. Respons error tidak memuat `predicted_stock` maupun `predicted_status`.
