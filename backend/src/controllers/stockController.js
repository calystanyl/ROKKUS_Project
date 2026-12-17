const pool = require('../config/db');
const { invalidateAiCache } = require('./dashboardController');
const {
  isAlertableCategory,
  evaluateEffectiveStatus,
  shouldNotifyTransition,
  sendCriticalStockSummary,
} = require('../services/telegramAlertService');

const STATUS_SQL = `
  CASE 
    WHEN stok_terkini = 0 THEN 'habis'
    WHEN stok_terkini <= batas_minimum THEN 'menipis'
    ELSE 'aman'
  END AS status_dasar
`;

const SELECT_ITEM_COLUMNS = `
  id,
  kode_barang,
  nama_barang,
  kategori,
  satuan,
  stok_awal,
  stok_terkini,
  batas_minimum,
  COALESCE(harga_jual, harga) AS harga_jual,
  harga_beli,
  COALESCE(harga_jual, harga) AS harga,
  COALESCE(penanda, '') AS penanda,
  COALESCE(status_manual, 'Aman') AS status_manual,
  ${STATUS_SQL},
  updated_at
`;

// GET /api/v1/stocks
const getAllStocks = async (req, res) => {
  try {
    const { kategori } = req.query;
    const values = [];
    let whereClause = '';

    if (kategori) {
      values.push(kategori);
      whereClause = `WHERE LOWER(kategori) = LOWER($1)`;
    }

    const query = `
      SELECT ${SELECT_ITEM_COLUMNS}
      FROM items
      ${whereClause}
      ORDER BY id ASC
    `;

    const result = await pool.query(query, values);

    return res.status(200).json({
      status: 'success',
      message: 'Data stok barang berhasil diambil',
      total: result.rowCount,
      data: result.rows,
    });
  } catch (error) {
    console.error('Error getAllStocks:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil data stok barang dari server',
    });
  }
};

// GET /api/v1/stocks/:id
const getStockById = async (req, res) => {
  const { id } = req.params;
  try {
    const isNumericId = /^\d+$/.test(String(id));
    const result = await pool.query(
      isNumericId
        ? `SELECT ${SELECT_ITEM_COLUMNS} FROM items WHERE id = $1`
        : `SELECT ${SELECT_ITEM_COLUMNS} FROM items WHERE LOWER(kode_barang) = LOWER($1)`,
      [id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        status: 'fail',
        message: 'Barang tidak ditemukan',
      });
    }

    return res.status(200).json({
      status: 'success',
      data: result.rows[0],
    });
  } catch (error) {
    console.error('Error getStockById:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil detail barang',
    });
  }
};

// POST /api/v1/stocks
const createStock = async (req, res) => {
  const {
    kode_barang,
    nama_barang,
    kategori,
    satuan,
    stok_awal,
    batas_minimum,
    penanda,
    status_manual,
    harga,
    harga_jual,
    harga_beli,
  } = req.body;

  const resolvedHargaJual =
    harga_jual !== undefined ? harga_jual : harga !== undefined ? harga : null;
  const cleanKode =
    kode_barang && String(kode_barang).trim() ? String(kode_barang).trim() : null;
  const cleanNama = String(nama_barang || '').trim();
  const isMenuCategory = ['roti manis', 'roti asin', 'tambahan'].includes(
    String(kategori || '').trim().toLowerCase()
  );

  try {
    const dupCheckQuery = isMenuCategory
      ? `SELECT id FROM items
         WHERE LOWER(TRIM(nama_barang)) = LOWER(TRIM($1))
           AND LOWER(kategori) IN ('roti manis', 'roti asin', 'tambahan')
         LIMIT 1`
      : `SELECT id FROM items
         WHERE LOWER(TRIM(nama_barang)) = LOWER(TRIM($1))
           AND LOWER(kategori) = LOWER($2)
         LIMIT 1`;
    const dupRes = await pool.query(
      dupCheckQuery,
      isMenuCategory ? [cleanNama] : [cleanNama, kategori]
    );
    if (dupRes.rowCount > 0) {
      return res.status(400).json({
        status: 'fail',
        message: `Menu "${cleanNama}" sudah terdaftar, tidak boleh duplikat.`,
      });
    }

    const query = `
      INSERT INTO items
        (kode_barang, nama_barang, kategori, satuan, stok_awal, stok_terkini, batas_minimum, harga_jual, harga_beli, harga, penanda, status_manual)
      VALUES ($1, $2, $3, $4, $5, $5, $6, $7, $8, $7, $9, $10)
      RETURNING ${SELECT_ITEM_COLUMNS}
    `;

    const result = await pool.query(query, [
      cleanKode,
      cleanNama,
      kategori,
      satuan,
      stok_awal,
      batas_minimum,
      resolvedHargaJual,
      harga_beli ?? null,
      penanda || '',
      status_manual || 'Aman',
    ]);

    let created = result.rows[0];

    // Buat kode_barang otomatis jika tidak dikirimkan agar konsisten dengan kode dataset
    if (!created.kode_barang) {
      const catLower = String(kategori || '').toLowerCase();
      const prefix =
        catLower === 'roti manis' || catLower === 'roti asin'
          ? 'PR'
          : catLower === 'tambahan'
          ? 'AD'
          : catLower === 'topping'
          ? 'BB'
          : 'ITM';
      const generatedCode = `${prefix}${String(created.id).padStart(3, '0')}`;
      const codeUpdate = await pool.query(
        `UPDATE items SET kode_barang = $1 WHERE id = $2 AND kode_barang IS NULL
         RETURNING ${SELECT_ITEM_COLUMNS}`,
        [generatedCode, created.id]
      );
      if (codeUpdate.rowCount > 0) {
        created = codeUpdate.rows[0];
      }
    }

    invalidateAiCache();

    return res.status(201).json({
      status: 'success',
      message: 'Barang baru berhasil ditambahkan',
      data: created,
    });
  } catch (error) {
    console.error('Error createStock:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal menambahkan barang baru',
    });
  }
};

