const fs = require('fs');
const path = require('path');
const pool = require('../src/config/db');

// Daftar hitam file referensi eksternal agar tidak pernah masuk ke tabel items
const EXCLUDED_REFERENCE_FILES = new Set([
  '02_master_346_dengan_scope_revisi.csv',
  '03_kandidat_referensi_publik_kategori_selai.csv',
  '04_arsip_kandidat_selai_tidak_relevan.csv',
  'referensi_produk_terseleksi.csv',
]);

const parseCsvLine = (line) => {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
};

const readCsv = (filePath) => {
  const baseName = path.basename(filePath);
  if (EXCLUDED_REFERENCE_FILES.has(baseName)) {
    throw new Error(`File referensi eksternal dilarang dimuat ke database: ${baseName}`);
  }
  const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  const headers = parseCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const values = parseCsvLine(line);
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx] !== undefined ? values[idx] : '';
    });
    return row;
  });
};

const toNullableNumber = (val) => {
  if (val === undefined || val === null) return null;
  const cleaned = String(val).replace(/[Rp\s,]/gi, '').trim();
  if (cleaned === '') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : null;
};

const toNonNegativeNumber = (val, fallback = 0) => {
  const parsed = toNullableNumber(val);
  return parsed !== null && parsed >= 0 ? parsed : fallback;
};

const normalizeStandardUnit = (rawUnit, isBread = false) => {
  if (isBread) return 'pcs';
  const u = String(rawUnit || '').trim().toLowerCase();
  if (u === 'g' || u === 'gr' || u === 'gram') return 'gram';
  if (u === 'kg' || u === 'kilogram') return 'kg';
  if (u === 'toples' || u === 'jar') return 'toples';
  if (u === 'pack' || u === 'slice' || u === 'pcs' || u === 'bungkus') return 'pack';
  return 'pack';
};

const normalizeManualStatus = (rawStatus) => {
  const s = String(rawStatus || '').trim().toLowerCase();
  if (s === 'habis') return 'Habis';
  if (s === 'menipis' || s === 'hampir habis') return 'Hampir Habis';
  return 'Aman';
};

// Daftar Menu Resmi Terbaru ROKKUS (16 Roti Manis + 8 Roti Asin + 4 Tambahan = 28 Menu)
const OFFICIAL_MENU_CATALOG = [
  // 1. Kategori Roti Manis (16 Menu)
  { code: 'PR026', name: 'Pistachio Kunafa', category: 'Roti Manis', price: 18000, tag: 'Baru' },
  { code: 'PR001', name: 'Lotus Biscoff', category: 'Roti Manis', price: 18000, tag: 'Baru' },
  { code: 'PR002', name: 'Coklat Crunchy Keju', category: 'Roti Manis', price: 14000, tag: 'Best Seller' },
  { code: 'PR003', name: 'Coklat Crunchy Kacang', category: 'Roti Manis', price: 15000, tag: '' },
  { code: 'PR004', name: 'Nutella Keju', category: 'Roti Manis', price: 18000, tag: 'Best Seller' },
  { code: 'PR007', name: 'Srikaya', category: 'Roti Manis', price: 11000, tag: '' },
  { code: 'PR008', name: 'Coklat Crunchy', category: 'Roti Manis', price: 11000, tag: 'Best Seller' },
  { code: 'PR009', name: 'Keju', category: 'Roti Manis', price: 11000, tag: 'Best Seller' },
  { code: 'PR010', name: 'Strawberry', category: 'Roti Manis', price: 11000, tag: '' },
  { code: 'PR011', name: 'Blueberry', category: 'Roti Manis', price: 11000, tag: '' },
  { code: 'PR012', name: 'Tiramisu', category: 'Roti Manis', price: 11000, tag: '' },
  { code: 'PR013', name: 'Greentea', category: 'Roti Manis', price: 12000, tag: '' },
  { code: 'PR014', name: 'Kacang (Peanut Butter)', category: 'Roti Manis', price: 12000, tag: '' },
  { code: 'PR015', name: 'Nutella', category: 'Roti Manis', price: 15000, tag: 'Best Seller' },
  { code: 'PR016', name: 'Silverqueen', category: 'Roti Manis', price: 18000, tag: '' },
  { code: 'PR017', name: 'Ovomaltine', category: 'Roti Manis', price: 20000, tag: 'Best Seller' },

  // 2. Kategori Roti Asin (8 Menu)
  { code: 'PR018', name: 'Telur Mayo', category: 'Roti Asin', price: 11000, tag: 'Best Seller' },
  { code: 'PR019', name: 'Sosis Mayo', category: 'Roti Asin', price: 13000, tag: '' },
  { code: 'PR020', name: 'Telor Sosis Mayo', category: 'Roti Asin', price: 14000, tag: 'Best Seller' },
  { code: 'PR021', name: 'Beef Mayo', category: 'Roti Asin', price: 15000, tag: '' },
  { code: 'PR022', name: 'Beef Sosis Mayo', category: 'Roti Asin', price: 17000, tag: '' },
  { code: 'PR023', name: 'Telur Beef', category: 'Roti Asin', price: 18000, tag: '' },
  { code: 'PR024', name: 'Double Beef', category: 'Roti Asin', price: 19000, tag: 'Best Seller' },
  { code: 'PR025', name: 'Telur Beef Sosis', category: 'Roti Asin', price: 19000, tag: 'Best Seller' },

  // 3. Kategori Tambahan (4 Add-On Menu)
  { code: 'AD001', name: 'Keju Slice', category: 'Tambahan', price: 2000, tag: '' },
  { code: 'AD002', name: 'Keju Parut', category: 'Tambahan', price: 3000, tag: 'Best Seller' },
  { code: 'AD003', name: 'Telur', category: 'Tambahan', price: 3000, tag: '' },
  { code: 'AD004', name: 'Selai Lain', category: 'Tambahan', price: 3000, tag: '' },
];

