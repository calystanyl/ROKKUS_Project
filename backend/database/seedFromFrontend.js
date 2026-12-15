const fs = require('fs');
const path = require('path');
const pool = require('../src/config/db');

function loadFrontendSeed() {
  const dateFilePath = path.resolve(__dirname, '../../frontend/src/utils/date.js');
  const seedFilePath = path.resolve(__dirname, '../../frontend/src/mocks/seed.js');

  let dateCode = '';
  if (fs.existsSync(dateFilePath)) {
    dateCode = fs
      .readFileSync(dateFilePath, 'utf8')
      .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];?/gm, '')
      .replace(/\bexport\s+(const|let|var|function)\s+/g, '$1 ')
      .replace(/export\s+default\s+/g, '')
      .replace(/export\s*\{[^}]*\};?/g, '');
  }

  const rawSeedCode = fs.readFileSync(seedFilePath, 'utf8');
  const seedCode = rawSeedCode
    .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];?/gm, '')
    .replace(/\bexport\s+(const|let|var|function)\s+/g, '$1 ')
    .replace(/export\s+default\s+/g, '')
    .replace(/export\s*\{[^}]*\};?/g, '');

  const evaluator = new Function(`
    ${dateCode}
    ${seedCode}
    return {
      initialBreadStock: typeof initialBreadStock !== 'undefined' ? initialBreadStock : null,
      initialMenuItems: typeof initialMenuItems !== 'undefined' ? initialMenuItems : [],
      initialToppings: typeof initialToppings !== 'undefined' ? initialToppings : [],
      initialTransactions: typeof initialTransactions !== 'undefined' ? initialTransactions : []
    };
  `);

  return evaluator();
}

const TOPPING_BASE_UNITS = {
  'selai lotus biscoff': 'toples',
  'selai nutella': 'toples',
  'selai ovomaltine': 'toples',
  'selai kacang (peanut butter)': 'toples',
  sosis: 'pack',
  'smoked beef / daging sapi': 'pack',
  'keju slice': 'pack',
  'coklat silverqueen': 'pack',
  'saus mayones': 'pack',
  'telur ayam': 'kg',
  'keju cheddar parut': 'kg',
  'selai coklat / coklat crunchy': 'gram',
  'selai srikaya': 'gram',
  'selai strawberry': 'gram',
  'selai blueberry': 'gram',
  'selai tiramisu': 'gram',
  'selai greentea': 'gram',
};