// PUT /api/v1/stocks/:id
const updateStock = async (req, res) => {
  const { id } = req.params;
  const {
    kode_barang,
    nama_barang,
    kategori,
    satuan,
    stok_awal,
    stok_terkini,
    batas_minimum,
    penanda,
    status_manual,
    harga,
    harga_jual,
    harga_beli,
  } = req.body;

  try {
    const beforeRes = await pool.query(
      "SELECT kategori, satuan, stok_terkini, batas_minimum, COALESCE(status_manual, 'Aman') AS status_manual FROM items WHERE id = $1",
      [id]
    );
    const prevRow = beforeRes.rows[0] || null;

    if (nama_barang !== undefined && String(nama_barang || '').trim()) {
      const cleanNama = String(nama_barang).trim();
      const targetCat = kategori || prevRow?.kategori || '';
      const isMenuCategory = ['roti manis', 'roti asin', 'tambahan'].includes(
        String(targetCat).trim().toLowerCase()
      );
      const dupCheckQuery = isMenuCategory
        ? `SELECT id FROM items
           WHERE LOWER(TRIM(nama_barang)) = LOWER(TRIM($1))
             AND LOWER(kategori) IN ('roti manis', 'roti asin', 'tambahan')
             AND id <> $2
           LIMIT 1`
        : `SELECT id FROM items
           WHERE LOWER(TRIM(nama_barang)) = LOWER(TRIM($1))
             AND LOWER(kategori) = LOWER($3)
             AND id <> $2
           LIMIT 1`;
      const dupRes = await pool.query(
        dupCheckQuery,
        isMenuCategory ? [cleanNama, id] : [cleanNama, id, targetCat]
      );
      if (dupRes.rowCount > 0) {
        return res.status(400).json({
          status: 'fail',
          message: `Menu "${cleanNama}" sudah terdaftar, tidak boleh duplikat.`,
        });
      }
    }

    const hasHargaJual =
      Object.prototype.hasOwnProperty.call(req.body, 'harga_jual') ||
      Object.prototype.hasOwnProperty.call(req.body, 'harga');
    const resolvedHargaJual =
      harga_jual !== undefined ? harga_jual : harga !== undefined ? harga : null;
    const hasHargaBeli = Object.prototype.hasOwnProperty.call(req.body, 'harga_beli');
    const cleanKode =
      kode_barang !== undefined
        ? String(kode_barang || '').trim() || null
        : null;

    const query = `
      UPDATE items
      SET
        kode_barang = COALESCE($1, kode_barang),
        nama_barang = COALESCE($2, nama_barang),
        kategori = COALESCE($3, kategori),
        satuan = COALESCE($4, satuan),
        stok_awal = COALESCE($5, stok_awal),
        stok_terkini = COALESCE($6, stok_terkini),
        batas_minimum = COALESCE($7, batas_minimum),
        penanda = COALESCE($8, penanda),
        status_manual = COALESCE($9, status_manual),
        harga_jual = CASE WHEN $10::boolean THEN $11::numeric ELSE harga_jual END,
        harga = CASE WHEN $10::boolean THEN $11::numeric ELSE harga END,
        harga_beli = CASE WHEN $12::boolean THEN $13::numeric ELSE harga_beli END,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $14
      RETURNING ${SELECT_ITEM_COLUMNS}
    `;

    const result = await pool.query(query, [
      cleanKode,
      nama_barang ?? null,
      kategori ?? null,
      satuan ?? null,
      stok_awal ?? null,
      stok_terkini ?? null,
      batas_minimum ?? null,
      penanda === undefined ? null : (penanda ?? ''),
      status_manual ?? null,
      hasHargaJual,
      hasHargaJual ? resolvedHargaJual : null,
      hasHargaBeli,
      hasHargaBeli ? (harga_beli ?? null) : null,
      id,
    ]);

    if (result.rowCount === 0) {
      return res.status(404).json({
        status: 'fail',
        message: 'Barang tidak ditemukan',
      });
    }
    invalidateAiCache();

    if (prevRow) {
      const updated = result.rows[0];
      if (isAlertableCategory(updated.kategori)) {
        const prevEff = evaluateEffectiveStatus(
          prevRow.stok_terkini,
          prevRow.batas_minimum,
          prevRow.status_manual
        );
        const nextEff = evaluateEffectiveStatus(
          updated.stok_terkini,
          updated.batas_minimum,
          updated.status_manual
        );
        if (shouldNotifyTransition(prevEff, nextEff)) {
          sendCriticalStockSummary(pool, { onlyIfCritical: true }).catch((err) =>
            console.warn('[TelegramAlert] Gagal mengirim rekap stok kritis:', err.message)
          );
        }
      }
    }

    return res.status(200).json({
      status: 'success',
      message: 'Data barang berhasil diperbarui',
      data: result.rows[0],
    });
  } catch (error) {
    console.error('Error updateStock:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal memperbarui data barang',
    });
  }
};

