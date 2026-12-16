const pool = require('../config/db');
const { invalidateAiCache } = require('./dashboardController');
const {
  isAlertableCategory,
  evaluateEffectiveStatus,
  shouldNotifyTransition,
  sendCriticalStockSummary,
} = require('../services/telegramAlertService');

const normalizeUnit = (unit) => {
  const u = String(unit || '').trim().toLowerCase();
  if (u === 'g' || u === 'gr' || u === 'gram') return 'gram';
  if (u === 'kg' || u === 'kilogram') return 'kg';
  return u;
};

const WEIGHT_UNITS = new Set(['gram', 'kg']);

const buildAutoTrxCode = (tipe, dateStr, id) => {
  const prefix = tipe === 'masuk' ? 'TXIN' : 'TXOUT';
  const compactDate = String(dateStr || '').replace(/-/g, '') || '00000000';
  return `${prefix}-${compactDate}-${String(id).padStart(4, '0')}`;
};

// GET /api/v1/transactions
const getAllTransactions = async (req, res) => {
  try {
    const { item_id, tipe_transaksi, from, to } = req.query;
    const conditions = [];
    const values = [];

    if (item_id) {
      values.push(item_id);
      conditions.push(`t.item_id = $${values.length}`);
    }

    if (tipe_transaksi && ['masuk', 'keluar'].includes(tipe_transaksi)) {
      values.push(tipe_transaksi);
      conditions.push(`t.tipe_transaksi = $${values.length}`);
    }

    if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
      values.push(from);
      conditions.push(`COALESCE(t.tanggal_transaksi, t.created_at::date) >= $${values.length}::date`);
    }

    if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
      values.push(to);
      conditions.push(`COALESCE(t.tanggal_transaksi, t.created_at::date) <= $${values.length}::date`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const query = `
      SELECT 
        t.id,
        t.kode_transaksi,
        t.item_id,
        i.kode_barang,
        i.nama_barang,
        i.kategori,
        i.satuan,
        t.tipe_transaksi,
        t.jumlah,
        t.stok_sebelum,
        t.stok_sesudah,
        t.harga_beli,
        t.total_nominal,
        TO_CHAR(COALESCE(t.tanggal_transaksi, t.created_at::date), 'YYYY-MM-DD') AS tanggal_transaksi,
        t.catatan,
        u.nama AS dicatat_oleh,
        t.created_at
      FROM stock_transactions t
      JOIN items i ON t.item_id = i.id
      LEFT JOIN users u ON t.user_id = u.id
      ${whereClause}
      ORDER BY COALESCE(t.tanggal_transaksi, t.created_at::date) DESC, t.created_at DESC, t.id DESC
    `;

    const result = await pool.query(query, values);

    return res.status(200).json({
      status: 'success',
      message: 'Riwayat transaksi stok berhasil diambil',
      total: result.rowCount,
      data: result.rows,
    });
  } catch (error) {
    console.error('Error getAllTransactions:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil riwayat transaksi stok',
    });
  }
};

