const pool = require('../config/db');
const { invalidateAiCache } = require('./dashboardController');
const {
  isAlertableCategory,
  evaluateEffectiveStatus,
  shouldNotifyTransition,
  sendCriticalStockSummary,
} = require('../services/telegramAlertService');

const EXPENSE_CATEGORIES = ['Kemasan', 'Operasional', 'Lainnya'];
const COUNTABLE_INGREDIENT_PRESETS = [
  'Beef',
  'Sosis',
  'Telur Ayam',
  'Silverqueen',
  'Keju Slice',
];

const COUNTABLE_ITEM_ALIASES = {
  beef: ['smoked beef / daging sapi', 'smoked beef', 'beef'],
  'smoked beef': ['smoked beef / daging sapi', 'smoked beef', 'beef'],
  sosis: ['sosis'],
  'telur ayam': ['telur ayam', 'telur'],
  telur: ['telur ayam', 'telur'],
  silverqueen: ['coklat silverqueen', 'silverqueen'],
  'keju slice': ['keju slice'],
};

const getTodayDateWIB = () => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === 'year').value;
  const month = parts.find((p) => p.type === 'month').value;
  const day = parts.find((p) => p.type === 'day').value;

  return `${year}-${month}-${day}`;
};

const getDateListBetween = (startStr, endStr) => {
  const list = [];
  const start = new Date(`${startStr}T00:00:00Z`);
  const end = new Date(`${endStr}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return list;
  }
  const cur = new Date(start);
  while (cur <= end) {
    list.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return list;
};

const shiftDateDays = (dateStr, deltaDays) => {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
};

const computeNoteMetrics = (note, rotiTerjual = 0) => {
  const pengeluaran = Array.isArray(note.pengeluaran) ? note.pengeluaran : [];
  const totalPengeluaran = pengeluaran.reduce((sum, item) => {
    const val = Number(item?.nominal ?? 0);
    return sum + (Number.isFinite(val) && val > 0 ? val : 0);
  }, 0);

  const uangCash = Number(note.uangCash ?? 0) || 0;
  const modalKembalianAwal = Number(note.modalKembalianAwal ?? 0) || 0;
  const transfer = Number(note.transfer ?? 0) || 0;
  const sold = Number(rotiTerjual ?? 0) || 0;

  // CASH_IS_NET_OF_EXPENSES = true
  const omzet = uangCash - modalKembalianAwal + transfer + totalPengeluaran;
  const tunaiOmzet = uangCash - modalKembalianAwal + totalPengeluaran;
  const kasTunaiBersih = Math.max(0, uangCash - modalKembalianAwal);
  const rataRataPerRoti = sold > 0 ? omzet / sold : 0;
  const estimasiLaba = omzet - totalPengeluaran;
  const margin = omzet > 0 ? (estimasiLaba / omzet) * 100 : 0;

  return {
    rotiTerjual: sold,
    totalPengeluaran,
    uangCash,
    modalKembalianAwal,
    kasTunaiBersih,
    tunaiOmzet,
    transfer,
    omzet,
    rataRataPerRoti,
    estimasiLaba,
    margin,
  };
};

const mapRowToNote = (row, flowByDate = new Map()) => {
  const dateStr =
    typeof row.note_date === 'string'
      ? row.note_date.slice(0, 10)
      : row.note_date_str || '';
  const flow = flowByDate.get(dateStr) || { masuk: 0, keluar: 0 };

  const base = {
    id: `dn-${dateStr}`,
    dbId: row.id,
    date: dateStr,
    stokBahanTerhitung: Array.isArray(row.stok_bahan_terhitung)
      ? row.stok_bahan_terhitung
      : [],
    barangKosong: Array.isArray(row.barang_kosong) ? row.barang_kosong : [],
    pengeluaran: Array.isArray(row.pengeluaran) ? row.pengeluaran : [],
    uangCash: Number(row.uang_cash ?? 0),
    modalKembalianAwal: Number(row.modal_kembalian_awal ?? 0),
    transfer: Number(row.transfer ?? 0),
    catatan: row.catatan || '',
    createdBy: row.created_by || 'Pemilik ROKKUS',
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };

  const hasManualRotiTerjual =
    row.roti_terjual !== null && row.roti_terjual !== undefined;
  const resolvedRotiTerjual = hasManualRotiTerjual
    ? Number(row.roti_terjual)
    : Number(flow.keluar || 0);

  const metrics = computeNoteMetrics(base, resolvedRotiTerjual);

  return {
    ...base,
    ...metrics,
    isManualRotiTerjual: hasManualRotiTerjual,
    rotiMasuk: Number(flow.masuk || 0),
  };
};

const getBreadFlowsByDate = async (from = null, to = null) => {
  const conditions = [
    "(LOWER(i.kategori) = 'bahan_utama' OR LOWER(i.nama_barang) LIKE '%roti hijau pandan%')",
  ];
  const values = [];

  if (from) {
    values.push(from);
    conditions.push(`COALESCE(t.tanggal_transaksi, t.created_at::date) >= $${values.length}::date`);
  }
  if (to) {
    values.push(to);
    conditions.push(`COALESCE(t.tanggal_transaksi, t.created_at::date) <= $${values.length}::date`);
  }

  const res = await pool.query(
    `SELECT
       TO_CHAR(COALESCE(t.tanggal_transaksi, t.created_at::date), 'YYYY-MM-DD') AS trx_date,
       COALESCE(SUM(CASE WHEN t.tipe_transaksi = 'masuk' THEN t.jumlah ELSE 0 END), 0) AS masuk,
       COALESCE(SUM(CASE WHEN t.tipe_transaksi = 'keluar' THEN t.jumlah ELSE 0 END), 0) AS keluar
     FROM stock_transactions t
     JOIN items i ON t.item_id = i.id
     WHERE ${conditions.join(' AND ')}
     GROUP BY COALESCE(t.tanggal_transaksi, t.created_at::date)`,
    values
  );

  const map = new Map();
  res.rows.forEach((r) => {
    map.set(r.trx_date, {
      masuk: Number(r.masuk || 0),
      keluar: Number(r.keluar || 0),
    });
  });
  return map;
};

const getToppingExpenseForDate = async (dateStr) => {
  const res = await pool.query(
    `SELECT COALESCE(SUM(t.harga_beli), 0) AS total
     FROM stock_transactions t
     JOIN items i ON t.item_id = i.id
     WHERE LOWER(i.kategori) = 'topping'
       AND t.tipe_transaksi = 'masuk'
       AND t.harga_beli IS NOT NULL
       AND COALESCE(t.tanggal_transaksi, t.created_at::date) = $1::date`,
    [dateStr]
  );
  return Number(res.rows[0]?.total || 0);
};

const syncDailyFinancialSummary = async (enrichedNote) => {
  if (!enrichedNote || !enrichedNote.date) return;
  await pool.query(
    `INSERT INTO daily_financial_summaries
      (tanggal, roti_dibawa, roti_terjual, uang_cash, modal_kembalian_awal, transfer,
       total_pengeluaran, total_omzet, estimasi_laba, rata_rata_per_roti,
       status_data, sumber_file, catatan, daily_note_id, updated_at)
     VALUES ($1::date, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'TERCATAT_WEB', 'daily_notes', $11, $12, CURRENT_TIMESTAMP)
     ON CONFLICT (tanggal) DO UPDATE SET
       roti_dibawa = EXCLUDED.roti_dibawa,
       roti_terjual = EXCLUDED.roti_terjual,
       uang_cash = EXCLUDED.uang_cash,
       modal_kembalian_awal = EXCLUDED.modal_kembalian_awal,
       transfer = EXCLUDED.transfer,
       total_pengeluaran = EXCLUDED.total_pengeluaran,
       total_omzet = EXCLUDED.total_omzet,
       estimasi_laba = EXCLUDED.estimasi_laba,
       rata_rata_per_roti = EXCLUDED.rata_rata_per_roti,
       catatan = EXCLUDED.catatan,
       daily_note_id = EXCLUDED.daily_note_id,
       updated_at = CURRENT_TIMESTAMP`,
    [
      enrichedNote.date,
      Number(enrichedNote.rotiMasuk || 0),
      Number(enrichedNote.rotiTerjual || 0),
      Number(enrichedNote.uangCash || 0),
      Number(enrichedNote.modalKembalianAwal || 0),
      Number(enrichedNote.transfer || 0),
      Number(enrichedNote.totalPengeluaran || 0),
      Number(enrichedNote.omzet || 0),
      Number(enrichedNote.estimasiLaba || 0),
      Math.round(Number(enrichedNote.rataRataPerRoti || 0) * 100) / 100,
      enrichedNote.catatan || '',
      enrichedNote.dbId || null,
    ]
  );
};

const syncCountableIngredientsAndNotify = async (stokBahanTerhitung, noteDate) => {
  if (!Array.isArray(stokBahanTerhitung) || stokBahanTerhitung.length === 0) return;

  try {
    const latestRes = await pool.query(
      "SELECT TO_CHAR(MAX(note_date), 'YYYY-MM-DD') AS max_date FROM daily_notes"
    );
    const maxDate = latestRes.rows[0]?.max_date || null;
    if (maxDate && noteDate < maxDate) {
      return;
    }

    const itemsRes = await pool.query(
      `SELECT id, nama_barang, kategori, satuan, stok_terkini, batas_minimum,
              COALESCE(status_manual, 'Aman') AS status_manual
       FROM items
       WHERE LOWER(kategori) IN ('bahan_utama', 'topping')`
    );

    const itemByLowerName = new Map(
      itemsRes.rows.map((row) => [String(row.nama_barang || '').trim().toLowerCase(), row])
    );

    let anyUpdated = false;
    let hasCriticalTransition = false;

    for (const entry of stokBahanTerhitung) {
      const entryKey = String(entry?.nama || '').trim().toLowerCase();
      if (!entryKey) continue;

      const candidateNames = [entryKey, ...(COUNTABLE_ITEM_ALIASES[entryKey] || [])];
      let matched = null;
      for (const name of candidateNames) {
        if (itemByLowerName.has(name)) {
          matched = itemByLowerName.get(name);
          break;
        }
      }
      if (!matched) continue;

      const prevStok = Number(matched.stok_terkini ?? 0);
      const prevStatusManual = matched.status_manual || 'Aman';
      const batasMin = Number(matched.batas_minimum ?? 0);
      const newStok = Math.max(0, Math.round((Number(entry.sisa) || 0) * 100) / 100);
      const dari = Math.max(0, Number(entry.dari) || 0);

      let newStatusManual = 'Aman';
      if (newStok <= 0) {
        newStatusManual = 'Habis';
      } else if (newStok <= batasMin || (dari > 0 && newStok / dari <= 0.25)) {
        newStatusManual = 'Hampir Habis';
      }

      if (newStok !== prevStok || newStatusManual !== prevStatusManual) {
        await pool.query(
          `UPDATE items
           SET stok_terkini = $1, status_manual = $2, updated_at = CURRENT_TIMESTAMP
           WHERE id = $3`,
          [newStok, newStatusManual, matched.id]
        );
        matched.stok_terkini = newStok;
        matched.status_manual = newStatusManual;
        anyUpdated = true;

        if (isAlertableCategory(matched.kategori)) {
          const prevEff = evaluateEffectiveStatus(prevStok, batasMin, prevStatusManual);
          const nextEff = evaluateEffectiveStatus(newStok, batasMin, newStatusManual);
          if (shouldNotifyTransition(prevEff, nextEff)) {
            hasCriticalTransition = true;
          }
        }
      }
    }

    if (anyUpdated) {
      invalidateAiCache();
    }

    if (hasCriticalTransition) {
      sendCriticalStockSummary(pool, { onlyIfCritical: true }).catch((err) =>
        console.warn('[TelegramAlert] Gagal mengirim rekap stok catatan harian:', err.message)
      );
    }
  } catch (err) {
    console.warn('[DailyNote] Gagal sinkronisasi stok bahan terhitung:', err.message);
  }
};

// GET /api/v1/daily-notes
const getDailyNotes = async (req, res) => {
  try {
    const { from, to } = req.query;
    const conditions = [];
    const values = [];

    if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
      values.push(from);
      conditions.push(`note_date >= $${values.length}::date`);
    }
    if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
      values.push(to);
      conditions.push(`note_date <= $${values.length}::date`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [notesRes, flowMap] = await Promise.all([
      pool.query(
        `SELECT id, TO_CHAR(note_date, 'YYYY-MM-DD') AS note_date_str,
                stok_bahan_terhitung, barang_kosong, pengeluaran,
                uang_cash, modal_kembalian_awal, transfer, roti_terjual,
                catatan, created_by, updated_at
         FROM daily_notes
         ${whereClause}
         ORDER BY note_date DESC`,
        values
      ),
      getBreadFlowsByDate(from || null, to || null),
    ]);

    const data = notesRes.rows.map((row) => mapRowToNote(row, flowMap));

    return res.status(200).json({
      status: 'success',
      message: 'Daftar catatan harian berhasil diambil',
      total: data.length,
      data,
    });
  } catch (error) {
    console.error('Error getDailyNotes:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil daftar catatan harian',
    });
  }
};

// GET /api/v1/daily-notes/:date
const getDailyNoteByDate = async (req, res) => {
  const { date } = req.params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({
      status: 'fail',
      message: 'Format tanggal tidak valid. Gunakan YYYY-MM-DD.',
    });
  }

  try {
    const [noteRes, flowMap] = await Promise.all([
      pool.query(
        `SELECT id, TO_CHAR(note_date, 'YYYY-MM-DD') AS note_date_str,
                stok_bahan_terhitung, barang_kosong, pengeluaran,
                uang_cash, modal_kembalian_awal, transfer, roti_terjual,
                catatan, created_by, updated_at
         FROM daily_notes
         WHERE note_date = $1::date`,
        [date]
      ),
      getBreadFlowsByDate(date, date),
    ]);

    if (noteRes.rowCount === 0) {
      return res.status(200).json({
        status: 'success',
        data: null,
      });
    }

    return res.status(200).json({
      status: 'success',
      data: mapRowToNote(noteRes.rows[0], flowMap),
    });
  } catch (error) {
    console.error('Error getDailyNoteByDate:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal mengambil detail catatan harian',
    });
  }
};

const normalizeNoteInput = (body, fallbackDate, user) => {
  const date = body.date || fallbackDate;

  const stokBahanTerhitung = (Array.isArray(body.stokBahanTerhitung) ? body.stokBahanTerhitung : [])
    .filter((row) => String(row?.nama || '').trim())
    .map((row) => ({
      nama: String(row.nama).trim(),
      sisa: Math.max(0, Number(row.sisa) || 0),
      dari: Math.max(0, Number(row.dari) || 0),
    }));

  const barangKosong = Array.from(
    new Set(
      (Array.isArray(body.barangKosong) ? body.barangKosong : [])
        .map((t) => String(t || '').trim())
        .filter(Boolean)
    )
  );

  const pengeluaran = (Array.isArray(body.pengeluaran) ? body.pengeluaran : [])
    .filter((exp) => String(exp?.keterangan || '').trim())
    .map((exp) => ({
      keterangan: String(exp.keterangan).trim(),
      kategori: EXPENSE_CATEGORIES.includes(exp.kategori) ? exp.kategori : 'Operasional',
      nominal: Math.max(0, Math.round(Number(exp.nominal) || 0)),
    }));

  const rawManualSold =
    body.rotiTerjual !== undefined
      ? body.rotiTerjual
      : body.roti_terjual !== undefined
      ? body.roti_terjual
      : body.total_barang_keluar;
  const today = getTodayDateWIB();
  const parsedManualSold =
    date !== today &&
    rawManualSold !== undefined &&
    rawManualSold !== null &&
    rawManualSold !== '' &&
    Number.isFinite(Number(rawManualSold)) &&
    Number(rawManualSold) >= 0
      ? Math.round(Number(rawManualSold) * 100) / 100
      : null;

  return {
    date,
    stokBahanTerhitung,
    barangKosong,
    pengeluaran,
    uangCash: Math.max(0, Math.round(Number(body.uangCash) || 0)),
    modalKembalianAwal: Math.max(0, Math.round(Number(body.modalKembalianAwal) || 0)),
    transfer: Math.max(0, Math.round(Number(body.transfer) || 0)),
    rotiTerjual: parsedManualSold,
    catatan: String(body.catatan || '').trim(),
    createdBy: String(body.createdBy || user?.nama || 'Pemilik ROKKUS').trim(),
  };
};

// POST /api/v1/daily-notes
const createDailyNote = async (req, res) => {
  const today = getTodayDateWIB();
  const input = normalizeNoteInput(req.body, today, req.user);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return res.status(400).json({
      status: 'fail',
      message: 'Format tanggal harus YYYY-MM-DD',
    });
  }

  if (input.date > today) {
    return res.status(400).json({
      status: 'fail',
      message: 'Tanggal catatan tidak boleh melebihi hari ini.',
    });
  }

  try {
    const result = await pool.query(
      `INSERT INTO daily_notes
        (note_date, stok_bahan_terhitung, barang_kosong, pengeluaran, uang_cash, modal_kembalian_awal, transfer, roti_terjual, catatan, created_by, user_id, updated_at)
       VALUES ($1::date, $2::jsonb, $3::jsonb, $4::jsonb, $5, $6, $7, $8, $9, $10, $11, CURRENT_TIMESTAMP)
       ON CONFLICT (note_date) DO UPDATE SET
         stok_bahan_terhitung = EXCLUDED.stok_bahan_terhitung,
         barang_kosong = EXCLUDED.barang_kosong,
         pengeluaran = EXCLUDED.pengeluaran,
         uang_cash = EXCLUDED.uang_cash,
         modal_kembalian_awal = EXCLUDED.modal_kembalian_awal,
         transfer = EXCLUDED.transfer,
         roti_terjual = EXCLUDED.roti_terjual,
         catatan = EXCLUDED.catatan,
         created_by = EXCLUDED.created_by,
         user_id = EXCLUDED.user_id,
         updated_at = CURRENT_TIMESTAMP
       RETURNING id, TO_CHAR(note_date, 'YYYY-MM-DD') AS note_date_str,
                 stok_bahan_terhitung, barang_kosong, pengeluaran,
                 uang_cash, modal_kembalian_awal, transfer, roti_terjual,
                 catatan, created_by, updated_at`,
      [
        input.date,
        JSON.stringify(input.stokBahanTerhitung),
        JSON.stringify(input.barangKosong),
        JSON.stringify(input.pengeluaran),
        input.uangCash,
        input.modalKembalianAwal,
        input.transfer,
        input.rotiTerjual,
        input.catatan,
        input.createdBy,
        req.user?.id || null,
      ]
    );

    const flowMap = await getBreadFlowsByDate(input.date, input.date);
    const enriched = mapRowToNote(result.rows[0], flowMap);
    await syncDailyFinancialSummary(enriched);
    await syncCountableIngredientsAndNotify(input.stokBahanTerhitung, input.date);

    return res.status(201).json({
      status: 'success',
      message: 'Catatan harian berhasil disimpan',
      data: enriched,
    });
  } catch (error) {
    console.error('Error createDailyNote:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal menyimpan catatan harian',
    });
  }
};

// PUT /api/v1/daily-notes/:date
const updateDailyNote = async (req, res) => {
  const { date } = req.params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({
      status: 'fail',
      message: 'Format tanggal harus YYYY-MM-DD',
    });
  }

  const today = getTodayDateWIB();
  if (date > today) {
    return res.status(400).json({
      status: 'fail',
      message: 'Tanggal catatan tidak boleh melebihi hari ini.',
    });
  }

  const input = normalizeNoteInput({ ...req.body, date }, date, req.user);

  try {
    const result = await pool.query(
      `INSERT INTO daily_notes
        (note_date, stok_bahan_terhitung, barang_kosong, pengeluaran, uang_cash, modal_kembalian_awal, transfer, roti_terjual, catatan, created_by, user_id, updated_at)
       VALUES ($1::date, $2::jsonb, $3::jsonb, $4::jsonb, $5, $6, $7, $8, $9, $10, $11, CURRENT_TIMESTAMP)
       ON CONFLICT (note_date) DO UPDATE SET
         stok_bahan_terhitung = EXCLUDED.stok_bahan_terhitung,
         barang_kosong = EXCLUDED.barang_kosong,
         pengeluaran = EXCLUDED.pengeluaran,
         uang_cash = EXCLUDED.uang_cash,
         modal_kembalian_awal = EXCLUDED.modal_kembalian_awal,
         transfer = EXCLUDED.transfer,
         roti_terjual = EXCLUDED.roti_terjual,
         catatan = EXCLUDED.catatan,
         created_by = EXCLUDED.created_by,
         user_id = EXCLUDED.user_id,
         updated_at = CURRENT_TIMESTAMP
       RETURNING id, TO_CHAR(note_date, 'YYYY-MM-DD') AS note_date_str,
                 stok_bahan_terhitung, barang_kosong, pengeluaran,
                 uang_cash, modal_kembalian_awal, transfer, roti_terjual,
                 catatan, created_by, updated_at`,
      [
        date,
        JSON.stringify(input.stokBahanTerhitung),
        JSON.stringify(input.barangKosong),
        JSON.stringify(input.pengeluaran),
        input.uangCash,
        input.modalKembalianAwal,
        input.transfer,
        input.rotiTerjual,
        input.catatan,
        input.createdBy,
        req.user?.id || null,
      ]
    );

    const flowMap = await getBreadFlowsByDate(date, date);
    const enriched = mapRowToNote(result.rows[0], flowMap);
    await syncDailyFinancialSummary(enriched);
    await syncCountableIngredientsAndNotify(input.stokBahanTerhitung, date);

    return res.status(200).json({
      status: 'success',
      message: 'Catatan harian berhasil diperbarui',
      data: enriched,
    });
  } catch (error) {
    console.error('Error updateDailyNote:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal memperbarui catatan harian',
    });
  }
};

// GET /api/v1/daily-notes/status
const getDailyNoteStatus = async (req, res) => {
  try {
    const today = getTodayDateWIB();
    const endDate =
      req.query.to && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to) ? req.query.to : today;
    const startDate =
      req.query.from && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from)
        ? req.query.from
        : shiftDateDays(endDate, -29);

    const [notesRes, latestRes, flowMap, todayToppingExpense] = await Promise.all([
      pool.query(
        `SELECT id, TO_CHAR(note_date, 'YYYY-MM-DD') AS note_date_str,
                stok_bahan_terhitung, barang_kosong, pengeluaran,
                uang_cash, modal_kembalian_awal, transfer, roti_terjual,
                catatan, created_by, updated_at
         FROM daily_notes
         WHERE note_date >= $1::date AND note_date <= $2::date
         ORDER BY note_date DESC`,
        [startDate, endDate]
      ),
      pool.query(
        `SELECT id, TO_CHAR(note_date, 'YYYY-MM-DD') AS note_date_str,
                stok_bahan_terhitung, barang_kosong, pengeluaran,
                uang_cash, modal_kembalian_awal, transfer, roti_terjual,
                catatan, created_by, updated_at
         FROM daily_notes
         ORDER BY note_date DESC
         LIMIT 1`
      ),
      getBreadFlowsByDate(startDate, endDate > today ? endDate : today),
      getToppingExpenseForDate(today),
    ]);

    const noteMap = new Map();
    notesRes.rows.forEach((row) => {
      const mapped = mapRowToNote(row, flowMap);
      noteMap.set(mapped.date, mapped);
    });

    const dates = getDateListBetween(startDate, endDate);
    const days = dates.map((d) => {
      const note = noteMap.get(d);
      return {
        date: d,
        hasNote: Boolean(note),
        updatedAt: note?.updatedAt || null,
        createdBy: note?.createdBy || null,
      };
    });

    const recordedCount = days.filter((d) => d.hasNote).length;
    const missingDates = days.filter((d) => !d.hasNote).map((d) => d.date);

    let latestNote = null;
    if (latestRes.rowCount > 0) {
      const latestRow = latestRes.rows[0];
      const latestDate = latestRow.note_date_str;
      if (!flowMap.has(latestDate)) {
        const latestFlow = await getBreadFlowsByDate(latestDate, latestDate);
        latestNote = mapRowToNote(latestRow, latestFlow);
      } else {
        latestNote = mapRowToNote(latestRow, flowMap);
      }
    }

    let todayNote = noteMap.get(today) || null;
    if (!todayNote && (today < startDate || today > endDate)) {
      const todayRes = await pool.query(
        `SELECT id, TO_CHAR(note_date, 'YYYY-MM-DD') AS note_date_str,
                stok_bahan_terhitung, barang_kosong, pengeluaran,
                uang_cash, modal_kembalian_awal, transfer, roti_terjual,
                catatan, created_by, updated_at
         FROM daily_notes
         WHERE note_date = $1::date`,
        [today]
      );
      if (todayRes.rowCount > 0) {
        todayNote = mapRowToNote(todayRes.rows[0], flowMap);
      }
    }

    const todaySalesQty = Number(flowMap.get(today)?.keluar || 0);

    return res.status(200).json({
      status: 'success',
      data: {
        from: startDate,
        to: endDate,
        days,
        totalDays: days.length,
        recordedCount,
        missingDates,
        todayHasNote: Boolean(todayNote),
        todayNote,
        todaySalesQty,
        todayToppingExpense,
        latestNote,
      },
    });
  } catch (error) {
    console.error('Error getDailyNoteStatus:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal memuat status catatan harian',
    });
  }
};

// GET /api/v1/daily-notes/suggestions
const getDailyNoteSuggestions = async (req, res) => {
  try {
    const notesRes = await pool.query(
      `SELECT stok_bahan_terhitung, barang_kosong, pengeluaran
       FROM daily_notes
       ORDER BY note_date DESC`
    );

    const expenseMap = new Map();
    const ingFreq = new Map();
    const displayIng = new Map();
    const emptyFreq = new Map();
    const displayEmpty = new Map();

    COUNTABLE_INGREDIENT_PRESETS.forEach((preset) => {
      const key = preset.toLowerCase();
      ingFreq.set(key, 1);
      displayIng.set(key, preset);
    });

    notesRes.rows.forEach((row) => {
      const pengeluaran = Array.isArray(row.pengeluaran) ? row.pengeluaran : [];
      pengeluaran.forEach((exp) => {
        const label = String(exp?.keterangan || '').trim();
        if (!label) return;
        const key = label.toLowerCase();
        const existing = expenseMap.get(key);
        if (!existing) {
          expenseMap.set(key, {
            keterangan: label,
            lastNominal: Number(exp.nominal) || 0,
            lastKategori: exp.kategori || 'Operasional',
            count: 1,
          });
        } else {
          existing.count += 1;
        }
      });

      const stokBahan = Array.isArray(row.stok_bahan_terhitung)
        ? row.stok_bahan_terhitung
        : [];
      stokBahan.forEach((item) => {
        const name = String(item?.nama || '').trim();
        if (!name) return;
        const key = name.toLowerCase();
        ingFreq.set(key, (ingFreq.get(key) || 0) + 1);
        if (!displayIng.has(key)) displayIng.set(key, name);
      });

      const barangKosong = Array.isArray(row.barang_kosong) ? row.barang_kosong : [];
      barangKosong.forEach((tag) => {
        const name = String(tag || '').trim();
        if (!name) return;
        const key = name.toLowerCase();
        emptyFreq.set(key, (emptyFreq.get(key) || 0) + 1);
        if (!displayEmpty.has(key)) displayEmpty.set(key, name);
      });
    });

    const expenses = Array.from(expenseMap.values()).sort(
      (a, b) => b.count - a.count || a.keterangan.localeCompare(b.keterangan)
    );

    const countableIngredients = Array.from(displayIng.entries())
      .sort(
        (a, b) =>
          (ingFreq.get(b[0]) || 0) - (ingFreq.get(a[0]) || 0) ||
          a[1].localeCompare(b[1])
      )
      .map(([, label]) => label);

    const barangKosongTags = Array.from(displayEmpty.entries())
      .sort(
        (a, b) =>
          (emptyFreq.get(b[0]) || 0) - (emptyFreq.get(a[0]) || 0) ||
          a[1].localeCompare(b[1])
      )
      .map(([, label]) => label);

    return res.status(200).json({
      status: 'success',
      data: {
        expenses,
        countableIngredients,
        barangKosongTags,
      },
    });
  } catch (error) {
    console.error('Error getDailyNoteSuggestions:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal memuat saran catatan harian',
    });
  }
};

module.exports = {
  getDailyNotes,
  getDailyNoteByDate,
  createDailyNote,
  updateDailyNote,
  getDailyNoteStatus,
  getDailyNoteSuggestions,
  getTodayDateWIB,
  getDateListBetween,
  computeNoteMetrics,
  mapRowToNote,
  getBreadFlowsByDate,
};