// DELETE /api/v1/stocks/:id
const deleteStock = async (req, res) => {
  const { id } = req.params;

  try {
    const result = await pool.query(
      'DELETE FROM items WHERE id = $1 RETURNING id, kode_barang, nama_barang',
      [id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        status: 'fail',
        message: 'Barang tidak ditemukan',
      });
    }
    invalidateAiCache();

    return res.status(200).json({
      status: 'success',
      message: `Barang "${result.rows[0].nama_barang}" berhasil dihapus`,
    });
  } catch (error) {
    console.error('Error deleteStock:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal menghapus data barang',
    });
  }
};

// POST /api/v1/stocks/notify-telegram
const notifyTelegramStockSummary = async (req, res) => {
  try {
    const summaryResult = await sendCriticalStockSummary(pool, {
      onlyIfCritical: false,
    });

    if (!summaryResult.sent) {
      const reasonMap = {
        no_recipients: 'TELEGRAM_CHAT_ID belum dikonfigurasi pada server.',
        missing_telegram_token: 'TELEGRAM_BOT_TOKEN belum dikonfigurasi pada server.',
      };
      return res.status(502).json({
        status: 'fail',
        message:
          reasonMap[summaryResult.reason] ||
          'Gagal mengirim rekap stok ke Telegram. Periksa koneksi dan konfigurasi bot.',
        data: {
          sent: false,
          dryRun: Boolean(summaryResult.dryRun),
          reason: summaryResult.reason || 'send_failed',
          habis_count: summaryResult.habisCount,
          menipis_count: summaryResult.menipisCount,
          total_physical: summaryResult.totalPhysical,
        },
      });
    }

    const totalCritical = summaryResult.habisCount + summaryResult.menipisCount;
    const message = summaryResult.dryRun
      ? `Simulasi rekap stok Telegram berhasil (${summaryResult.habisCount} habis, ${summaryResult.menipisCount} menipis).`
      : totalCritical > 0
      ? `Rekap stok kritis berhasil dikirim ke Telegram (${summaryResult.habisCount} habis, ${summaryResult.menipisCount} menipis).`
      : 'Seluruh stok bahan baku & topping aman. Pesan status aman berhasil dikirim ke Telegram.';

    return res.status(200).json({
      status: 'success',
      message,
      data: {
        sent: true,
        dryRun: Boolean(summaryResult.dryRun),
        habis_count: summaryResult.habisCount,
        menipis_count: summaryResult.menipisCount,
        total_physical: summaryResult.totalPhysical,
      },
    });
  } catch (error) {
    console.error('Error notifyTelegramStockSummary:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan saat mengirim rekap stok ke Telegram',
    });
  }
};

module.exports = {
  getAllStocks,
  getStockById,
  createStock,
  updateStock,
  deleteStock,
  notifyTelegramStockSummary,
};
