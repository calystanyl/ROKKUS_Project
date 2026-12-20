const axios = require('axios');
const pool = require('../config/db');
const { buildGenAiHeaders, AI_REQUEST_TIMEOUT_MS } = require('./dashboardController');

const PHYSICAL_CATEGORIES = new Set(['bahan_utama', 'topping']);

const toFiniteNonNegative = (num) => {
  const parsed = Number(num);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
};

const round2 = (num) => Math.round(toFiniteNonNegative(num) * 100) / 100;

const fetchInventoryContextForAssistant = async () => {
  const stocksResult = await pool.query(`
    SELECT
      i.id,
      i.kode_barang,
      i.nama_barang,
      i.kategori,
      i.satuan,
      i.stok_terkini,
      i.batas_minimum,
      COALESCE(SUM(CASE WHEN t.tipe_transaksi = 'masuk' AND COALESCE(t.tanggal_transaksi, t.created_at::date) >= CURRENT_DATE THEN t.jumlah ELSE 0 END), 0) AS barang_masuk_hari_ini,
      COALESCE(SUM(CASE WHEN t.tipe_transaksi = 'keluar' AND COALESCE(t.tanggal_transaksi, t.created_at::date) >= CURRENT_DATE THEN t.jumlah ELSE 0 END), 0) AS barang_keluar_hari_ini,
      COALESCE(SUM(CASE WHEN t.tipe_transaksi = 'masuk' AND COALESCE(t.tanggal_transaksi, t.created_at::date) >= CURRENT_DATE - INTERVAL '6 days' THEN t.jumlah ELSE 0 END), 0) AS total_masuk_7h,
      COALESCE(SUM(CASE WHEN t.tipe_transaksi = 'keluar' AND COALESCE(t.tanggal_transaksi, t.created_at::date) >= CURRENT_DATE - INTERVAL '6 days' THEN t.jumlah ELSE 0 END), 0) AS total_keluar_7h
    FROM items i
    LEFT JOIN stock_transactions t ON t.item_id = i.id
    GROUP BY i.id
    ORDER BY i.id ASC
  `);

  const physicalRows = stocksResult.rows.filter((row) =>
    PHYSICAL_CATEGORIES.has(String(row.kategori || '').trim().toLowerCase())
  );

  return physicalRows.map((row) => {
    const totalMasuk7h = toFiniteNonNegative(row.total_masuk_7h);
    const totalKeluar7h = toFiniteNonNegative(row.total_keluar_7h);
    const avgKeluar7h = round2(totalKeluar7h / 7);
    const rawCat =
      row.kategori && String(row.kategori).trim() ? String(row.kategori).trim() : 'umum';
    const mappedCategory = rawCat.toLowerCase() === 'bahan_utama' ? 'roti_kukus' : rawCat;

    return {
      id: row.kode_barang || String(row.id),
      name:
        row.nama_barang && String(row.nama_barang).trim()
          ? String(row.nama_barang).trim()
          : 'Tanpa Nama',
      current_stock: toFiniteNonNegative(row.stok_terkini),
      minimum_stock: toFiniteNonNegative(row.batas_minimum),
      unit: row.satuan && String(row.satuan).trim() ? String(row.satuan).trim() : 'pcs',
      category: mappedCategory,
      total_masuk: toFiniteNonNegative(row.barang_masuk_hari_ini),
      total_keluar: toFiniteNonNegative(row.barang_keluar_hari_ini),
      avg_keluar_7h: avgKeluar7h,
      total_masuk_7h: totalMasuk7h,
      total_keluar_7h: totalKeluar7h,
    };
  });
};

