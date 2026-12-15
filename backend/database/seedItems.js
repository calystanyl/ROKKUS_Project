const pool = require('../src/config/db');

const initialItems = [
  // 1. Stok Utama Roti
  {
    kode_barang: 'RM001',
    nama_barang: 'Stok Roti Hijau Pandan',
    kategori: 'bahan_utama',
    satuan: 'pcs',
    stok_awal: 151,
    stok_terkini: 152,
    batas_minimum: 76,
    harga_jual: null,
    penanda: '',
  },

  // 2. Menu Roti Manis (16 Menu)
  { kode_barang: 'PR026', nama_barang: 'Pistachio Kunafa', kategori: 'Roti Manis', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 18000, penanda: 'Baru' },
  { kode_barang: 'PR001', nama_barang: 'Lotus Biscoff', kategori: 'Roti Manis', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 18000, penanda: 'Baru' },
  { kode_barang: 'PR002', nama_barang: 'Coklat Crunchy Keju', kategori: 'Roti Manis', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 14000, penanda: 'Best Seller' },
  { kode_barang: 'PR003', nama_barang: 'Coklat Crunchy Kacang', kategori: 'Roti Manis', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 15000, penanda: '' },
  { kode_barang: 'PR004', nama_barang: 'Nutella Keju', kategori: 'Roti Manis', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 18000, penanda: 'Best Seller' },
  { kode_barang: 'PR007', nama_barang: 'Srikaya', kategori: 'Roti Manis', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 11000, penanda: '' },
  { kode_barang: 'PR008', nama_barang: 'Coklat Crunchy', kategori: 'Roti Manis', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 11000, penanda: 'Best Seller' },
  { kode_barang: 'PR009', nama_barang: 'Keju', kategori: 'Roti Manis', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 11000, penanda: 'Best Seller' },
  { kode_barang: 'PR010', nama_barang: 'Strawberry', kategori: 'Roti Manis', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 11000, penanda: '' },
  { kode_barang: 'PR011', nama_barang: 'Blueberry', kategori: 'Roti Manis', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 11000, penanda: '' },
  { kode_barang: 'PR012', nama_barang: 'Tiramisu', kategori: 'Roti Manis', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 11000, penanda: '' },
  { kode_barang: 'PR013', nama_barang: 'Greentea', kategori: 'Roti Manis', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 12000, penanda: '' },
  { kode_barang: 'PR014', nama_barang: 'Kacang (Peanut Butter)', kategori: 'Roti Manis', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 12000, penanda: '' },
  { kode_barang: 'PR015', nama_barang: 'Nutella', kategori: 'Roti Manis', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 15000, penanda: 'Best Seller' },
  { kode_barang: 'PR016', nama_barang: 'Silverqueen', kategori: 'Roti Manis', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 18000, penanda: '' },
  { kode_barang: 'PR017', nama_barang: 'Ovomaltine', kategori: 'Roti Manis', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 20000, penanda: 'Best Seller' },

  // 3. Menu Roti Asin (8 Menu)
  { kode_barang: 'PR018', nama_barang: 'Telur Mayo', kategori: 'Roti Asin', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 11000, penanda: 'Best Seller' },
  { kode_barang: 'PR019', nama_barang: 'Sosis Mayo', kategori: 'Roti Asin', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 13000, penanda: '' },
  { kode_barang: 'PR020', nama_barang: 'Telor Sosis Mayo', kategori: 'Roti Asin', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 14000, penanda: 'Best Seller' },
  { kode_barang: 'PR021', nama_barang: 'Beef Mayo', kategori: 'Roti Asin', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 15000, penanda: '' },
  { kode_barang: 'PR022', nama_barang: 'Beef Sosis Mayo', kategori: 'Roti Asin', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 17000, penanda: '' },
  { kode_barang: 'PR023', nama_barang: 'Telur Beef', kategori: 'Roti Asin', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 18000, penanda: '' },
  { kode_barang: 'PR024', nama_barang: 'Double Beef', kategori: 'Roti Asin', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 19000, penanda: 'Best Seller' },
  { kode_barang: 'PR025', nama_barang: 'Telur Beef Sosis', kategori: 'Roti Asin', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 19000, penanda: 'Best Seller' },

  // 4. Menu Tambahan / Add-On (4 Menu)
  { kode_barang: 'AD001', nama_barang: 'Keju Slice', kategori: 'Tambahan', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 2000, penanda: '' },
  { kode_barang: 'AD002', nama_barang: 'Keju Parut', kategori: 'Tambahan', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 3000, penanda: 'Best Seller' },
  { kode_barang: 'AD003', nama_barang: 'Telur', kategori: 'Tambahan', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 3000, penanda: '' },
  { kode_barang: 'AD004', nama_barang: 'Selai Lain', kategori: 'Tambahan', satuan: 'pcs', stok_awal: 0, stok_terkini: 0, batas_minimum: 0, harga_jual: 3000, penanda: '' },

  // 5. Stok Topping (Bahan Baku)
  { kode_barang: 'BB003', nama_barang: 'Selai Coklat / Coklat Crunchy', kategori: 'topping', satuan: 'gram', stok_awal: 364, stok_terkini: 364, batas_minimum: 182, harga_jual: null, penanda: '' },
  { kode_barang: 'BB017', nama_barang: 'Keju Cheddar Parut', kategori: 'topping', satuan: 'gram', stok_awal: 504, stok_terkini: 504, batas_minimum: 252, harga_jual: null, penanda: '' },
  { kode_barang: 'BB004', nama_barang: 'Selai Nutella', kategori: 'topping', satuan: 'gram', stok_awal: 336, stok_terkini: 336, batas_minimum: 168, harga_jual: null, penanda: '' },
  { kode_barang: 'BB002', nama_barang: 'Selai Lotus Biscoff', kategori: 'topping', satuan: 'gram', stok_awal: 156, stok_terkini: 156, batas_minimum: 157, harga_jual: null, penanda: '' },
  { kode_barang: 'BB013', nama_barang: 'Telur Ayam', kategori: 'topping', satuan: 'kg', stok_awal: 37, stok_terkini: 38, batas_minimum: 39, harga_jual: null, penanda: '' },
];

