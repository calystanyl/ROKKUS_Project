const pool = require('../config/db');
const {
  getTodayDateWIB,
  getDateListBetween,
  mapRowToNote,
  getBreadFlowsByDate,
} = require('./dailyNoteController');

const EXPENSE_CATEGORIES = ['Kemasan', 'Operasional', 'Lainnya'];
const TOPPING_EXPENSE_CATEGORY = 'Pembelian Bahan (Topping)';
const MENU_CATEGORIES = ['Roti Manis', 'Roti Asin'];

const getCurrentMonthWIB = () => getTodayDateWIB().slice(0, 7);

const getMonthRange = (monthStr) => {
  const [yStr, mStr] = String(monthStr || getCurrentMonthWIB()).split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  return {
    from: `${year}-${mm}-01`,
    to: `${year}-${mm}-${String(daysInMonth).padStart(2, '0')}`,
    daysInMonth,
  };
};

const getPreviousMonthString = (monthStr) => {
  const [yStr, mStr] = String(monthStr || getCurrentMonthWIB()).split('-');
  let year = Number(yStr);
  let month = Number(mStr) - 1;
  if (month < 1) {
    month = 12;
    year -= 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
};

const calculatePercentChange = (current, previous) => {
  const curr = Number(current) || 0;
  const prev = Number(previous) || 0;
  if (prev === 0) {
    if (curr === 0) return { percent: 0, direction: 'flat' };
    return { percent: null, direction: curr > 0 ? 'up' : 'down' };
  }
  const pct = ((curr - prev) / Math.abs(prev)) * 100;
  const rounded = Math.round(pct * 10) / 10;
  if (rounded > 0) return { percent: rounded, direction: 'up' };
  if (rounded < 0) return { percent: rounded, direction: 'down' };
  return { percent: 0, direction: 'flat' };
};

const fetchNotesInRange = async (from, to) => {
  const [notesRes, flowMap] = await Promise.all([
    pool.query(
      `SELECT id, TO_CHAR(note_date, 'YYYY-MM-DD') AS note_date_str,
              stok_bahan_terhitung, barang_kosong, pengeluaran,
              uang_cash, modal_kembalian_awal, transfer, roti_terjual,
              catatan, created_by, updated_at
       FROM daily_notes
       WHERE note_date >= $1::date AND note_date <= $2::date
       ORDER BY note_date ASC`,
      [from, to]
    ),
    getBreadFlowsByDate(from, to),
  ]);

  return notesRes.rows.map((row) => mapRowToNote(row, flowMap));
};

const fetchToppingPurchasesInRange = async (from, to) => {
  const res = await pool.query(
    `SELECT
       TO_CHAR(COALESCE(t.tanggal_transaksi, t.created_at::date), 'YYYY-MM-DD') AS trx_date,
       i.nama_barang AS topping_name,
       t.harga_beli AS nominal
     FROM stock_transactions t
     JOIN items i ON t.item_id = i.id
     WHERE LOWER(i.kategori) = 'topping'
       AND t.tipe_transaksi = 'masuk'
       AND t.harga_beli IS NOT NULL
       AND t.harga_beli > 0
       AND COALESCE(t.tanggal_transaksi, t.created_at::date) >= $1::date
       AND COALESCE(t.tanggal_transaksi, t.created_at::date) <= $2::date`,
    [from, to]
  );

  return res.rows.map((r) => ({
    date: r.trx_date,
    toppingName: r.topping_name,
    nominal: Number(r.nominal || 0),
  }));
};

const aggregateTopMenus = async (from, to) => {
  const [menusRes, keluarRes] = await Promise.all([
    pool.query(
      `SELECT id, kode_barang, nama_barang, kategori, COALESCE(harga_jual, harga) AS harga
       FROM items
       WHERE kategori = ANY($1::text[])`,
      [MENU_CATEGORIES]
    ),
    pool.query(
      `SELECT t.catatan
       FROM stock_transactions t
       WHERE t.tipe_transaksi = 'keluar'
         AND COALESCE(t.tanggal_transaksi, t.created_at::date) >= $1::date
         AND COALESCE(t.tanggal_transaksi, t.created_at::date) <= $2::date`,
      [from, to]
    ),
  ]);

  const keluarNotes = keluarRes.rows.map((r) => String(r.catatan || ''));
  let totalPcs = 0;

  const products = menusRes.rows
    .map((menu) => {
      const escapedName = menu.nama_barang.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`${escapedName}\\s+(\\d+)`, 'i');
      const pcsSold = keluarNotes.reduce((sum, note) => {
        const match = note.match(regex);
        return sum + (match ? Number(match[1]) : 0);
      }, 0);
      totalPcs += pcsSold;
      const harga = menu.harga !== null && menu.harga !== undefined ? Number(menu.harga) : null;
      return {
        menuItemId: String(menu.id),
        kodeBarang: menu.kode_barang || null,
        name: menu.nama_barang,
        category: menu.kategori,
        pcsSold,
        harga,
        estimasiOmzet: harga !== null ? pcsSold * harga : null,
      };
    })
    .filter((p) => p.pcsSold > 0)
    .map((p) => ({
      ...p,
      percentage: totalPcs > 0 ? Math.round((p.pcsSold / totalPcs) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.pcsSold - a.pcsSold);

  return products;
};

const fetchStockRecapsByMonth = async (month) => {
  const res = await pool.query(
    `SELECT
       r.id,
       r.periode_bulan,
       r.item_id,
       r.kode_bahan_baku,
       r.nama_bahan_baku,
       r.satuan,
       r.stok_minimum,
       r.stok_awal,
       r.total_masuk,
       r.total_keluar,
       r.stok_akhir,
       r.rencana_pembelian_berikutnya,
       r.cadangan,
       r.rentang_beli_min,
       r.rentang_beli_max,
       r.stok_minimum_status,
       r.status_stok,
       r.status_analisis,
       r.tipe_data,
       r.catatan,
       i.stok_terkini AS stok_terkini_item,
       i.satuan AS satuan_item
     FROM monthly_stock_recaps r
     LEFT JOIN items i ON r.item_id = i.id
     WHERE r.periode_bulan = $1
     ORDER BY r.kode_bahan_baku ASC`,
    [month]
  );

  const toNumOrNull = (v) => (v !== null && v !== undefined ? Number(v) : null);

  return res.rows.map((row) => ({
    id: row.id,
    periodeBulan: row.periode_bulan,
    itemId: row.item_id,
    kodeBahanBaku: row.kode_bahan_baku,
    namaBahanBaku: row.nama_bahan_baku,
    satuan: row.satuan,
    stokMinimum: toNumOrNull(row.stok_minimum),
    stokAwal: toNumOrNull(row.stok_awal),
    totalMasuk: toNumOrNull(row.total_masuk),
    totalKeluar: toNumOrNull(row.total_keluar),
    stokAkhir: toNumOrNull(row.stok_akhir),
    rencanaPembelianBerikutnya: toNumOrNull(row.rencana_pembelian_berikutnya),
    cadangan: toNumOrNull(row.cadangan),
    rentangBeliMin: toNumOrNull(row.rentang_beli_min),
    rentangBeliMax: toNumOrNull(row.rentang_beli_max),
    stokMinimumStatus: row.stok_minimum_status || '',
    statusStok: row.status_stok || '',
    statusAnalisis: row.status_analisis || '',
    tipeData: row.tipe_data || 'AKTUAL',
    catatan: row.catatan || '',
    stokTerkiniItem: toNumOrNull(row.stok_terkini_item),
    satuanItem: row.satuan_item || row.satuan,
  }));
};

const fetchDailyFinancialSummariesInRange = async (from, to) => {
  const conditions = [];
  const values = [];
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
    values.push(from);
    conditions.push(`tanggal >= $${values.length}::date`);
  }
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
    values.push(to);
    conditions.push(`tanggal <= $${values.length}::date`);
  }
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const res = await pool.query(
    `SELECT
       id,
       TO_CHAR(tanggal, 'YYYY-MM-DD') AS tanggal,
       roti_dibawa,
       roti_terjual,
       uang_cash,
       modal_kembalian_awal,
       transfer,
       total_pengeluaran,
       total_omzet,
       estimasi_laba,
       rata_rata_per_roti,
       status_data,
       sumber_file,
       catatan,
       daily_note_id,
       created_at,
       updated_at
     FROM daily_financial_summaries
     ${whereClause}
     ORDER BY tanggal DESC`,
    values
  );

  return res.rows.map((r) => ({
    id: r.id,
    tanggal: r.tanggal,
    rotiDibawa: Number(r.roti_dibawa || 0),
    rotiTerjual: Number(r.roti_terjual || 0),
    uangCash: Number(r.uang_cash || 0),
    modalKembalianAwal: Number(r.modal_kembalian_awal || 0),
    transfer: Number(r.transfer || 0),
    totalPengeluaran: Number(r.total_pengeluaran || 0),
    totalOmzet: Number(r.total_omzet || 0),
    estimasiLaba: Number(r.estimasi_laba || 0),
    rataRataPerRoti: Number(r.rata_rata_per_roti || 0),
    statusData: r.status_data || '',
    sumberFile: r.sumber_file || '',
    catatan: r.catatan || '',
    dailyNoteId: r.daily_note_id,
  }));
};

// GET /api/v1/finance/monthly-report?month=YYYY-MM
const getMonthlyReport = async (req, res) => {
  try {
    const rawMonth = req.query.month;
    const month =
      rawMonth && /^\d{4}-\d{2}$/.test(String(rawMonth))
        ? String(rawMonth)
        : getCurrentMonthWIB();

    const { from, to, daysInMonth } = getMonthRange(month);
    const prevMonth = getPreviousMonthString(month);
    const prevRange = getMonthRange(prevMonth);

    const [
      currNotes,
      prevNotes,
      currToppingPurchases,
      prevToppingPurchases,
      topProducts,
      stockRecaps,
      dailyFinancialSummaries,
    ] = await Promise.all([
      fetchNotesInRange(from, to),
      fetchNotesInRange(prevRange.from, prevRange.to),
      fetchToppingPurchasesInRange(from, to),
      fetchToppingPurchasesInRange(prevRange.from, prevRange.to),
      aggregateTopMenus(from, to),
      fetchStockRecapsByMonth(month),
      fetchDailyFinancialSummariesInRange(from, to),
    ]);

    const summarize = (notes, toppingPurchases) => {
      const totalOmzet = notes.reduce((s, n) => s + Number(n.omzet || 0), 0);
      const totalOperasional = notes.reduce((s, n) => s + Number(n.totalPengeluaran || 0), 0);
      const totalBelanjaTopping = toppingPurchases.reduce((s, p) => s + Number(p.nominal || 0), 0);
      const totalPengeluaran = totalOperasional + totalBelanjaTopping;
      const estimasiLaba = totalOmzet - totalPengeluaran;
      const margin = totalOmzet > 0 ? (estimasiLaba / totalOmzet) * 100 : 0;
      const rotiTerjual = notes.reduce((s, n) => s + Number(n.rotiTerjual || 0), 0);
      const rataRataPerRoti = rotiTerjual > 0 ? totalOmzet / rotiTerjual : 0;
      return {
        totalOmzet,
        totalOperasional,
        totalBelanjaTopping,
        totalPengeluaran,
        estimasiLaba,
        margin,
        rotiTerjual,
        rataRataPerRoti,
        daysRecorded: notes.length,
      };
    };

    const current = summarize(currNotes, currToppingPurchases);
    const previous = summarize(prevNotes, prevToppingPurchases);

    const today = getTodayDateWIB();
    const allDates = getDateListBetween(from, to);
    const currNoteMap = new Map(currNotes.map((n) => [n.date, n]));

    const toppingByDate = new Map();
    currToppingPurchases.forEach((p) => {
      toppingByDate.set(p.date, (toppingByDate.get(p.date) || 0) + Number(p.nominal || 0));
    });

    const dailyRows = allDates
      .filter((d) => d <= today)
      .map((d) => {
        const note = currNoteMap.get(d);
        const toppingCost = toppingByDate.get(d) || 0;
        if (!note) {
          return {
            date: d,
            hasNote: false,
            rotiTerjual: null,
            omzet: null,
            pengeluaran: toppingCost > 0 ? toppingCost : null,
            belanjaTopping: toppingCost,
            estimasiLaba: null,
          };
        }
        const dayTotalExpense = Number(note.totalPengeluaran || 0) + toppingCost;
        return {
          date: d,
          hasNote: true,
          rotiTerjual: Number(note.rotiTerjual || 0),
          omzet: Number(note.omzet || 0),
          pengeluaran: dayTotalExpense,
          belanjaTopping: toppingCost,
          estimasiLaba: Number(note.omzet || 0) - dayTotalExpense,
        };
      });

    // Pengeluaran per kategori
    const allCategories = [...EXPENSE_CATEGORIES, TOPPING_EXPENSE_CATEGORY];
    const categoryMap = new Map(allCategories.map((c) => [c, 0]));
    currNotes.forEach((n) => {
      (n.pengeluaran || []).forEach((exp) => {
        const cat = EXPENSE_CATEGORIES.includes(exp.kategori) ? exp.kategori : 'Lainnya';
        categoryMap.set(cat, (categoryMap.get(cat) || 0) + (Number(exp.nominal) || 0));
      });
    });
    categoryMap.set(
      TOPPING_EXPENSE_CATEGORY,
      (categoryMap.get(TOPPING_EXPENSE_CATEGORY) || 0) + current.totalBelanjaTopping
    );

    const expensesByCategory = Array.from(categoryMap.entries())
      .map(([kategori, nominal]) => ({
        kategori,
        nominal,
        percentage:
          current.totalPengeluaran > 0
            ? Math.round((nominal / current.totalPengeluaran) * 1000) / 10
            : 0,
      }))
      .sort((a, b) => b.nominal - a.nominal);

    // Pemakaian bahan terhitung
    const ingredientUsageMap = new Map();
    currNotes.forEach((n) => {
      (n.stokBahanTerhitung || []).forEach((row) => {
        const name = String(row.nama || '').trim();
        if (!name) return;
        const used = Math.max(0, (Number(row.dari) || 0) - (Number(row.sisa) || 0));
        const existing = ingredientUsageMap.get(name) || {
          nama: name,
          totalTerpakai: 0,
          hariTercatat: 0,
        };
        existing.totalTerpakai += used;
        existing.hariTercatat += 1;
        ingredientUsageMap.set(name, existing);
      });
    });
    const countableUsage = Array.from(ingredientUsageMap.values()).sort(
      (a, b) => b.totalTerpakai - a.totalTerpakai
    );

    // Indikator roti habis
    const soldOutDays = currNotes.filter(
      (n) => Number(n.rotiMasuk || 0) > 0 && Number(n.rotiTerjual || 0) >= Number(n.rotiMasuk || 0)
    ).length;

    // Barang kosong tersering
    const emptyFreqMap = new Map();
    currNotes.forEach((n) => {
      (n.barangKosong || []).forEach((item) => {
        const label = String(item || '').trim();
        if (!label) return;
        emptyFreqMap.set(label, (emptyFreqMap.get(label) || 0) + 1);
      });
    });
    const frequentEmptyItems = Array.from(emptyFreqMap.entries())
      .map(([nama, count]) => ({ nama, count }))
      .sort((a, b) => b.count - a.count);

    return res.status(200).json({
      status: 'success',
      data: {
        month,
        previousMonth: prevMonth,
        from,
        to,
        daysInMonth,
        elapsedDaysInMonth: dailyRows.length,
        summary: {
          ...current,
          daysRecordedTotal: daysInMonth,
          changes: {
            omzet: calculatePercentChange(current.totalOmzet, previous.totalOmzet),
            pengeluaran: calculatePercentChange(current.totalPengeluaran, previous.totalPengeluaran),
            laba: calculatePercentChange(current.estimasiLaba, previous.estimasiLaba),
            margin: calculatePercentChange(current.margin, previous.margin),
            rotiTerjual: calculatePercentChange(current.rotiTerjual, previous.rotiTerjual),
            rataRataPerRoti: calculatePercentChange(current.rataRataPerRoti, previous.rataRataPerRoti),
            daysRecorded: calculatePercentChange(current.daysRecorded, previous.daysRecorded),
          },
        },
        previousSummary: previous,
        dailyRows,
        topMenus: topProducts.slice(0, 5),
        expensesByCategory,
        countableUsage,
        soldOutDays,
        frequentEmptyItems,
        stockRecaps,
        dailyFinancialSummaries,
      },
    });
  } catch (error) {
    console.error('Error getMonthlyReport:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal memuat rekap keuangan bulanan',
    });
  }
};

// GET /api/v1/finance/daily-summaries
const getDailyFinancialSummaries = async (req, res) => {
  try {
    const { from, to } = req.query;
    const data = await fetchDailyFinancialSummariesInRange(from || null, to || null);
    return res.status(200).json({
      status: 'success',
      total: data.length,
      data,
    });
  } catch (error) {
    console.error('Error getDailyFinancialSummaries:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal memuat ringkasan keuangan harian',
    });
  }
};

// GET /api/v1/finance/stock-recaps?month=YYYY-MM
const getMonthlyStockRecaps = async (req, res) => {
  try {
    const rawMonth = req.query.month;
    const month =
      rawMonth && /^\d{4}-\d{2}$/.test(String(rawMonth))
        ? String(rawMonth)
        : getCurrentMonthWIB();
    const data = await fetchStockRecapsByMonth(month);
    return res.status(200).json({
      status: 'success',
      month,
      total: data.length,
      data,
    });
  } catch (error) {
    console.error('Error getMonthlyStockRecaps:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal memuat rekap stok bulanan',
    });
  }
};

module.exports = {
  getMonthlyReport,
  getDailyFinancialSummaries,
  getMonthlyStockRecaps,
};