const OBSOLETE_MENU_NAMES = [
  'Coklat Keju',
  'Coklat Kacang',
  'Silverqueen Keju',
  'Ovomaltine Keju',
  'Telur Sosis Mayo',
  'Smoke Beef Keju',
  'Abon Sapi',
];

const LEGACY_PRODUCT_CODE_REMAP = {
  PR005: 'PR016', // Silverqueen Keju -> Silverqueen
  PR006: 'PR017', // Ovomaltine Keju -> Ovomaltine
};

// Satuan standar 4 topping (gram, kg, pack, toples) yang selaras dengan CSV operasional
const TOPPING_UNIT_BY_CODE = {
  RM002: 'toples', // Selai (Master UMKM)
  RM003: 'pack',   // Bungkus Roti
  RM004: 'pack',   // Butter/Margarine
  RM005: 'pack',   // Susu Kental Manis
  BB002: 'gram',
  BB003: 'gram',
  BB004: 'gram',
  BB005: 'gram',
  BB006: 'gram',
  BB007: 'gram',
  BB008: 'gram',
  BB009: 'gram',
  BB010: 'gram',
  BB011: 'gram',
  BB012: 'gram',
  BB013: 'kg',     // Telur Ayam
  BB014: 'pack',   // Sosis
  BB015: 'gram',   // Smoked Beef / Daging Sapi
  BB016: 'gram',   // Saus Mayones
  BB017: 'gram',   // Keju Cheddar Parut
  BB018: 'pack',   // Keju Slice
};

// Estimasi harga beli referensi per unit untuk bahan baku/topping
const TOPPING_REF_BUY_PRICE = {
  RM002: 35000,
  RM003: 25000,
  RM004: 18000,
  RM005: 14000,
  BB002: 75000,
  BB003: 45000,
  BB004: 85000,
  BB005: 32000,
  BB006: 78000,
  BB007: 30000,
  BB008: 28000,
  BB009: 30000,
  BB010: 35000,
  BB011: 35000,
  BB012: 34000,
  BB013: 29000,
  BB014: 36000,
  BB015: 38000,
  BB016: 15000,
  BB017: 26000,
  BB018: 22000,
};

// Pemetaan kode Add-On (AD001..AD004) pada transaksi_stok.csv ke item topping fisik
const ADDON_TO_TOPPING_CODE = {
  AD001: 'BB018', // Keju Slice
  AD002: 'BB017', // Keju Cheddar Parut
  AD003: 'BB013', // Telur Ayam
  AD004: 'RM002', // Selai
};

const SNAPSHOT_NAME_MAP = {
  beef: 'Beef',
  sosis: 'Sosis',
  'telur ayam': 'Telur Ayam',
  sq: 'Silverqueen',
  'keju slice': 'Keju Slice',
};

const upsertItem = async (client, item) => {
  // Cari berdasarkan kode_barang lebih dulu, lalu fallback ke nama_barang + kategori case-insensitive
  const existingRes = await client.query(
    `SELECT id FROM items
     WHERE kode_barang = $1
        OR (kode_barang IS NULL AND LOWER(nama_barang) = LOWER($2) AND LOWER(kategori) = LOWER($3))
     ORDER BY CASE WHEN kode_barang = $1 THEN 0 ELSE 1 END, id ASC
     LIMIT 1`,
    [item.kode_barang, item.nama_barang, item.kategori]
  );

  if (existingRes.rowCount > 0) {
    const id = existingRes.rows[0].id;
    await client.query(
      `UPDATE items
       SET kode_barang = $1,
           nama_barang = $2,
           kategori = $3,
           satuan = $4,
           stok_awal = $5,
           stok_terkini = $6,
           batas_minimum = $7,
           harga_jual = $8,
           harga_beli = $9,
           harga = $8,
           penanda = $10,
           status_manual = $11,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $12`,
      [
        item.kode_barang,
        item.nama_barang,
        item.kategori,
        item.satuan,
        item.stok_awal,
        item.stok_terkini,
        item.batas_minimum,
        item.harga_jual,
        item.harga_beli,
        item.penanda || '',
        item.status_manual || 'Aman',
        id,
      ]
    );
    return id;
  }

  const insertRes = await client.query(
    `INSERT INTO items
      (kode_barang, nama_barang, kategori, satuan, stok_awal, stok_terkini, batas_minimum, harga_jual, harga_beli, harga, penanda, status_manual)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $8, $10, $11)
     RETURNING id`,
    [
      item.kode_barang,
      item.nama_barang,
      item.kategori,
      item.satuan,
      item.stok_awal,
      item.stok_terkini,
      item.batas_minimum,
      item.harga_jual,
      item.harga_beli,
      item.penanda || '',
      item.status_manual || 'Aman',
    ]
  );
  return insertRes.rows[0].id;
};

const syncAllSequences = async (client) => {
  const tables = [
    'users',
    'items',
    'stock_transactions',
    'ai_summaries',
    'daily_notes',
    'daily_financial_summaries',
    'monthly_stock_recaps',
  ];
  for (const tbl of tables) {
    await client.query(
      `SELECT setval(
         pg_get_serial_sequence($1, 'id'),
         COALESCE((SELECT MAX(id) FROM ${tbl}), 1),
         EXISTS(SELECT 1 FROM ${tbl})
       )`,
      [tbl]
    );
  }
};