// POST /api/v1/transactions
const createTransaction = async (req, res) => {
  const {
    kode_transaksi,
    item_id,
    tipe_transaksi,
    jumlah,
    harga_beli,
    total_nominal,
    satuan_beli,
    tanggal,
    catatan,
  } = req.body;
  const userId = req.user.id;

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const itemResult = await client.query(
      "SELECT id, kode_barang, nama_barang, kategori, satuan, stok_terkini, batas_minimum, COALESCE(status_manual, 'Aman') AS status_manual, COALESCE(harga_jual, harga) AS harga_jual FROM items WHERE id = $1 FOR UPDATE",
      [item_id]
    );

    if (itemResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        status: 'fail',
        message: 'Barang tidak ditemukan',
      });
    }

    const item = itemResult.rows[0];

    // Validasi satuan pembelian ketat: hanya mengizinkan konversi gram <-> kg;
    // menolak pencampuran satuan berbeda untuk kemasan (pack/toples) tanpa input isi kemasan
    if (satuan_beli && String(satuan_beli).trim()) {
      const fromUnit = normalizeUnit(satuan_beli);
      const baseUnit = normalizeUnit(item.satuan);
      if (fromUnit !== baseUnit) {
        const bothWeight = WEIGHT_UNITS.has(baseUnit) && WEIGHT_UNITS.has(fromUnit);
        if (!bothWeight) {
          await client.query('ROLLBACK');
          return res.status(400).json({
            status: 'fail',
            message: `Satuan '${satuan_beli}' tidak dapat dikonversi otomatis ke '${item.satuan}'. Hanya konversi gram ↔ kg yang diizinkan; gunakan satuan '${item.satuan}' untuk item ini.`,
          });
        }
      }
    }

    const stokSebelum = Number(item.stok_terkini || 0);
    const jumlahNum = Number(jumlah);
    const isAddonMenu = String(item.kategori || '').trim().toLowerCase() === 'tambahan';

    if (!isAddonMenu && tipe_transaksi === 'keluar' && jumlahNum > stokSebelum) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        status: 'fail',
        message: `Stok "${item.nama_barang}" tidak mencukupi. Stok tersedia: ${stokSebelum} ${item.satuan}, diminta keluar: ${jumlahNum} ${item.satuan}.`,
      });
    }

    const stokSesudahRaw = isAddonMenu
      ? stokSebelum
      : tipe_transaksi === 'masuk'
      ? stokSebelum + jumlahNum
      : stokSebelum - jumlahNum;
    const stokSesudah = Math.round(stokSesudahRaw * 100) / 100;

    if (!isAddonMenu) {
      await client.query(
        'UPDATE items SET stok_terkini = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
        [stokSesudah, item_id]
      );
    }

    const hasCustomDate = Boolean(tanggal && /^\d{4}-\d{2}-\d{2}$/.test(String(tanggal).trim()));
    const resolvedNominal =
      total_nominal !== undefined && total_nominal !== null
        ? total_nominal
        : harga_beli ?? null;
    const cleanKode =
      kode_transaksi && String(kode_transaksi).trim() ? String(kode_transaksi).trim() : null;

    const trxResult = hasCustomDate
      ? await client.query(
          `INSERT INTO stock_transactions 
            (kode_transaksi, item_id, user_id, tipe_transaksi, jumlah, stok_sebelum, stok_sesudah, harga_beli, total_nominal, tanggal_transaksi, catatan, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, $11, ($10::date + CURRENT_TIME)::timestamp)
           RETURNING *, TO_CHAR(tanggal_transaksi, 'YYYY-MM-DD') AS tanggal_transaksi`,
          [
            cleanKode,
            item_id,
            userId,
            tipe_transaksi,
            jumlahNum,
            stokSebelum,
            stokSesudah,
            harga_beli ?? null,
            resolvedNominal,
            String(tanggal).trim(),
            catatan,
          ]
        )
      : await client.query(
          `INSERT INTO stock_transactions 
            (kode_transaksi, item_id, user_id, tipe_transaksi, jumlah, stok_sebelum, stok_sesudah, harga_beli, total_nominal, tanggal_transaksi, catatan)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CURRENT_DATE, $10)
           RETURNING *, TO_CHAR(tanggal_transaksi, 'YYYY-MM-DD') AS tanggal_transaksi`,
          [
            cleanKode,
            item_id,
            userId,
            tipe_transaksi,
            jumlahNum,
            stokSebelum,
            stokSesudah,
            harga_beli ?? null,
            resolvedNominal,
            catatan,
          ]
        );

    let savedTrx = trxResult.rows[0];
    if (!savedTrx.kode_transaksi) {
      const autoCode = buildAutoTrxCode(tipe_transaksi, savedTrx.tanggal_transaksi, savedTrx.id);
      const codeRes = await client.query(
        `UPDATE stock_transactions
         SET kode_transaksi = $1
         WHERE id = $2 AND kode_transaksi IS NULL
         RETURNING *, TO_CHAR(tanggal_transaksi, 'YYYY-MM-DD') AS tanggal_transaksi`,
        [autoCode, savedTrx.id]
      );
      if (codeRes.rowCount > 0) {
        savedTrx = codeRes.rows[0];
      }
    }

    await client.query('COMMIT');
    invalidateAiCache();

    if (tipe_transaksi === 'keluar' && isAlertableCategory(item.kategori)) {
      const prevEff = evaluateEffectiveStatus(
        stokSebelum,
        item.batas_minimum,
        item.status_manual
      );
      const nextEff = evaluateEffectiveStatus(
        stokSesudah,
        item.batas_minimum,
        item.status_manual
      );
      if (shouldNotifyTransition(prevEff, nextEff)) {
        sendCriticalStockSummary(pool, { onlyIfCritical: true }).catch((err) =>
          console.warn('[TelegramAlert] Gagal mengirim rekap stok transaksi:', err.message)
        );
      }
    }

    return res.status(201).json({
      status: 'success',
      message: `Transaksi barang ${tipe_transaksi} berhasil dicatat dan stok diperbarui otomatis`,
      data: {
        transaksi: {
          ...savedTrx,
          kode_barang: item.kode_barang,
          nama_barang: item.nama_barang,
          kategori: item.kategori,
          satuan: item.satuan,
        },
        barang: {
          id: item.id,
          kode_barang: item.kode_barang,
          nama_barang: item.nama_barang,
          satuan: item.satuan,
          stok_terkini: stokSesudah,
        },
      },
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error createTransaction:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal memproses transaksi stok',
    });
  } finally {
    client.release();
  }
};

module.exports = { getAllTransactions, createTransaction };