const buildLocalFallbackReply = (message, inventoryItems) => {
  const emptyItems = inventoryItems.filter((i) => i.current_stock === 0);
  const lowItems = inventoryItems.filter(
    (i) => i.current_stock > 0 && i.current_stock <= i.minimum_stock
  );
  const safeItems = inventoryItems.filter((i) => i.current_stock > i.minimum_stock);

  const q = String(message || '').toLowerCase();
  const matchedSpecific = inventoryItems.filter((i) =>
    q.includes(i.name.toLowerCase())
  );

  let reply = '';
  if (matchedSpecific.length > 0) {
    const parts = matchedSpecific.map((item) => {
      const st =
        item.current_stock === 0
          ? 'habis'
          : item.current_stock <= item.minimum_stock
          ? 'menipis'
          : 'aman';
      return `${item.name} saat ini tersisa ${Number(item.current_stock)} ${item.unit} (batas minimum ${Number(item.minimum_stock)} ${item.unit}, status ${st})`;
    });
    reply = `Berdasarkan data stok terkini di gerai: ${parts.join('; ')}.`;
  } else {
    const segs = [
      `Dari ${inventoryItems.length} bahan baku fisik yang dipantau di database ROKKUS, terdapat ${emptyItems.length} item habis, ${lowItems.length} item menipis, dan ${safeItems.length} item aman.`,
    ];
    if (emptyItems.length > 0) {
      segs.push(
        `Stok habis: ${emptyItems
          .map((i) => `${i.name} (0 ${i.unit})`)
          .join(', ')}.`
      );
    }
    if (lowItems.length > 0) {
      segs.push(
        `Stok menipis: ${lowItems
          .map((i) => `${i.name} (sisa ${Number(i.current_stock)} ${i.unit})`)
          .join(', ')}.`
      );
    }
    reply = segs.join(' ');
  }

  const suggestedActions = [
    ...emptyItems.map(
      (i) => `Segera lakukan pengisian ulang untuk ${i.name} karena stok saat ini habis.`
    ),
    ...lowItems.map(
      (i) =>
        `Jadwalkan pembelian tambahan untuk ${i.name} (sisa ${Number(i.current_stock)} ${i.unit}, minimum ${Number(i.minimum_stock)} ${i.unit}).`
    ),
  ].slice(0, 5);

  return {
    status: 'success',
    data: {
      reply,
      context_items: [],
      suggested_actions: suggestedActions,
      status_counts: {
        empty: emptyItems.length,
        low: lowItems.length,
        safe: safeItems.length,
        total_items: inventoryItems.length,
      },
      meta: {
        provider: 'deterministic_fallback',
        tokens_estimated: 0,
        processed_at: new Date().toISOString(),
        context_items_count: inventoryItems.length,
        fallback_applied: true,
        guardrail_status: 'passed',
        data_source: 'request_inventory_data',
      },
    },
  };
};

// POST /api/v1/assistant/chat -> Proxy JWT ke GenAI POST /api/v1/assistant/chat
const chatWithInventoryAssistant = async (req, res) => {
  const { message, category_filter, status_filter, session_id, store_name } = req.body;

  try {
    const inventoryItems = await fetchInventoryContextForAssistant();
    const genAiApiUrl = (process.env.GENAI_API_URL || '').trim().replace(/\/+$/, '');

    const payload = {
      message,
      store_name: store_name || 'UMKM ROKKUS Mardani Raya',
      inventory_items: inventoryItems,
    };
    if (category_filter) payload.category_filter = category_filter;
    if (status_filter) payload.status_filter = status_filter;
    if (session_id) payload.session_id = session_id;

    if (genAiApiUrl) {
      try {
        const genRes = await axios.post(
          `${genAiApiUrl}/api/v1/assistant/chat`,
          payload,
          { headers: buildGenAiHeaders(), timeout: AI_REQUEST_TIMEOUT_MS || 35000 }
        );
        return res.status(200).json(genRes.data);
      } catch (genErr) {
        if (genErr?.response?.status === 422) {
          return res.status(422).json({
            status: 'fail',
            message:
              genErr.response.data?.detail || 'Pertanyaan atau filter stok tidak valid.',
          });
        }
        console.warn(
          '[AssistantChat] Layanan GenAI tidak dapat diakses, menggunakan fallback PostgreSQL:',
          genErr?.response?.data || genErr?.message
        );
      }
    }

    return res.status(200).json(buildLocalFallbackReply(message, inventoryItems));
  } catch (error) {
    console.error('Error chatWithInventoryAssistant:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal memproses percakapan dengan asisten inventaris',
    });
  }
};

module.exports = { chatWithInventoryAssistant };
