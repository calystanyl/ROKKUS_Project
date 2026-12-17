-- Katalog referensi produk publik untuk memetakan atribut bahan baku ROKKUS.
-- Tabel ini TIDAK menyimpan stok/transaksi dan tidak menimpa tabel items.
CREATE TABLE IF NOT EXISTS material_product_references (
    id BIGSERIAL PRIMARY KEY,
    reference_no INTEGER NOT NULL,
    material_id VARCHAR(10) NOT NULL,
    material_name VARCHAR(150) NOT NULL,
    keyword TEXT,
    public_product_name TEXT NOT NULL,
    brand TEXT,
    barcode VARCHAR(64),
    product_category TEXT,
    listed_countries TEXT,
    source_dataset VARCHAR(100) NOT NULL,
    product_url TEXT,
    decision_status VARCHAR(80) NOT NULL,
    rokkus_usage_status VARCHAR(100) NOT NULL DEFAULT 'Belum dikonfirmasi oleh UMKM',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (material_id, source_dataset, reference_no)
);

CREATE INDEX IF NOT EXISTS idx_material_product_references_material
    ON material_product_references(material_id);
CREATE INDEX IF NOT EXISTS idx_material_product_references_status
    ON material_product_references(decision_status);
CREATE INDEX IF NOT EXISTS idx_material_product_references_barcode
    ON material_product_references(barcode);