const seedFromFrontend = async () => {
  const shouldReset = process.argv.includes('--reset');
  const client = await pool.connect();

  try {
    const {
      initialBreadStock,
      initialMenuItems,
      initialToppings,
      initialTransactions,
    } = loadFrontendSeed();

    await client.query('BEGIN');

    // Pastikan kolom penanda, status_manual, dan harga_jual tersedia
    await client.query(
      "ALTER TABLE items ADD COLUMN IF NOT EXISTS penanda VARCHAR(50) DEFAULT ''"
    );
    await client.query(
      "ALTER TABLE items ADD COLUMN IF NOT EXISTS status_manual VARCHAR(30) DEFAULT 'Aman'"
    );
    await client.query(
      'ALTER TABLE items ADD COLUMN IF NOT EXISTS harga_jual NUMERIC(12, 2) DEFAULT NULL'
    );
    await client.query(
      'ALTER TABLE items ADD COLUMN IF NOT EXISTS harga NUMERIC(12, 2) DEFAULT NULL'
    );

    // Ambil ID akun pemilik yang sudah ada di tabel users
    const usersRes = await client.query(
      'SELECT id, nama, role FROM users ORDER BY id ASC'
    );
    const pemilikUser =
      usersRes.rows.find((u) => u.role === 'pemilik') ||
      usersRes.rows[0] ||
      null;
    const defaultUserId = pemilikUser ? pemilikUser.id : null;

    if (shouldReset) {
      // Pembersihan terkontrol hanya jika --reset diberikan secara eksplisit (tabel users & ai_summaries tetap aman)
      await client.query('DELETE FROM stock_transactions');
      await client.query('DELETE FROM items');
      console.log('Mode --reset aktif: data stock_transactions dan items dibersihkan sebelum seeding.');
    }

    const existingItemsRes = await client.query('SELECT id, nama_barang, kategori FROM items');
    const existingByCatName = new Map(
      existingItemsRes.rows.map((r) => [
        `${String(r.kategori).trim().toLowerCase()}::${String(r.nama_barang).trim().toLowerCase()}`,
        r.id,
      ])
    );

    // 1. Masukkan Stok Utama Roti Hijau Pandan (jika belum ada)
    const breadStock = Math.max(0, Math.round(Number(initialBreadStock?.stock ?? 45)));
    const breadInitial = Math.max(
      0,
      Math.round(Number(initialBreadStock?.initialStock ?? breadStock))
    );
    const breadMin = Math.max(0, Math.round(Number(initialBreadStock?.minThreshold ?? 20)));
    const breadName = initialBreadStock?.name || 'Stok Roti Hijau Pandan';

    let breadItemId = existingByCatName.get(`bahan_utama::${breadName.trim().toLowerCase()}`);
    let insertedItemsCount = 0;
    if (!breadItemId) {
      const breadRes = await client.query(
        `INSERT INTO items (nama_barang, kategori, satuan, stok_awal, stok_terkini, batas_minimum)
         VALUES ($1, 'bahan_utama', 'pcs', $2, $3, $4)
         RETURNING id`,
        [breadName, breadInitial, breadStock, breadMin]
      );
      breadItemId = breadRes.rows[0].id;
      existingByCatName.set(`bahan_utama::${breadName.trim().toLowerCase()}`, breadItemId);
      insertedItemsCount++;
    }

    // 2. Masukkan Seluruh Daftar Menu Gerai (Roti Manis, Roti Asin, & Tambahan)
    for (const menu of initialMenuItems) {
      const cat = menu.category || 'Roti Manis';
      const key = `${cat.trim().toLowerCase()}::${String(menu.name || '').trim().toLowerCase()}`;
      const harga = menu.harga !== undefined && menu.harga !== null ? Number(menu.harga) : null;
      if (!menu.name) continue;
      if (existingByCatName.has(key)) {
        await client.query(
          `UPDATE items SET harga_jual = $1, harga = $1, penanda = $2 WHERE id = $3`,
          [harga, menu.tag || '', existingByCatName.get(key)]
        );
        continue;
      }
      const res = await client.query(
        `INSERT INTO items (nama_barang, kategori, satuan, stok_awal, stok_terkini, batas_minimum, harga_jual, harga, penanda)
         VALUES ($1, $2, 'pcs', 0, 0, 0, $3, $3, $4)
         RETURNING id`,
        [menu.name, cat, harga, menu.tag || '']
      );
      existingByCatName.set(key, res.rows[0].id);
      insertedItemsCount++;
    }

    // 3. Masukkan Seluruh Stok Topping (jika belum ada)
    const trxCountRes = await client.query('SELECT COUNT(*)::int AS total FROM stock_transactions');
    const hasExistingTransactions = trxCountRes.rows[0].total > 0;

    let totalToppingPurchases = 0;
    for (const top of initialToppings) {
      const statusLower = (top.status || '').toLowerCase();
      const minThreshold = 2;
      let currentStock = 5;
      let statusManual = 'Aman';

      if (statusLower.includes('habis') && !statusLower.includes('hampir')) {
        currentStock = 0;
        statusManual = 'Habis';
      } else if (statusLower.includes('hampir') || statusLower.includes('menipis')) {
        currentStock = minThreshold;
        statusManual = 'Hampir Habis';
      }

      const key = String(top.name || '').trim().toLowerCase();
      const normalizedUnit =
        TOPPING_BASE_UNITS[key] ||
        (['gram', 'kg', 'pack', 'toples'].includes(
          String(top.unit || '').trim().toLowerCase()
        )
          ? String(top.unit).trim().toLowerCase()
          : 'pack');

      let toppingItemId = existingByCatName.get(`topping::${key}`);
      if (!toppingItemId) {
        const topRes = await client.query(
          `INSERT INTO items (nama_barang, kategori, satuan, stok_awal, stok_terkini, batas_minimum, status_manual)
           VALUES ($1, 'topping', $2, $3, $3, $4, $5)
           RETURNING id`,
          [top.name, normalizedUnit, currentStock, minThreshold, statusManual]
        );
        toppingItemId = topRes.rows[0].id;
        existingByCatName.set(`topping::${key}`, toppingItemId);
        insertedItemsCount++;
      }

      if (!hasExistingTransactions && Array.isArray(top.purchases)) {
        for (const p of top.purchases) {
          const qty = Math.max(1, Math.round(Number(p.qty || 1)));
          const trxDate = p.date || new Date().toISOString().slice(0, 10);
          const catatan = `Pembelian topping ${p.qty} ${p.unit || normalizedUnit}`;

          await client.query(
            `INSERT INTO stock_transactions
              (item_id, user_id, tipe_transaksi, jumlah, stok_sebelum, stok_sesudah, tanggal_transaksi, catatan)
             VALUES ($1, $2, 'masuk', $3, 0, $4, $5::date, $6)`,
            [toppingItemId, defaultUserId, qty, currentStock, trxDate, catatan]
          );
          totalToppingPurchases++;
        }
      }
    }

    // 4. Masukkan Riwayat Transaksi Roti hanya jika stock_transactions masih kosong (atau --reset)
    let insertedBreadTrx = 0;
    if (!hasExistingTransactions) {
      const orderedTrx = [...initialTransactions].reverse();
      for (const trx of orderedTrx) {
        const tipe = trx.type === 'masuk' ? 'masuk' : 'keluar';
        const jumlah = Math.max(1, Math.round(Number(trx.totalQty || 1)));
        const stokSesudah = Math.max(0, Math.round(Number(trx.stockAfter ?? breadStock)));
        const stokSebelum =
          tipe === 'masuk'
            ? Math.max(0, stokSesudah - jumlah)
            : stokSesudah + jumlah;

        const catatanParts = [trx.details];
        if (trx.cookingMethod && trx.cookingMethod !== '-') {
          catatanParts.push(`[${trx.cookingMethod}]`);
        }
        if (trx.note) {
          catatanParts.push(`- ${trx.note}`);
        }
        const catatan = catatanParts.filter(Boolean).join(' ');
        const trxDate = trx.date || (trx.datetime ? trx.datetime.slice(0, 10) : new Date().toISOString().slice(0, 10));

        await client.query(
          `INSERT INTO stock_transactions
            (item_id, user_id, tipe_transaksi, jumlah, stok_sebelum, stok_sesudah, tanggal_transaksi, catatan)
           VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8)`,
          [
            breadItemId,
            defaultUserId,
            tipe,
            jumlah,
            stokSebelum,
            stokSesudah,
            trxDate,
            catatan,
          ]
        );
        insertedBreadTrx++;
      }
    } else {
      console.log(
        `Tabel stock_transactions sudah berisi ${trxCountRes.rows[0].total} baris; transaksi existing dipertahankan (gunakan --reset untuk mengulang).`
      );
    }

    await client.query('COMMIT');

    console.log('Seeding data frontend ke PostgreSQL selesai (aman & idempoten):');
    console.log(`- Item baru ditambahkan : ${insertedItemsCount}`);
    console.log(
      `- Transaksi ditambahkan : ${insertedBreadTrx} transaksi roti + ${totalToppingPurchases} pembelian topping`
    );
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Gagal memindahkan data dummy frontend ke database:', error);
  } finally {
    client.release();
    await pool.end();
  }
};

seedFromFrontend();