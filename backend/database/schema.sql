-- ============================================================================
-- SKEMA DATABASE POSTGRESQL ROKKUS STOK (rokkus_db)
-- Selaras dengan Dataset Operasional & Hasil Analisis Data Science (data/)
-- ============================================================================

-- 1. Tabel Pengguna (Pemilik & Manajer)
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    nama VARCHAR(100) NOT NULL,
    username VARCHAR(50) UNIQUE NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('pemilik', 'manajer')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Migrasi idempoten kolom email pada tabel users
ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(100);
UPDATE users SET email = LOWER(username) || '@gmail.com' WHERE email IS NULL OR TRIM(email) = '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_uq ON users (LOWER(email));
ALTER TABLE users ALTER COLUMN email SET NOT NULL;

-- 2. Tabel Barang, Bahan Baku, Topping, & Varian Menu
CREATE TABLE IF NOT EXISTS items (
    id SERIAL PRIMARY KEY,
    kode_barang VARCHAR(50) UNIQUE,
    nama_barang VARCHAR(100) NOT NULL,
    kategori VARCHAR(50) NOT NULL,
    satuan VARCHAR(20) NOT NULL,
    stok_awal NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (stok_awal >= 0),
    stok_terkini NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (stok_terkini >= 0),
    batas_minimum NUMERIC(12, 2) NOT NULL DEFAULT 10 CHECK (batas_minimum >= 0),
    harga_jual NUMERIC(12, 2) DEFAULT NULL,
    harga_beli NUMERIC(12, 2) DEFAULT NULL,
    harga NUMERIC(12, 2) DEFAULT NULL,
    penanda VARCHAR(50) DEFAULT '',
    status_manual VARCHAR(30) DEFAULT 'Aman',
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Migrasi idempoten kolom baru & tipe desimal pada items
ALTER TABLE items ADD COLUMN IF NOT EXISTS kode_barang VARCHAR(50);
DROP INDEX IF EXISTS idx_items_kode_barang_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_items_kode_barang_uq ON items (kode_barang);
ALTER TABLE items ADD COLUMN IF NOT EXISTS harga_jual NUMERIC(12, 2) DEFAULT NULL;
ALTER TABLE items ADD COLUMN IF NOT EXISTS harga_beli NUMERIC(12, 2) DEFAULT NULL;
ALTER TABLE items ADD COLUMN IF NOT EXISTS harga NUMERIC(12, 2) DEFAULT NULL;
ALTER TABLE items ADD COLUMN IF NOT EXISTS penanda VARCHAR(50) DEFAULT '';
ALTER TABLE items ADD COLUMN IF NOT EXISTS status_manual VARCHAR(30) DEFAULT 'Aman';
ALTER TABLE items ALTER COLUMN stok_awal TYPE NUMERIC(12, 2) USING stok_awal::NUMERIC(12, 2);
ALTER TABLE items ALTER COLUMN stok_terkini TYPE NUMERIC(12, 2) USING stok_terkini::NUMERIC(12, 2);
ALTER TABLE items ALTER COLUMN batas_minimum TYPE NUMERIC(12, 2) USING batas_minimum::NUMERIC(12, 2);
UPDATE items SET harga_jual = harga WHERE harga_jual IS NULL AND harga IS NOT NULL;
UPDATE items SET harga = harga_jual WHERE harga IS NULL AND harga_jual IS NOT NULL;

-- 3. Tabel Riwayat & Ledger Transaksi Stok Masuk & Keluar
CREATE TABLE IF NOT EXISTS stock_transactions (
    id SERIAL PRIMARY KEY,
    kode_transaksi VARCHAR(50) UNIQUE,
    item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    tipe_transaksi VARCHAR(10) NOT NULL CHECK (tipe_transaksi IN ('masuk', 'keluar')),
    jumlah NUMERIC(12, 2) NOT NULL CHECK (jumlah > 0),
    stok_sebelum NUMERIC(12, 2) NOT NULL,
    stok_sesudah NUMERIC(12, 2) NOT NULL,
    harga_beli NUMERIC(12, 2) DEFAULT NULL,
    total_nominal NUMERIC(12, 2) DEFAULT NULL,
    tanggal_transaksi DATE DEFAULT CURRENT_DATE,
    catatan TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Migrasi idempoten kolom baru & tipe desimal pada stock_transactions
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS kode_transaksi VARCHAR(50);
DROP INDEX IF EXISTS idx_stock_transactions_kode_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_stock_transactions_kode_uq ON stock_transactions (kode_transaksi);
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS harga_beli NUMERIC(12, 2) DEFAULT NULL;
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS total_nominal NUMERIC(12, 2) DEFAULT NULL;
ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS tanggal_transaksi DATE;
UPDATE stock_transactions SET tanggal_transaksi = created_at::date WHERE tanggal_transaksi IS NULL;
UPDATE stock_transactions SET total_nominal = harga_beli WHERE total_nominal IS NULL AND harga_beli IS NOT NULL;
ALTER TABLE stock_transactions ALTER COLUMN jumlah TYPE NUMERIC(12, 2) USING jumlah::NUMERIC(12, 2);
ALTER TABLE stock_transactions ALTER COLUMN stok_sebelum TYPE NUMERIC(12, 2) USING stok_sebelum::NUMERIC(12, 2);
ALTER TABLE stock_transactions ALTER COLUMN stok_sesudah TYPE NUMERIC(12, 2) USING stok_sesudah::NUMERIC(12, 2);

-- 4. Tabel Riwayat Ringkasan Harian dari Generative AI
CREATE TABLE IF NOT EXISTS ai_summaries (
    id SERIAL PRIMARY KEY,
    ringkasan TEXT NOT NULL,
    sumber VARCHAR(50) DEFAULT 'generative_ai',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. Tabel Catatan Harian Operasional & Keuangan (Tutup Toko)
CREATE TABLE IF NOT EXISTS daily_notes (
    id SERIAL PRIMARY KEY,
    note_date DATE UNIQUE NOT NULL,
    stok_bahan_terhitung JSONB NOT NULL DEFAULT '[]'::jsonb,
    barang_kosong JSONB NOT NULL DEFAULT '[]'::jsonb,
    pengeluaran JSONB NOT NULL DEFAULT '[]'::jsonb,
    uang_cash NUMERIC(12, 2) NOT NULL DEFAULT 0,
    modal_kembalian_awal NUMERIC(12, 2) NOT NULL DEFAULT 0,
    transfer NUMERIC(12, 2) NOT NULL DEFAULT 0,
    roti_terjual NUMERIC(12, 2) DEFAULT NULL,
    catatan TEXT DEFAULT '',
    created_by VARCHAR(100) DEFAULT 'Pemilik ROKKUS',
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Migrasi idempoten kolom roti_terjual (manual override untuk tanggal selain hari ini)
ALTER TABLE daily_notes ADD COLUMN IF NOT EXISTS roti_terjual NUMERIC(12, 2) DEFAULT NULL;

-- 6. Tabel Ringkasan Penjualan & Keuangan Harian Ternormalisasi
-- Menampung data dari 04_ringkasan_penjualan_keuangan_2026-12-07.csv & sinkronisasi Catatan Harian
CREATE TABLE IF NOT EXISTS daily_financial_summaries (
    id SERIAL PRIMARY KEY,
    tanggal DATE UNIQUE NOT NULL,
    roti_dibawa NUMERIC(12, 2) DEFAULT 0,
    roti_terjual NUMERIC(12, 2) DEFAULT 0,
    uang_cash NUMERIC(12, 2) DEFAULT 0,
    modal_kembalian_awal NUMERIC(12, 2) DEFAULT 0,
    transfer NUMERIC(12, 2) DEFAULT 0,
    total_pengeluaran NUMERIC(12, 2) DEFAULT 0,
    total_omzet NUMERIC(12, 2) DEFAULT 0,
    estimasi_laba NUMERIC(12, 2) DEFAULT 0,
    rata_rata_per_roti NUMERIC(12, 2) DEFAULT 0,
    status_data VARCHAR(100) DEFAULT 'AKTUAL_DARI_CATATAN_UMKM',
    sumber_file VARCHAR(150) DEFAULT '04_ringkasan_penjualan_keuangan_2026-12-07.csv',
    catatan TEXT DEFAULT '',
    daily_note_id INTEGER REFERENCES daily_notes(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 7. Tabel Rekap Stok Bulanan & Analisis Bahan Baku Ternormalisasi
-- Menampung data dari rekap_stok_bulanan_aktual_2026-12.csv, analisis_stok_bahan_baku.csv, & dataset_bahan_baku_final.csv
CREATE TABLE IF NOT EXISTS monthly_stock_recaps (
    id SERIAL PRIMARY KEY,
    periode_bulan VARCHAR(7) NOT NULL,
    item_id INTEGER REFERENCES items(id) ON DELETE SET NULL,
    kode_bahan_baku VARCHAR(50) NOT NULL,
    nama_bahan_baku VARCHAR(100) NOT NULL,
    satuan VARCHAR(20) NOT NULL DEFAULT 'pcs',
    stok_minimum NUMERIC(12, 2) DEFAULT NULL,
    stok_awal NUMERIC(12, 2) DEFAULT NULL,
    total_masuk NUMERIC(12, 2) DEFAULT NULL,
    total_keluar NUMERIC(12, 2) DEFAULT NULL,
    stok_akhir NUMERIC(12, 2) DEFAULT NULL,
    rencana_pembelian_berikutnya NUMERIC(12, 2) DEFAULT NULL,
    cadangan NUMERIC(12, 2) DEFAULT NULL,
    rentang_beli_min NUMERIC(12, 2) DEFAULT NULL,
    rentang_beli_max NUMERIC(12, 2) DEFAULT NULL,
    stok_minimum_status VARCHAR(150) DEFAULT '',
    status_stok VARCHAR(100) DEFAULT '',
    status_analisis VARCHAR(100) DEFAULT '',
    tipe_data VARCHAR(30) DEFAULT 'AKTUAL',
    catatan TEXT DEFAULT '',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (periode_bulan, kode_bahan_baku)
);

-- Sinkronisasi sequence SERIAL agar INSERT baru tidak pernah mengalami duplicate primary key
SELECT setval(pg_get_serial_sequence('users', 'id'), COALESCE((SELECT MAX(id) FROM users), 1), EXISTS(SELECT 1 FROM users));
SELECT setval(pg_get_serial_sequence('items', 'id'), COALESCE((SELECT MAX(id) FROM items), 1), EXISTS(SELECT 1 FROM items));
SELECT setval(pg_get_serial_sequence('stock_transactions', 'id'), COALESCE((SELECT MAX(id) FROM stock_transactions), 1), EXISTS(SELECT 1 FROM stock_transactions));
SELECT setval(pg_get_serial_sequence('ai_summaries', 'id'), COALESCE((SELECT MAX(id) FROM ai_summaries), 1), EXISTS(SELECT 1 FROM ai_summaries));
SELECT setval(pg_get_serial_sequence('daily_notes', 'id'), COALESCE((SELECT MAX(id) FROM daily_notes), 1), EXISTS(SELECT 1 FROM daily_notes));
SELECT setval(pg_get_serial_sequence('daily_financial_summaries', 'id'), COALESCE((SELECT MAX(id) FROM daily_financial_summaries), 1), EXISTS(SELECT 1 FROM daily_financial_summaries));
SELECT setval(pg_get_serial_sequence('monthly_stock_recaps', 'id'), COALESCE((SELECT MAX(id) FROM monthly_stock_recaps), 1), EXISTS(SELECT 1 FROM monthly_stock_recaps));