const seedItems = async () => {
  try {
    await pool.query("ALTER TABLE items ADD COLUMN IF NOT EXISTS kode_barang VARCHAR(50)");
    await pool.query("ALTER TABLE items ADD COLUMN IF NOT EXISTS penanda VARCHAR(50) DEFAULT ''");
    await pool.query("ALTER TABLE items ADD COLUMN IF NOT EXISTS harga_jual NUMERIC(12, 2) DEFAULT NULL");
    await pool.query("ALTER TABLE items ADD COLUMN IF NOT EXISTS harga NUMERIC(12, 2) DEFAULT NULL");

    const existing = await pool.query('SELECT COUNT(*) FROM items');
    if (Number(existing.rows[0].count) > 0) {
      console.log('Tabel items sudah berisi data, gunakan seedFromDataScience.js untuk sinkronisasi penuh.');
      return;
    }

    for (const item of initialItems) {
      await pool.query(
        `INSERT INTO items (kode_barang, nama_barang, kategori, satuan, stok_awal, stok_terkini, batas_minimum, harga_jual, harga, penanda)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, $9)`,
        [
          item.kode_barang,
          item.nama_barang,
          item.kategori,
          item.satuan,
          item.stok_awal,
          item.stok_terkini,
          item.batas_minimum,
          item.harga_jual,
          item.penanda || '',
        ]
      );
    }
    console.log('Data awal stok roti, menu terbaru (termasuk Tambahan), dan topping berhasil dimasukkan ke PostgreSQL!');
  } catch (error) {
    console.error('Gagal seeding items:', error);
  } finally {
    await pool.end();
  }
};

seedItems();
