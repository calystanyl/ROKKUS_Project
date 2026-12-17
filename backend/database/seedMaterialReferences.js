/**
 * Import kandidat referensi produk publik (346 record) ke tabel khusus.
 * Tidak mengubah items, stok, atau stock_transactions.
 *
 * Jalankan: npm run seed:material-references
 */
const fs = require('fs');
const path = require('path');
const pool = require('../src/config/db');

const dataPath = path.join(__dirname, 'data', 'referensi_produk_bahan_baku_publik_346.json');

async function seedMaterialReferences() {
  const client = await pool.connect();
  try {
    const records = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
    await client.query('BEGIN');

    await client.query(`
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
      )
    `);
    await client.query('CREATE INDEX IF NOT EXISTS idx_material_product_references_material ON material_product_references(material_id)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_material_product_references_status ON material_product_references(decision_status)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_material_product_references_barcode ON material_product_references(barcode)');

    for (const row of records) {
      await client.query(
        `INSERT INTO material_product_references
          (reference_no, material_id, material_name, keyword, public_product_name,
           brand, barcode, product_category, listed_countries, source_dataset,
           product_url, decision_status, rokkus_usage_status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (material_id, source_dataset, reference_no)
         DO UPDATE SET
           material_name = EXCLUDED.material_name,
           keyword = EXCLUDED.keyword,
           public_product_name = EXCLUDED.public_product_name,
           brand = EXCLUDED.brand,
           barcode = EXCLUDED.barcode,
           product_category = EXCLUDED.product_category,
           listed_countries = EXCLUDED.listed_countries,
           product_url = EXCLUDED.product_url,
           decision_status = EXCLUDED.decision_status,
           rokkus_usage_status = EXCLUDED.rokkus_usage_status,
           updated_at = CURRENT_TIMESTAMP`,
        [
          row.reference_no, row.material_id, row.material_name, row.keyword,
          row.public_product_name, row.brand || null, row.barcode || null,
          row.product_category || null, row.listed_countries || null,
          row.source_dataset, row.product_url || null, row.decision_status,
          row.rokkus_usage_status || 'Belum dikonfirmasi oleh UMKM',
        ]
      );
    }

    const count = await client.query('SELECT COUNT(*)::int AS total FROM material_product_references');
    await client.query('COMMIT');
    console.log(`Referensi publik berhasil diimpor. Total record di tabel: ${count.rows[0].total}`);
    console.log('Tabel stok items dan transaksi tidak diubah.');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Gagal mengimpor referensi bahan baku:', error);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

seedMaterialReferences();