const seedFromDataScience = async () => {
  const shouldReset = process.argv.includes('--reset');
  const client = await pool.connect();

  try {
    const projectRoot = path.resolve(__dirname, '../..');
    const schemaPath = path.join(__dirname, 'schema.sql');

    // 1. Lokasi seluruh dataset operasional (mengecualikan file referensi publik 346/selai)
    const masterBahanFinalPath = path.join(projectRoot, 'data/final/master_bahan_baku.csv');
    const analisisStokFinalPath = path.join(projectRoot, 'data/final/analisis_stok_bahan_baku.csv');
    const hasilAnalisisJsonPath = path.join(projectRoot, 'data/final/hasil_analisis_stok.json');

    const bahanProcessedPath = path.join(
      projectRoot,
      'data/data-science/data/processed/dataset_bahan_baku_final.csv'
    );
    const produkProcessedPath = path.join(
      projectRoot,
      'data/data-science/data/processed/dataset_produk_jadi_final.csv'
    );
    const masterProdukRawPath = path.join(
      projectRoot,
      'data/data-science/data/raw/master_produk_rokkus.csv'
    );
    const transaksiRawPath = path.join(
      projectRoot,
      'data/data-science/data/raw/transaksi_stok.csv'
    );

    const revisiRoot = path.join(
      projectRoot,
      'data/data-science/revisi-data-bahan-baku'
    );
    const barangKeluarAktualPath = path.join(
      revisiRoot,
      '02_DATA_OPERASIONAL_AKTUAL/01_barang_keluar_aktual_2026-12-07.csv'
    );
    const pembelianTambahanAktualPath = path.join(
      revisiRoot,
      '02_DATA_OPERASIONAL_AKTUAL/02_pembelian_tambahan_aktual_2026-12-07.csv'
    );
    const snapshotStokAktualPath = path.join(
      revisiRoot,
      '02_DATA_OPERASIONAL_AKTUAL/03_snapshot_stok_item_lain_2026-12-07.csv'
    );
    const ringkasanKeuanganAktualPath = path.join(
      revisiRoot,
      '02_DATA_OPERASIONAL_AKTUAL/04_ringkasan_penjualan_keuangan_2026-12-07.csv'
    );
    const ledgerBahanBakuPath = path.join(
      revisiRoot,
      '03_TEMPLATE_DAN_SIMULASI/01_ledger_transaksi_stok_bahan_baku.csv'
    );
    const rekapStokBulananAktualPath = path.join(
      revisiRoot,
      '07_ANALISIS_STOK_AKTUAL/rekap_stok_bulanan_aktual_2026-12.csv'
    );

    // Baca seluruh dataset
    const masterBahanFinal = readCsv(masterBahanFinalPath);
    const analisisStokFinal = readCsv(analisisStokFinalPath);
    const hasilAnalisisJson = JSON.parse(fs.readFileSync(hasilAnalisisJsonPath, 'utf8'));
    const bahanProcessed = readCsv(bahanProcessedPath);
    const produkProcessed = readCsv(produkProcessedPath);
    const masterProdukRaw = readCsv(masterProdukRawPath);
    const transaksiRaw = readCsv(transaksiRawPath);
    const barangKeluarAktual = readCsv(barangKeluarAktualPath);
    const pembelianTambahanAktual = readCsv(pembelianTambahanAktualPath);
    const snapshotStokAktual = readCsv(snapshotStokAktualPath);
    const ringkasanKeuanganAktual = readCsv(ringkasanKeuanganAktualPath);
    const ledgerBahanBaku = readCsv(ledgerBahanBakuPath);
    const rekapStokBulananAktual = readCsv(rekapStokBulananAktualPath);

    await client.query('BEGIN');

    // Jalankan migrasi skema idempoten (tanpa menghapus tabel users)
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    await client.query(schemaSql);

    if (shouldReset) {
      await client.query('DELETE FROM monthly_stock_recaps');
      await client.query('DELETE FROM daily_financial_summaries');
      await client.query('DELETE FROM daily_notes');
      await client.query('DELETE FROM stock_transactions');
      await client.query('DELETE FROM items');
      console.log('Mode --reset aktif: tabel operasional dibersihkan (users tetap dipertahankan).');
    } else {
      // Bersihkan transaksi lama yang belum memiliki kode_transaksi dari seeder versi sebelumnya
      await client.query('DELETE FROM stock_transactions WHERE kode_transaksi IS NULL');
    }

    const usersRes = await client.query('SELECT id, nama, role FROM users ORDER BY id ASC');
    const pemilikUser =
      usersRes.rows.find((u) => u.role === 'pemilik') || usersRes.rows[0] || null;
    const defaultUserId = pemilikUser ? pemilikUser.id : null;
    const defaultUserName = pemilikUser ? pemilikUser.nama : 'Pemilik ROKKUS';

    // Map kode CSV -> item object { id, kode_barang, nama_barang, satuan, kategori, stok_awal, stok_terkini, harga_jual, harga_beli }
    const itemByCode = new Map();
    let upsertedItemsCount = 0;

    // ------------------------------------------------------------------------
    // A. Seed Bahan Baku Utama & Topping Operasional (BB001..BB018 + RM001..RM005)
    // ------------------------------------------------------------------------
    const snapshotStatusOverride = new Map();
    snapshotStokAktual.forEach((snap) => {
      const rawName = String(snap.nama_item || '').trim().toLowerCase();
      const sisa = toNullableNumber(snap.jumlah_sisa);
      const dari = toNullableNumber(snap.jumlah_pembanding);
      if (sisa !== null) {
        if (sisa === 0) {
          if (rawName === 'sq') snapshotStatusOverride.set('BB005', 'Habis');
          if (rawName === 'keju slice') snapshotStatusOverride.set('BB018', 'Habis');
        } else if (dari && sisa / dari <= 0.4) {
          if (rawName === 'telur ayam') snapshotStatusOverride.set('BB013', 'Hampir Habis');
        }
      }
    });

    for (const row of bahanProcessed) {
      const code = String(row.material_id || '').trim();
      const isBaseBread =
        code === 'BB001' ||
        String(row.category || '').toLowerCase().includes('base produk');
      // Gunakan kode final RM001 untuk Roti Utama dan petakan alias BB001 ke item yang sama
      const primaryCode = isBaseBread ? 'RM001' : code;
      const namaBarang = isBaseBread ? 'Stok Roti Hijau Pandan' : String(row.material_name).trim();
      const kategori = isBaseBread ? 'bahan_utama' : 'topping';
      const satuan = isBaseBread
        ? 'pcs'
        : TOPPING_UNIT_BY_CODE[code] || normalizeStandardUnit(row.unit, false);
      const stokAwal = toNonNegativeNumber(row.stok_awal, 0);
      const stokAkhir = toNonNegativeNumber(row.stok_akhir, stokAwal);
      const batasMin = toNonNegativeNumber(row.min_stock, isBaseBread ? 50 : 10);
      const statusManual =
        snapshotStatusOverride.get(code) || normalizeManualStatus(row.stock_status);
      const hargaBeli = isBaseBread ? 3500 : TOPPING_REF_BUY_PRICE[code] || null;

      const itemPayload = {
        kode_barang: primaryCode,
        nama_barang: namaBarang,
        kategori,
        satuan,
        stok_awal: stokAwal,
        stok_terkini: stokAkhir,
        batas_minimum: batasMin,
        harga_jual: null,
        harga_beli: hargaBeli,
        penanda: '',
        status_manual: statusManual,
      };

      const id = await upsertItem(client, itemPayload);
      const stored = { id, ...itemPayload };
      itemByCode.set(primaryCode, stored);
      if (isBaseBread) {
        itemByCode.set('BB001', stored);
      }
      upsertedItemsCount++;
    }

    // Master 5 Bahan Baku Terkonfirmasi UMKM (RM002..RM005; RM001 sudah terpetakan ke Stok Roti Hijau Pandan)
    const indikatifMin =
      toNullableNumber(hasilAnalisisJson?.ringkasan_operasional?.stok_minimum_indikatif_pcs) || 15;

    const RM_NAMES = {
      RM002: 'Selai (Master UMKM)',
      RM003: 'Bungkus Roti',
      RM004: 'Butter/Margarine',
      RM005: 'Susu Kental Manis',
    };

    for (const row of masterBahanFinal) {
      const code = String(row.id_bahan_baku_rokkus || '').trim();
      if (!code || code === 'RM001') continue;

      const namaBarang = RM_NAMES[code] || String(row.nama_bahan_baku || '').trim();
      const satuan = TOPPING_UNIT_BY_CODE[code] || 'pack';
      const stokAwal = code === 'RM004' ? 20 : 18;
      const stokTerkini = code === 'RM004' ? 18 : 18; // RM004 keluar 2 pada 2026-12-07

      const itemPayload = {
        kode_barang: code,
        nama_barang: namaBarang,
        kategori: 'topping',
        satuan,
        stok_awal: stokAwal,
        stok_terkini: stokTerkini,
        batas_minimum: indikatifMin,
        harga_jual: null,
        harga_beli: TOPPING_REF_BUY_PRICE[code] || null,
        penanda: 'Terkonfirmasi UMKM',
        status_manual: 'Aman',
      };

      const id = await upsertItem(client, itemPayload);
      itemByCode.set(code, { id, ...itemPayload });
      upsertedItemsCount++;
    }

    // ------------------------------------------------------------------------
    // B. Seed Master Produk Jadi / Varian Menu & Tambahan Terbaru ROKKUS (28 Menu)
    // ------------------------------------------------------------------------
    const addOnMetaByCode = new Map();
    produkProcessed.forEach((row) => {
      const code = String(row.product_id || '').trim();
      if (String(row.category || '').trim() === 'Tambahan') {
        addOnMetaByCode.set(code, {
          code,
          name: String(row.product_name || '').trim(),
          price: toNullableNumber(row.price),
        });
      }
    });
    masterProdukRaw.forEach((row) => {
      const code = String(row.product_id || '').trim();
      if (code.startsWith('AD') && !addOnMetaByCode.has(code)) {
        addOnMetaByCode.set(code, {
          code,
          name: String(row.product_name || '').trim(),
          price: toNullableNumber(row.price),
        });
      }
    });

    for (const menuEntry of OFFICIAL_MENU_CATALOG) {
      const itemPayload = {
        kode_barang: menuEntry.code,
        nama_barang: menuEntry.name,
        kategori: menuEntry.category,
        satuan: 'pcs',
        stok_awal: 0,
        stok_terkini: 0,
        batas_minimum: 0,
        harga_jual: menuEntry.price,
        harga_beli: null,
        penanda: menuEntry.tag || '',
        status_manual: 'Aman',
      };

      const id = await upsertItem(client, itemPayload);
      const storedMenu = { id, ...itemPayload };
      itemByCode.set(menuEntry.code, storedMenu);
      if (menuEntry.code.startsWith('AD')) {
        addOnMetaByCode.set(menuEntry.code, {
          code: menuEntry.code,
          name: menuEntry.name,
          price: menuEntry.price,
        });
      }
      upsertedItemsCount++;
    }

    // Bersihkan varian menu lama yang sudah tidak terpakai pada poster terbaru (jika tidak direferensikan transaksi)
    await client.query(
      `DELETE FROM items
       WHERE kategori IN ('Roti Manis', 'Roti Asin', 'Tambahan')
         AND (
           LOWER(nama_barang) = ANY($1::text[])
           OR kode_barang IN ('PR005', 'PR006')
         )
         AND NOT EXISTS (
           SELECT 1 FROM stock_transactions st WHERE st.item_id = items.id
         )`,
      [OBSOLETE_MENU_NAMES.map((n) => n.toLowerCase())]
    );

    // ------------------------------------------------------------------------
    // C. Seed Riwayat & Ledger Transaksi Stok (stock_transactions)
    // ------------------------------------------------------------------------
    const breadItem = itemByCode.get('RM001');
    const stagedTrx = [];

    // C1. 300 baris dari transaksi_stok.csv (TRX0001..TRX0300)
    for (const t of transaksiRaw) {
      const trxCode = String(t.transaction_id || '').trim();
      const prodCode = String(t.product_id || '').trim();
      const qty = toNonNegativeNumber(t.jumlah, 0);
      if (!trxCode || qty <= 0) continue;

      const rawDateStr = String(t.tanggal || '').trim();
      const dateOnly = rawDateStr.slice(0, 10);
      const createdAtIso = rawDateStr.includes(' ')
        ? `${rawDateStr.replace(' ', 'T')}Z`
        : `${dateOnly}T08:00:00Z`;
      const tipe =
        String(t.jenis_transaksi || '').trim().toUpperCase() === 'MASUK' ? 'masuk' : 'keluar';

      const resolvedProdCode = LEGACY_PRODUCT_CODE_REMAP[prodCode] || prodCode;

      if (itemByCode.has(resolvedProdCode) && resolvedProdCode.startsWith('PR')) {
        const menu = itemByCode.get(resolvedProdCode);
        const unitPrice = menu.harga_jual || 0;
        const totalNominal = tipe === 'keluar' && unitPrice > 0 ? qty * unitPrice : null;
        const catatan =
          tipe === 'masuk'
            ? `Pasokan Roti (${menu.nama_barang})`
            : `${menu.nama_barang} ${qty} [Kukus]`;

        stagedTrx.push({
          kode_transaksi: trxCode,
          item_id: breadItem.id,
          tipe_transaksi: tipe,
          jumlah: qty,
          harga_beli: null,
          total_nominal: totalNominal,
          tanggal_transaksi: dateOnly,
          catatan,
          created_at: createdAtIso,
        });
      } else if (ADDON_TO_TOPPING_CODE[prodCode]) {
        const targetTopCode = ADDON_TO_TOPPING_CODE[prodCode];
        const topItem = itemByCode.get(targetTopCode);
        const addOnMeta = addOnMetaByCode.get(prodCode);
        if (!topItem) continue;

        const refUnitCost = TOPPING_REF_BUY_PRICE[targetTopCode] || 20000;
        const hargaBeli =
          tipe === 'masuk'
            ? Math.round(Math.max(15000, (refUnitCost / 4) * qty))
            : null;
        const totalNominal =
          tipe === 'masuk'
            ? hargaBeli
            : addOnMeta?.price
            ? qty * addOnMeta.price
            : null;
        const catatan =
          tipe === 'masuk'
            ? `Pembelian topping ${qty} ${topItem.satuan} (${dateOnly})`
            : `Pemakaian tambahan ${addOnMeta?.name || topItem.nama_barang} (${qty} ${topItem.satuan})`;

        stagedTrx.push({
          kode_transaksi: trxCode,
          item_id: topItem.id,
          tipe_transaksi: tipe,
          jumlah: qty,
          harga_beli: hargaBeli,
          total_nominal: totalNominal,
          tanggal_transaksi: dateOnly,
          catatan,
          created_at: createdAtIso,
        });
      }
    }

    // C2. Barang keluar aktual 2026-12-07 (01_barang_keluar_aktual_2026-12-07.csv & ledger)
    const UNMAPPED_ACTUAL_OUT_TO_CODE = {
      butter: 'RM004',
      cokelat: 'BB003',
      keju: 'BB017',
    };

    for (const row of barangKeluarAktual) {
      const trxCode = String(row.id_transaksi || '').trim();
      const qty = toNullableNumber(row.jumlah_keluar);
      if (!trxCode || qty === null || qty <= 0) continue; // Paper & Susu tanpa kuantitas masuk ke barang_kosong Catatan Harian

      const rawMaster = String(row.id_bahan_baku_master || '').trim();
      const rawName = String(row.nama_item_sebagaimana_dicatat || '').trim();
      const mappedCode =
        itemByCode.has(rawMaster)
          ? rawMaster
          : UNMAPPED_ACTUAL_OUT_TO_CODE[rawName.toLowerCase()] || null;
      const targetItem = mappedCode ? itemByCode.get(mappedCode) : null;
      if (!targetItem) continue;

      const dateOnly = String(row.tanggal || '2026-12-07').slice(0, 10);
      stagedTrx.push({
        kode_transaksi: trxCode,
        item_id: targetItem.id,
        tipe_transaksi: 'keluar',
        jumlah: qty,
        harga_beli: null,
        total_nominal: null,
        tanggal_transaksi: dateOnly,
        catatan: `Pemakaian ${rawName} aktual (${row.catatan || 'Laporan UMKM'})`,
        created_at: `${dateOnly}T20:00:00Z`,
      });
    }

    // C3. Pergerakan Roti Aktual 2026-12-07 dari 04_ringkasan_penjualan_keuangan_2026-12-07.csv
    const metricMap = new Map();
    ringkasanKeuanganAktual.forEach((r) => {
      metricMap.set(String(r.metrik || '').trim().toLowerCase(), toNullableNumber(r.nilai));
    });
    const actualDate =
      String(ringkasanKeuanganAktual[0]?.tanggal || '2026-12-07').slice(0, 10);
    const rotiDibawaAktual = metricMap.get('roti dibawa') ?? 102;
    const rotiTerjualAktual = metricMap.get('roti terjual') ?? 102;
    const uangCashAktual = metricMap.get('uang cash') ?? 500000;
    const transferAktual = metricMap.get('transfer') ?? 700000;
    const rataRataAktual = metricMap.get('rata-rata') ?? 12480;

    // Hitung pengeluaran aktual 2026-12-07 dari 02_pembelian_tambahan_aktual_2026-12-07.csv
    const actualExpenses = pembelianTambahanAktual.map((r) => {
      const nama = String(r.nama_item_sebagaimana_dicatat || '').trim();
      const nominal = toNonNegativeNumber(r.nominal_pembelian, 0);
      const kategori = nama.toLowerCase() === 'gas' ? 'Operasional' : 'Lainnya';
      return {
        keterangan: `Pembelian tambahan ${nama}`,
        kategori,
        nominal,
      };
    });
    const totalPengeluaranAktual = actualExpenses.reduce((s, e) => s + e.nominal, 0);
    const totalOmzetAktual = uangCashAktual + transferAktual + totalPengeluaranAktual;

    if (breadItem && rotiDibawaAktual > 0) {
      stagedTrx.push({
        kode_transaksi: 'TXACT-20261207-IN01',
        item_id: breadItem.id,
        tipe_transaksi: 'masuk',
        jumlah: rotiDibawaAktual,
        harga_beli: null,
        total_nominal: null,
        tanggal_transaksi: actualDate,
        catatan: `Sesi 1 - Roti dibawa aktual gerai (${rotiDibawaAktual} pcs)`,
        created_at: `${actualDate}T09:00:00Z`,
      });
    }

    if (breadItem && rotiTerjualAktual > 0) {
      stagedTrx.push({
        kode_transaksi: 'TXACT-20261207-OUT01',
        item_id: breadItem.id,
        tipe_transaksi: 'keluar',
        jumlah: rotiTerjualAktual,
        harga_beli: null,
        total_nominal: totalOmzetAktual,
        tanggal_transaksi: actualDate,
        catatan:
          'Coklat Crunchy 24, Coklat Crunchy Keju 20, Lotus Biscoff 16, Nutella Keju 14, Beef Mayo 14, Telur Beef Sosis 14 [Kukus] - Penjualan aktual UMKM',
        created_at: `${actualDate}T20:30:00Z`,
      });
    }

    // Urutkan transaksi kronologis & hitung stok_sebelum/stok_sesudah yang konsisten dengan stok akhir item
    stagedTrx.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.kode_transaksi.localeCompare(b.kode_transaksi));

    const finalStockByItemId = new Map();
    for (const item of itemByCode.values()) {
      finalStockByItemId.set(item.id, Number(item.stok_terkini || 0));
    }

    const trxByItem = new Map();
    for (const trx of stagedTrx) {
      if (!trxByItem.has(trx.item_id)) trxByItem.set(trx.item_id, []);
      trxByItem.get(trx.item_id).push(trx);
    }

    // Hitung mundur dari stok_terkini target agar riwayat stok_sebelum -> stok_sesudah berakhir tepat di stok_terkini dataset
    for (const [itemId, list] of trxByItem.entries()) {
      const targetFinal = finalStockByItemId.get(itemId) ?? 0;
      let startStock = targetFinal;
      for (let i = list.length - 1; i >= 0; i--) {
        const t = list[i];
        startStock =
          t.tipe_transaksi === 'masuk' ? startStock - t.jumlah : startStock + t.jumlah;
      }
      if (startStock < 0) {
        // Pastikan tidak ada saldo historis negatif
        let minRunning = startStock;
        let cur = startStock;
        for (const t of list) {
          cur = t.tipe_transaksi === 'masuk' ? cur + t.jumlah : cur - t.jumlah;
          if (cur < minRunning) minRunning = cur;
        }
        if (minRunning < 0) startStock -= minRunning;
      } else {
        let minRunning = startStock;
        let cur = startStock;
        for (const t of list) {
          cur = t.tipe_transaksi === 'masuk' ? cur + t.jumlah : cur - t.jumlah;
          if (cur < minRunning) minRunning = cur;
        }
        if (minRunning < 0) startStock -= minRunning;
      }

      let running = Math.round(startStock * 100) / 100;
      for (const t of list) {
        t.stok_sebelum = running;
        running =
          Math.round(
            (t.tipe_transaksi === 'masuk' ? running + t.jumlah : Math.max(0, running - t.jumlah)) *
              100
          ) / 100;
        t.stok_sesudah = running;
      }
    }

    let upsertedTrxCount = 0;
    for (const t of stagedTrx) {
      await client.query(
        `INSERT INTO stock_transactions
          (kode_transaksi, item_id, user_id, tipe_transaksi, jumlah, stok_sebelum, stok_sesudah, harga_beli, total_nominal, tanggal_transaksi, catatan, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, $11, $12::timestamp)
         ON CONFLICT (kode_transaksi) DO UPDATE SET
           item_id = EXCLUDED.item_id,
           user_id = EXCLUDED.user_id,
           tipe_transaksi = EXCLUDED.tipe_transaksi,
           jumlah = EXCLUDED.jumlah,
           stok_sebelum = EXCLUDED.stok_sebelum,
           stok_sesudah = EXCLUDED.stok_sesudah,
           harga_beli = EXCLUDED.harga_beli,
           total_nominal = EXCLUDED.total_nominal,
           tanggal_transaksi = EXCLUDED.tanggal_transaksi,
           catatan = EXCLUDED.catatan,
           created_at = EXCLUDED.created_at`,
        [
          t.kode_transaksi,
          t.item_id,
          defaultUserId,
          t.tipe_transaksi,
          t.jumlah,
          t.stok_sebelum,
          t.stok_sesudah,
          t.harga_beli,
          t.total_nominal,
          t.tanggal_transaksi,
          t.catatan,
          t.created_at,
        ]
      );
      upsertedTrxCount++;
    }

    // ------------------------------------------------------------------------
    // D. Seed Catatan Harian Aktual (daily_notes) & Ringkasan Keuangan (daily_financial_summaries)
    // ------------------------------------------------------------------------
    const countableRows = snapshotStokAktual
      .filter((s) => toNullableNumber(s.jumlah_sisa) !== null)
      .map((s) => {
        const rawKey = String(s.nama_item || '').trim().toLowerCase();
        return {
          nama: SNAPSHOT_NAME_MAP[rawKey] || String(s.nama_item).trim(),
          sisa: toNonNegativeNumber(s.jumlah_sisa, 0),
          dari: toNonNegativeNumber(s.jumlah_pembanding, 0),
        };
      });

    const emptyItems = [];
    countableRows.forEach((r) => {
      if (r.sisa === 0 && !emptyItems.includes(r.nama)) emptyItems.push(r.nama);
    });
    ledgerBahanBaku
      .filter(
        (l) =>
          l.jenis_transaksi === 'BARANG_KELUAR' &&
          toNullableNumber(l.jumlah_pcs) === null
      )
      .forEach((l) => {
        const name = String(l.nama_item_sebagaimana_dicatat || '').trim();
        if (name && !emptyItems.includes(name)) emptyItems.push(name);
      });

    const dailyNoteRes = await client.query(
      `INSERT INTO daily_notes
        (note_date, stok_bahan_terhitung, barang_kosong, pengeluaran, uang_cash, modal_kembalian_awal, transfer, catatan, created_by, user_id, updated_at)
       VALUES ($1::date, $2::jsonb, $3::jsonb, $4::jsonb, $5, 0, $6, $7, $8, $9, CURRENT_TIMESTAMP)
       ON CONFLICT (note_date) DO UPDATE SET
         stok_bahan_terhitung = EXCLUDED.stok_bahan_terhitung,
         barang_kosong = EXCLUDED.barang_kosong,
         pengeluaran = EXCLUDED.pengeluaran,
         uang_cash = EXCLUDED.uang_cash,
         transfer = EXCLUDED.transfer,
         catatan = EXCLUDED.catatan,
         created_by = EXCLUDED.created_by,
         user_id = EXCLUDED.user_id,
         updated_at = CURRENT_TIMESTAMP
       RETURNING id`,
      [
        actualDate,
        JSON.stringify(countableRows),
        JSON.stringify(emptyItems),
        JSON.stringify(actualExpenses),
        uangCashAktual,
        transferAktual,
        'Catatan operasional aktual UMKM ROKKUS 7 Desember 2026 (Roti dibawa 102 pcs, terjual habis 102 pcs; Noted keluar: Butter 2, Cokelat 3, Keju 2, Paper, Susu).',
        defaultUserName,
        defaultUserId,
      ]
    );
    const dailyNoteId = dailyNoteRes.rows[0].id;

    const estimasiLabaAktual = totalOmzetAktual - totalPengeluaranAktual;
    await client.query(
      `INSERT INTO daily_financial_summaries
        (tanggal, roti_dibawa, roti_terjual, uang_cash, modal_kembalian_awal, transfer, total_pengeluaran, total_omzet, estimasi_laba, rata_rata_per_roti, status_data, sumber_file, catatan, daily_note_id, updated_at)
       VALUES ($1::date, $2, $3, $4, 0, $5, $6, $7, $8, $9, 'AKTUAL_DARI_CATATAN_UMKM', '04_ringkasan_penjualan_keuangan_2026-12-07.csv', $10, $11, CURRENT_TIMESTAMP)
       ON CONFLICT (tanggal) DO UPDATE SET
         roti_dibawa = EXCLUDED.roti_dibawa,
         roti_terjual = EXCLUDED.roti_terjual,
         uang_cash = EXCLUDED.uang_cash,
         transfer = EXCLUDED.transfer,
         total_pengeluaran = EXCLUDED.total_pengeluaran,
         total_omzet = EXCLUDED.total_omzet,
         estimasi_laba = EXCLUDED.estimasi_laba,
         rata_rata_per_roti = EXCLUDED.rata_rata_per_roti,
         status_data = EXCLUDED.status_data,
         sumber_file = EXCLUDED.sumber_file,
         catatan = EXCLUDED.catatan,
         daily_note_id = EXCLUDED.daily_note_id,
         updated_at = CURRENT_TIMESTAMP`,
      [
        actualDate,
        rotiDibawaAktual,
        rotiTerjualAktual,
        uangCashAktual,
        transferAktual,
        totalPengeluaranAktual,
        totalOmzetAktual,
        estimasiLabaAktual,
        rataRataAktual,
        'Ringkasan penjualan & keuangan aktual UMKM ROKKUS 2026-12-07 (Omzet = Cash + Transfer + Pengeluaran Laci).',
        dailyNoteId,
      ]
    );

    // ------------------------------------------------------------------------
    // E. Seed Rekap Stok Bulanan Ternormalisasi (monthly_stock_recaps)
    // ------------------------------------------------------------------------
    const analisisByCode = new Map(
      analisisStokFinal.map((r) => [String(r.id_bahan_baku || '').trim(), r])
    );
    const masterFinalByCode = new Map(
      masterBahanFinal.map((r) => [String(r.id_bahan_baku_rokkus || '').trim(), r])
    );

    let recapCount = 0;

    // E1. Rekap Aktual 2026-12 (RM001..RM005)
    for (const row of rekapStokBulananAktual) {
      const code = String(row.id_bahan_baku_rokkus || '').trim();
      const periode = String(row.periode_bulan || '2026-12').trim();
      const analisis = analisisByCode.get(code) || {};
      const masterInfo = masterFinalByCode.get(code) || {};
      const linkedItem = itemByCode.get(code) || null;

      const totalKeluar =
        toNullableNumber(row.total_keluar_pcs) ??
        toNullableNumber(analisis.barang_keluar_tercatat_pcs);
      const totalMasuk =
        toNullableNumber(row.total_masuk_pcs) ??
        toNullableNumber(analisis.barang_masuk_tercatat_pcs);
      const stokAkhir =
        toNullableNumber(row.stok_akhir_pcs) ??
        toNullableNumber(analisis.stok_akhir_pcs);

      await client.query(
        `INSERT INTO monthly_stock_recaps
          (periode_bulan, item_id, kode_bahan_baku, nama_bahan_baku, satuan,
           stok_minimum, stok_awal, total_masuk, total_keluar, stok_akhir,
           rencana_pembelian_berikutnya, cadangan, rentang_beli_min, rentang_beli_max,
           stok_minimum_status, status_stok, status_analisis, tipe_data, catatan, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, 'AKTUAL', $18, CURRENT_TIMESTAMP)
         ON CONFLICT (periode_bulan, kode_bahan_baku) DO UPDATE SET
           item_id = EXCLUDED.item_id,
           nama_bahan_baku = EXCLUDED.nama_bahan_baku,
           satuan = EXCLUDED.satuan,
           stok_minimum = EXCLUDED.stok_minimum,
           stok_awal = EXCLUDED.stok_awal,
           total_masuk = EXCLUDED.total_masuk,
           total_keluar = EXCLUDED.total_keluar,
           stok_akhir = EXCLUDED.stok_akhir,
           rencana_pembelian_berikutnya = EXCLUDED.rencana_pembelian_berikutnya,
           cadangan = EXCLUDED.cadangan,
           rentang_beli_min = EXCLUDED.rentang_beli_min,
           rentang_beli_max = EXCLUDED.rentang_beli_max,
           stok_minimum_status = EXCLUDED.stok_minimum_status,
           status_stok = EXCLUDED.status_stok,
           status_analisis = EXCLUDED.status_analisis,
           tipe_data = EXCLUDED.tipe_data,
           catatan = EXCLUDED.catatan,
           updated_at = CURRENT_TIMESTAMP`,
        [
          periode,
          linkedItem ? linkedItem.id : null,
          code,
          String(row.nama_bahan_baku || '').trim(),
          String(row.satuan || 'pcs').trim(),
          toNullableNumber(row.stok_minimum_pcs),
          toNullableNumber(row.stok_awal_pcs),
          totalMasuk,
          totalKeluar,
          stokAkhir,
          toNullableNumber(row.rencana_pembelian_bulan_berikutnya_pcs),
          toNullableNumber(row.cadangan_pcs),
          toNullableNumber(masterInfo.rentang_pembelian_bulanan_min_pcs),
          toNullableNumber(masterInfo.rentang_pembelian_bulanan_max_pcs),
          String(row.stok_minimum_status || '').trim(),
          String(row.status_stok || '').trim(),
          String(analisis.status_analisis || '').trim(),
          String(analisis.catatan || row.catatan || '').trim(),
        ]
      );
      recapCount++;
    }

    // E2. Rekap Bahan Baku Periode 2026-09 (BB001..BB018 dari dataset_bahan_baku_final.csv)
    for (const row of bahanProcessed) {
      const code = String(row.material_id || '').trim();
      const periode = String(row.periode_mulai || '2026-09-01').slice(0, 7);
      const linkedItem = itemByCode.get(code) || null;
      const unit = code === 'BB001' ? 'pcs' : TOPPING_UNIT_BY_CODE[code] || normalizeStandardUnit(row.unit);

      await client.query(
        `INSERT INTO monthly_stock_recaps
          (periode_bulan, item_id, kode_bahan_baku, nama_bahan_baku, satuan,
           stok_minimum, stok_awal, total_masuk, total_keluar, stok_akhir,
           rencana_pembelian_berikutnya, cadangan, rentang_beli_min, rentang_beli_max,
           stok_minimum_status, status_stok, status_analisis, tipe_data, catatan, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NULL, NULL, NULL, NULL, 'TERDEFINISI_DATASET', $11, $11, 'SINTETIS_DS', $12, CURRENT_TIMESTAMP)
         ON CONFLICT (periode_bulan, kode_bahan_baku) DO UPDATE SET
           item_id = EXCLUDED.item_id,
           nama_bahan_baku = EXCLUDED.nama_bahan_baku,
           satuan = EXCLUDED.satuan,
           stok_minimum = EXCLUDED.stok_minimum,
           stok_awal = EXCLUDED.stok_awal,
           total_masuk = EXCLUDED.total_masuk,
           total_keluar = EXCLUDED.total_keluar,
           stok_akhir = EXCLUDED.stok_akhir,
           status_stok = EXCLUDED.status_stok,
           status_analisis = EXCLUDED.status_analisis,
           tipe_data = EXCLUDED.tipe_data,
           catatan = EXCLUDED.catatan,
           updated_at = CURRENT_TIMESTAMP`,
        [
          periode,
          linkedItem ? linkedItem.id : null,
          code,
          String(row.material_name || '').trim(),
          unit,
          toNullableNumber(row.min_stock),
          toNullableNumber(row.stok_awal),
          toNullableNumber(row.total_masuk),
          toNullableNumber(row.total_keluar),
          toNullableNumber(row.stok_akhir),
          String(row.stock_status || 'Aman').trim(),
          String(row.data_basis || '').trim(),
        ]
      );
      recapCount++;
    }

    // ------------------------------------------------------------------------
    // F. Sinkronisasi Seluruh Sequence PostgreSQL (setval)
    // ------------------------------------------------------------------------
    await syncAllSequences(client);

    await client.query('COMMIT');
    console.log('=== Seeding Dataset Data Science ke rokkus_db Berhasil ===');
    console.log(`- Items diselaraskan               : ${upsertedItemsCount} baris`);
    console.log(`- Transaksi ledger diselaraskan    : ${upsertedTrxCount} baris`);
    console.log(`- Catatan Harian & Ringkasan Uang  : 1 tanggal aktual (${actualDate})`);
    console.log(`- Rekap Stok Bulanan diselaraskan  : ${recapCount} baris (2026-12 & 2026-09)`);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Gagal menjalankan seedFromDataScience:', error);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
};

seedFromDataScience();
