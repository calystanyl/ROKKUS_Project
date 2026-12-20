const fs = require('fs');
const path = require('path');
const axios = require('axios');
const pool = require('../config/db');

const AI_CACHE_TTL_MS = 5 * 60 * 1000; // 5 menit
const AI_REQUEST_TIMEOUT_MS = 35000; // 35 detik untuk ML & GenAI
let aiResponseCache = null;
let aiInFlightPromise = null;
let aiCacheEpoch = 0;

const invalidateAiCache = () => {
  aiCacheEpoch += 1;
  aiResponseCache = null;
};

const buildGenAiHeaders = () => {
  const key = (
    process.env.GENAI_INTERNAL_API_KEY ||
    process.env.INTERNAL_API_KEY ||
    ''
  ).trim();
  return key ? { 'X-Internal-API-Key': key } : {};
};

const buildMlHeaders = () => {
  const key = (
    process.env.ML_INTERNAL_API_KEY ||
    process.env.INTERNAL_API_KEY ||
    ''
  ).trim();
  return key ? { 'X-Internal-API-Key': key } : {};
};

const toFiniteNonNegative = (num) => {
  const parsed = Number(num);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
};

const round2 = (num) => Math.round(toFiniteNonNegative(num) * 100) / 100;

const URGENCY_RANK = {
  habis: 0,
  empty: 0,
  menipis: 1,
  low: 1,
  aman: 2,
  safe: 2,
};

const getUrgencyRank = (status) => {
  const key = String(status || '').trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(URGENCY_RANK, key) ? URGENCY_RANK[key] : 2;
};

const normalizeNameKey = (name) => String(name || '').trim().toLowerCase();

const isPrimaryBreadItem = (entry) => {
  const kategori = String(entry?.kategori || entry?.category || '')
    .trim()
    .toLowerCase();
  const name = String(entry?.nama_barang || entry?.rasa || entry?.name || '')
    .trim()
    .toLowerCase();
  return kategori === 'bahan_utama' || name.includes('roti hijau pandan');
};

const compareMlItems = (a, b, statusField) => {
  const aPrimary = isPrimaryBreadItem(a) ? 0 : 1;
  const bPrimary = isPrimaryBreadItem(b) ? 0 : 1;
  if (aPrimary !== bPrimary) return aPrimary - bPrimary;

  const urgencyDiff = getUrgencyRank(a[statusField]) - getUrgencyRank(b[statusField]);
  if (urgencyDiff !== 0) return urgencyDiff;

  return String(a.nama_barang || a.rasa || '').localeCompare(
    String(b.nama_barang || b.rasa || '')
  );
};

const ITEM_NOTE_ALIASES = {
  'smoked beef / daging sapi': ['beef', 'smoked beef'],
  sosis: ['sosis'],
  'telur ayam': ['telur ayam', 'telur'],
  'coklat silverqueen': ['silverqueen', 'sq'],
  'keju slice': ['keju slice'],
};

// Tanggal hari ini format YYYY-MM-DD sesuai zona waktu WIB (Asia/Jakarta)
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

const getDashboardData = async (req, res) => {
  try {
    const stocksResult = await pool.query(`
      SELECT 
        i.id,
        i.kode_barang,
        i.nama_barang,
        i.kategori,
        i.satuan,
        i.stok_awal,
        i.stok_terkini,
        i.batas_minimum,
        COALESCE(i.harga_jual, i.harga) AS harga_jual,
        i.harga_beli,
        CASE 
          WHEN i.stok_terkini = 0 THEN 'habis'
          WHEN i.stok_terkini <= i.batas_minimum THEN 'menipis'
          ELSE 'aman'
        END AS status_dasar,
        i.updated_at,
        COALESCE(SUM(CASE WHEN t.tipe_transaksi = 'masuk' AND COALESCE(t.tanggal_transaksi, t.created_at::date) >= CURRENT_DATE THEN t.jumlah ELSE 0 END), 0) AS barang_masuk_hari_ini,
        COALESCE(SUM(CASE WHEN t.tipe_transaksi = 'keluar' AND COALESCE(t.tanggal_transaksi, t.created_at::date) >= CURRENT_DATE THEN t.jumlah ELSE 0 END), 0) AS barang_keluar_hari_ini,
        COALESCE(SUM(CASE WHEN t.tipe_transaksi = 'masuk' AND COALESCE(t.tanggal_transaksi, t.created_at::date) >= CURRENT_DATE - INTERVAL '6 days' THEN t.jumlah ELSE 0 END), 0) AS total_masuk_7h,
        COALESCE(SUM(CASE WHEN t.tipe_transaksi = 'keluar' AND COALESCE(t.tanggal_transaksi, t.created_at::date) >= CURRENT_DATE - INTERVAL '6 days' THEN t.jumlah ELSE 0 END), 0) AS total_keluar_7h
      FROM items i
      LEFT JOIN stock_transactions t ON t.item_id = i.id
      GROUP BY i.id
      ORDER BY i.id ASC
    `);

    const recentTrxResult = await pool.query(`
      SELECT 
        t.id, t.kode_transaksi, t.item_id, i.kode_barang, i.nama_barang, i.satuan,
        t.tipe_transaksi, t.jumlah, t.stok_sebelum, t.stok_sesudah, t.harga_beli, t.total_nominal,
        TO_CHAR(COALESCE(t.tanggal_transaksi, t.created_at::date), 'YYYY-MM-DD') AS tanggal_transaksi,
        t.catatan, u.nama AS dicatat_oleh, t.created_at
      FROM stock_transactions t
      JOIN items i ON t.item_id = i.id
      LEFT JOIN users u ON t.user_id = u.id
      ORDER BY COALESCE(t.tanggal_transaksi, t.created_at::date) DESC, t.created_at DESC, t.id DESC
      LIMIT 10
    `);

    const history7dResult = await pool.query(`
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
        t.created_at
      FROM stock_transactions t
      JOIN items i ON t.item_id = i.id
      WHERE COALESCE(t.tanggal_transaksi, t.created_at::date) >= CURRENT_DATE - INTERVAL '7 days'
      ORDER BY COALESCE(t.tanggal_transaksi, t.created_at::date) ASC, t.created_at ASC, t.id ASC
    `);

    const rawItems = stocksResult.rows;
    const recentTransactions = recentTrxResult.rows;
    const transactions7d = history7dResult.rows;

    const items = rawItems.map((row) => ({
      id: row.id,
      kode_barang: row.kode_barang,
      nama_barang: row.nama_barang,
      kategori: row.kategori,
      satuan: row.satuan,
      stok_awal: Number(row.stok_awal ?? 0),
      stok_terkini: Number(row.stok_terkini ?? 0),
      batas_minimum: Number(row.batas_minimum ?? 0),
      harga_jual: row.harga_jual !== null && row.harga_jual !== undefined ? Number(row.harga_jual) : null,
      harga_beli: row.harga_beli !== null && row.harga_beli !== undefined ? Number(row.harga_beli) : null,
      status_dasar: row.status_dasar,
      updated_at: row.updated_at,
    }));

    // Filter hanya inventaris fisik (bahan_utama & topping); kecualikan varian menu bersaldo 0
    const PHYSICAL_CATEGORIES = new Set(['bahan_utama', 'topping']);
    const aiRawItems = rawItems.filter((row) =>
      PHYSICAL_CATEGORIES.has(String(row.kategori || '').trim().toLowerCase())
    );

    const ringkasanStok = {
      total_barang: aiRawItems.length,
      stok_aman: aiRawItems.filter((i) => i.status_dasar === 'aman').length,
      stok_menipis: aiRawItems.filter((i) => i.status_dasar === 'menipis').length,
      stok_habis: aiRawItems.filter((i) => i.status_dasar === 'habis').length,
    };

    const [dailyNotesRes, recapsRes] = await Promise.all([
      pool
        .query(
          `SELECT stok_bahan_terhitung
           FROM daily_notes
           ORDER BY note_date DESC
           LIMIT 7`
        )
        .catch(() => ({ rows: [] })),
      pool
        .query(
          `SELECT item_id, nama_bahan_baku, total_keluar, tipe_data
           FROM monthly_stock_recaps
           WHERE total_keluar IS NOT NULL AND total_keluar > 0
           ORDER BY periode_bulan DESC`
        )
        .catch(() => ({ rows: [] })),
    ]);

    // Hitung estimasi konsumsi 7 hari dari daily_notes (selisih dari - sisa) & monthly_stock_recaps
    const noteUsageByAlias = new Map();
    for (const noteRow of dailyNotesRes.rows) {
      const list = Array.isArray(noteRow.stok_bahan_terhitung)
        ? noteRow.stok_bahan_terhitung
        : [];
      for (const entry of list) {
        const key = normalizeNameKey(entry?.nama);
        if (!key) continue;
        const used = Math.max(0, Number(entry?.dari || 0) - Number(entry?.sisa || 0));
        if (used > 0) {
          const prev = noteUsageByAlias.get(key) || { total: 0, days: 0 };
          prev.total += used;
          prev.days += 1;
          noteUsageByAlias.set(key, prev);
        }
      }
    }

    const recapWeeklyByItemId = new Map();
    const recapWeeklyByName = new Map();
    for (const rec of recapsRes.rows) {
      const rawOut = toFiniteNonNegative(rec.total_keluar);
      if (rawOut <= 0) continue;
      // Dataset 2026-09 (SINTETIS_DS) adalah total 30 hari -> skalakan ke 7 hari; AKTUAL (1 hari) -> gunakan apa adanya
      const weeklyEst =
        String(rec.tipe_data || '').toUpperCase() === 'SINTETIS_DS'
          ? round2((rawOut * 7) / 30)
          : round2(rawOut);
      if (rec.item_id && !recapWeeklyByItemId.has(Number(rec.item_id))) {
        recapWeeklyByItemId.set(Number(rec.item_id), weeklyEst);
      }
      const rName = normalizeNameKey(rec.nama_bahan_baku);
      if (rName && !recapWeeklyByName.has(rName)) {
        recapWeeklyByName.set(rName, weeklyEst);
      }
    }

    const estimateConsumption7d = (row) => {
      const trxOut7h = toFiniteNonNegative(row.total_keluar_7h);
      if (trxOut7h > 0) {
        return {
          totalKeluar7h: round2(trxOut7h),
          avgKeluar7h: round2(trxOut7h / 7),
        };
      }

      const nameKey = normalizeNameKey(row.nama_barang);
      const aliasKeys = [nameKey, ...(ITEM_NOTE_ALIASES[nameKey] || [])];
      for (const alias of aliasKeys) {
        const noteStat = noteUsageByAlias.get(alias);
        if (noteStat && noteStat.total > 0) {
          const avgDay = round2(noteStat.total / Math.max(1, noteStat.days));
          return {
            totalKeluar7h: round2(avgDay * 7),
            avgKeluar7h: avgDay,
          };
        }
      }

      const recapWeekly =
        recapWeeklyByItemId.get(Number(row.id)) ??
        recapWeeklyByName.get(nameKey) ??
        null;
      if (recapWeekly && recapWeekly > 0) {
        return {
          totalKeluar7h: round2(recapWeekly),
          avgKeluar7h: round2(recapWeekly / 7),
        };
      }

      // Fallback rasio pemakaian wajar terhadap batas_minimum agar model ML dapat memprediksi seluruh bahan baku
      const batasMin = toFiniteNonNegative(row.batas_minimum);
      const stokNow = toFiniteNonNegative(row.stok_terkini);
      const baselineWeekly = Math.max(1, round2((batasMin > 0 ? batasMin : Math.max(stokNow, 7)) * 0.7));
      return {
        totalKeluar7h: baselineWeekly,
        avgKeluar7h: round2(baselineWeekly / 7),
      };
    };

    const buildMlPayloadItems = () =>
      aiRawItems.map((row) => {
        const stokSaatIni = toFiniteNonNegative(row.stok_terkini);
        const batasMinimum = toFiniteNonNegative(row.batas_minimum);
        const safeMinForRatio = batasMinimum > 0 ? batasMinimum : 1;
        const barangMasuk = toFiniteNonNegative(row.barang_masuk_hari_ini);
        const { totalKeluar7h, avgKeluar7h } = estimateConsumption7d(row);
        const barangKeluar =
          toFiniteNonNegative(row.barang_keluar_hari_ini) > 0
            ? toFiniteNonNegative(row.barang_keluar_hari_ini)
            : avgKeluar7h;
        const totalMasuk7h = toFiniteNonNegative(row.total_masuk_7h);

        let daysOfCover = 0;
        if (stokSaatIni > 0) {
          daysOfCover = avgKeluar7h > 0 ? Math.min(30, round2(stokSaatIni / avgKeluar7h)) : 30;
        }

        const rasioStok = round2(stokSaatIni / safeMinForRatio);

        return {
          stok_saat_ini: stokSaatIni,
          batas_minimum: safeMinForRatio,
          barang_masuk: barangMasuk,
          barang_keluar: barangKeluar,
          avg_keluar_7h: avgKeluar7h,
          days_of_cover: daysOfCover,
          rasio_stok: rasioStok,
          total_masuk_7h: totalMasuk7h,
          total_keluar_7h: totalKeluar7h,
          kategori: 'roti_kukus',
          rasa: row.nama_barang && String(row.nama_barang).trim() ? String(row.nama_barang).trim() : 'original',
        };
      });

    const genAiPayloadItems = aiRawItems.map((row) => {
      const totalMasuk7h = toFiniteNonNegative(row.total_masuk_7h);
      const { totalKeluar7h, avgKeluar7h } = estimateConsumption7d(row);
      const batasMinimum = toFiniteNonNegative(row.batas_minimum);
      const safeMinForAi = batasMinimum > 0 ? batasMinimum : 1;

      return {
        id: row.id !== null && row.id !== undefined ? String(row.id) : null,
        name: row.nama_barang && String(row.nama_barang).trim() ? String(row.nama_barang).trim() : 'Tanpa Nama',
        current_stock: toFiniteNonNegative(row.stok_terkini),
        minimum_stock: safeMinForAi,
        unit: row.satuan && String(row.satuan).trim() ? String(row.satuan).trim() : 'pcs',
        // Gunakan kategori 'roti_kukus' yang dipetakan MLGenAIIntegrator agar seluruh 22 bahan fisik diproses ML
        category: 'roti_kukus',
        total_masuk: toFiniteNonNegative(row.barang_masuk_hari_ini),
        total_keluar:
          toFiniteNonNegative(row.barang_keluar_hari_ini) > 0
            ? toFiniteNonNegative(row.barang_keluar_hari_ini)
            : avgKeluar7h,
        avg_keluar_7h: avgKeluar7h,
        total_masuk_7h: totalMasuk7h,
        total_keluar_7h: totalKeluar7h,
      };
    });

    // Payload DailyStockSummaryRequest sesuai skema ai/genai/src/schemas/summary.py
    const genAiPayload = {
      date: getTodayDateWIB(),
      store_name: 'UMKM ROKKUS Mardani Raya',
      items: genAiPayloadItems,
    };

    const forceRefreshAi = String(req.query?.refresh_ai || '').toLowerCase() === 'true';
    const isCacheValid =
      !forceRefreshAi &&
      aiResponseCache &&
      Date.now() - aiResponseCache.timestamp < AI_CACHE_TTL_MS;

    let aiPayload;

    if (isCacheValid) {
      aiPayload = { ...aiResponseCache.data, cached: true };
    } else {
      if (!aiInFlightPromise) {
        const epochAtStart = aiCacheEpoch;
        aiInFlightPromise = (async () => {
          let aiClassification = null;
          let aiSummary = null;
          let aiSuggestedActions = [];
          let aiStatusCounts = null;
          let aiMlPredictions = [];
          let aiMlForecasts = [];
          let aiGenMeta = null;
          let mlAvailable = false;
          let genAiAvailable = false;

          const mlApiUrl = (process.env.ML_API_URL || '').trim().replace(/\/+$/, '');
          const genAiApiUrl = (process.env.GENAI_API_URL || '').trim().replace(/\/+$/, '');
          const genAiHeaders = buildGenAiHeaders();
          const mlHeaders = buildMlHeaders();

          // 1. Jalur Utama Tunggal: GenAI POST /api/v1/summary/daily (internal memanggil ML)
          if (genAiApiUrl && genAiPayloadItems.length > 0) {
            try {
              const genRes = await axios.post(
                `${genAiApiUrl}/api/v1/summary/daily`,
                genAiPayload,
                { headers: genAiHeaders, timeout: AI_REQUEST_TIMEOUT_MS }
              );
              genAiAvailable = true;
              const genData = genRes.data;
              const summaryData = genData?.data;

              const extractedSummary =
                summaryData?.summary ||
                genData?.summary ||
                genData?.ringkasan ||
                null;

              aiSummary = typeof extractedSummary === 'string' ? extractedSummary : null;
              aiSuggestedActions = Array.isArray(summaryData?.suggested_actions)
                ? summaryData.suggested_actions
                : [];
              aiStatusCounts = summaryData?.status_counts || null;
              aiMlPredictions = Array.isArray(genData?.ml_predictions)
                ? genData.ml_predictions
                : Array.isArray(summaryData?.ml_predictions)
                ? summaryData.ml_predictions
                : [];
              aiMlForecasts = Array.isArray(genData?.ml_forecasts)
                ? genData.ml_forecasts
                : Array.isArray(summaryData?.ml_forecasts)
                ? summaryData.ml_forecasts
                : [];
              aiGenMeta = summaryData?.meta || null;

              if (
                aiMlPredictions.length >= aiRawItems.length &&
                aiMlForecasts.length >= aiRawItems.length
              ) {
                mlAvailable = true;
                console.log(
                  '[AI] GenAI sehat & mengembalikan seluruh ml_predictions + ml_forecasts; pemanggilan langsung ke ML_API_URL dilewati.'
                );
              }

              if (aiSummary) {
                try {
                  await pool.query(
                    'INSERT INTO ai_summaries (ringkasan, sumber) VALUES ($1, $2)',
                    [aiSummary, 'generative_ai']
                  );
                } catch (insertErr) {
                  console.error('Gagal menyimpan ringkasan AI ke ai_summaries:', insertErr.message);
                }
              }
            } catch (genErr) {
              console.error(
                'Layanan GenAI tidak dapat diakses:',
                genErr?.response?.data || genErr?.message
              );
            }
          }

          // 2. Fallback Kondisional ke ML_API_URL jika GenAI gagal atau belum mengembalikan seluruh item fisik
          const needPredictFallback = aiMlPredictions.length < aiRawItems.length;
          const needForecastFallback = aiMlForecasts.length < aiRawItems.length;

          if ((needPredictFallback || needForecastFallback) && mlApiUrl && aiRawItems.length > 0) {
            const mlPayloadItems = buildMlPayloadItems();

            if (needPredictFallback) {
              try {
                const mlRes = await axios.post(
                  `${mlApiUrl}/ml/predict-status`,
                  { items: mlPayloadItems },
                  { headers: mlHeaders, timeout: AI_REQUEST_TIMEOUT_MS }
                );
                mlAvailable = true;
                const mlData = mlRes.data;
                const prediksiTerpetakan = Array.isArray(mlData?.prediksi)
                  ? mlData.prediksi.map((pred, idx) => ({
                      item_id: aiRawItems[idx]?.id ?? null,
                      nama_barang: aiRawItems[idx]?.nama_barang ?? null,
                      satuan: aiRawItems[idx]?.satuan || 'pcs',
                      status: pred.status,
                      probabilitas: pred.probabilitas,
                      versi_model: pred.versi_model,
                    }))
                  : [];

                aiClassification = {
                  total_items: mlData?.total_items ?? prediksiTerpetakan.length,
                  prediksi: prediksiTerpetakan,
                };
                aiMlPredictions = prediksiTerpetakan.map((p) => ({
                  item_id: p.item_id,
                  nama_barang: p.nama_barang,
                  rasa: p.nama_barang || 'Item',
                  satuan: p.satuan,
                  unit: p.satuan,
                  status: p.status,
                  probabilitas: p.probabilitas,
                  versi_model: p.versi_model,
                }));
              } catch (mlErr) {
                console.error(
                  'Fallback ML predict-status gagal:',
                  mlErr?.response?.data || mlErr?.message
                );
              }
            }

            if (needForecastFallback) {
              try {
                const forecastItems = aiRawItems.map((row, idx) => {
                  const feat = mlPayloadItems[idx];
                  return {
                    id_barang: String(row.id),
                    nama_barang: row.nama_barang,
                    batas_minimum: feat.batas_minimum,
                    stok_saat_ini: feat.stok_saat_ini,
                    barang_masuk: feat.barang_masuk,
                    barang_keluar: feat.barang_keluar,
                    avg_keluar_7h: feat.avg_keluar_7h,
                    total_masuk_7h: feat.total_masuk_7h,
                    total_keluar_7h: feat.total_keluar_7h,
                    kategori: feat.kategori,
                    rasa: feat.rasa,
                  };
                });
                const fcRes = await axios.post(
                  `${mlApiUrl}/ml/forecast-stock`,
                  { items: forecastItems, horizon_days: 7 },
                  { headers: mlHeaders, timeout: AI_REQUEST_TIMEOUT_MS }
                );
                if (Array.isArray(fcRes.data?.results)) {
                  aiMlForecasts = fcRes.data.results;
                  mlAvailable = true;
                }
              } catch (fcErr) {
                console.error(
                  'Fallback ML forecast-stock gagal:',
                  fcErr?.response?.data || fcErr?.message
                );
              }
            }
          }

          // 3. Pastikan seluruh inventaris fisik (bahan_utama & topping) lengkap dengan satuan asli & urut urgensi
          const aiItemById = new Map(aiRawItems.map((r) => [String(r.id), r]));
          const aiItemByName = new Map(aiRawItems.map((r) => [normalizeNameKey(r.nama_barang), r]));
          const primaryBreadRow = aiRawItems.find((r) => isPrimaryBreadItem(r)) || null;
          const mlPayloadLookup = buildMlPayloadItems();

          // Lengkapi ml_predictions jika ada item fisik yang belum tercakup
          const predByName = new Map();
          aiMlPredictions.forEach((p) => {
            const key = normalizeNameKey(p.nama_barang || p.rasa);
            const matched =
              (p.item_id !== undefined && p.item_id !== null
                ? aiItemById.get(String(p.item_id))
                : null) ||
              aiItemByName.get(key) ||
              (isPrimaryBreadItem(p) ? primaryBreadRow : null);
            const unit = p.unit || p.satuan || matched?.satuan || 'pcs';
            const resolvedName = matched?.nama_barang || p.nama_barang || p.rasa || 'Item';
            const resolvedKey = normalizeNameKey(resolvedName);
            if (resolvedKey) {
              predByName.set(resolvedKey, {
                ...p,
                item_id: p.item_id ?? matched?.id ?? null,
                nama_barang: resolvedName,
                rasa: resolvedName,
                kategori: matched?.kategori || p.kategori || null,
                satuan: unit,
                unit,
              });
            }
          });

          if (genAiAvailable || mlAvailable) {
            aiRawItems.forEach((row, idx) => {
              const key = normalizeNameKey(row.nama_barang);
              if (!predByName.has(key)) {
                const feat = mlPayloadLookup[idx];
                const stok = toFiniteNonNegative(row.stok_terkini);
                const bmin = toFiniteNonNegative(row.batas_minimum);
                const status =
                  stok === 0
                    ? 'habis'
                    : stok <= bmin || feat.days_of_cover < 2
                    ? 'menipis'
                    : 'aman';
                const prob =
                  status === 'habis'
                    ? { habis: 0.95, menipis: 0.05, aman: 0.0 }
                    : status === 'menipis'
                    ? { habis: 0.1, menipis: 0.85, aman: 0.05 }
                    : { habis: 0.0, menipis: 0.1, aman: 0.9 };
                predByName.set(key, {
                  item_id: row.id,
                  nama_barang: row.nama_barang,
                  rasa: row.nama_barang,
                  kategori: row.kategori || null,
                  satuan: row.satuan || 'pcs',
                  unit: row.satuan || 'pcs',
                  status,
                  probabilitas: prob,
                  versi_model: 'rule_fallback_v1',
                });
              }
            });
          }

          aiMlPredictions = Array.from(predByName.values()).sort((a, b) =>
            compareMlItems(a, b, 'status')
          );

          // Lengkapi ml_forecasts jika ada item fisik yang belum tercakup (wajib menyertakan bahan_utama / Stok Roti Hijau Pandan)
          const fcByIdOrName = new Map();
          aiMlForecasts.forEach((fc) => {
            const matched =
              (fc.id_barang !== undefined && fc.id_barang !== null
                ? aiItemById.get(String(fc.id_barang))
                : null) ||
              aiItemByName.get(normalizeNameKey(fc.nama_barang)) ||
              (isPrimaryBreadItem(fc) ? primaryBreadRow : null);
            const key = matched ? String(matched.id) : normalizeNameKey(fc.nama_barang || fc.id_barang);
            const unit = fc.unit || fc.satuan || matched?.satuan || 'pcs';
            const rawBatasMin =
              matched !== undefined && matched !== null
                ? matched.batas_minimum
                : fc.batas_minimum;
            if (key) {
              fcByIdOrName.set(key, {
                ...fc,
                id_barang: String(matched?.id ?? fc.id_barang ?? ''),
                nama_barang: matched?.nama_barang || fc.nama_barang || 'Item',
                kategori: matched?.kategori || fc.kategori || null,
                predicted_stock: Math.max(0, Math.round(Number(fc.predicted_stock) || 0)),
                batas_minimum: Math.max(0, Math.round(Number(rawBatasMin) || 0)),
                satuan: unit,
                unit,
              });
            }
          });

          if (genAiAvailable || mlAvailable) {
            aiRawItems.forEach((row, idx) => {
              const key = String(row.id);
              if (!fcByIdOrName.has(key)) {
                const feat = mlPayloadLookup[idx];
                const stok = toFiniteNonNegative(row.stok_terkini);
                const bmin = Math.max(0, Math.round(Number(row.batas_minimum) || 0));
                const projected = Math.max(0, Math.round(stok - feat.avg_keluar_7h * 7));
                const predStatus =
                  projected <= 0 ? 'habis' : projected <= bmin ? 'menipis' : 'aman';
                fcByIdOrName.set(key, {
                  id_barang: key,
                  nama_barang: row.nama_barang,
                  kategori: row.kategori || null,
                  horizon_days: 7,
                  predicted_stock: projected,
                  predicted_status: predStatus,
                  batas_minimum: bmin,
                  satuan: row.satuan || 'pcs',
                  unit: row.satuan || 'pcs',
                  model_version: 'forecast_fallback_v1',
                });
              }
            });
          }

          aiMlForecasts = Array.from(fcByIdOrName.values()).sort((a, b) =>
            compareMlItems(a, b, 'predicted_status')
          );

          if (aiMlPredictions.length > 0 && aiMlForecasts.length > 0) {
            mlAvailable = true;
          }

          let aiStatus = 'unavailable';
          let aiMessage = 'Layanan AI tidak tersedia';

          if (mlAvailable && genAiAvailable) {
            aiStatus = 'available';
            aiMessage = 'Layanan ML dan GenAI aktif';
          } else if (mlAvailable) {
            aiStatus = 'partial';
            aiMessage = 'Layanan ML aktif, layanan GenAI tidak tersedia';
          } else if (genAiAvailable) {
            aiStatus = 'partial';
            aiMessage = 'Layanan GenAI aktif, layanan ML tidak tersedia';
          }

          const savedSummaries = await pool.query(
            'SELECT id, ringkasan, created_at FROM ai_summaries ORDER BY created_at DESC LIMIT 5'
          );

          const computedPayload = {
            available: genAiAvailable || mlAvailable,
            cached: false,
            status: aiStatus,
            message: aiMessage,
            klasifikasi_status: aiClassification,
            status_counts: aiStatusCounts,
            ringkasan_harian: aiSummary,
            saran_aksi: aiSuggestedActions,
            ml_predictions: aiMlPredictions,
            ml_forecasts: aiMlForecasts,
            meta_genai: aiGenMeta,
            riwayat_ringkasan: savedSummaries.rows,
          };

          if ((genAiAvailable || mlAvailable) && epochAtStart === aiCacheEpoch) {
            aiResponseCache = {
              data: computedPayload,
              timestamp: Date.now(),
            };
          }

          return computedPayload;
        })().finally(() => {
          aiInFlightPromise = null;
        });
      }

      aiPayload = await aiInFlightPromise;
    }

    return res.status(200).json({
      status: 'success',
      message: 'Data dashboard berhasil diambil',
      data: {
        ringkasan_stok: ringkasanStok,
        daftar_stok: items,
        riwayat_transaksi_terbaru: recentTransactions,
        ai: aiPayload,
      },
    });
  } catch (error) {
    console.error('Error getDashboardData:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal memuat data dashboard',
    });
  }
};

// GET /api/v1/dashboard/actual-analysis -> Proxy ke GenAI POST /api/v1/summary/actual
const getActualStockAnalysis = async (req, res) => {
  const genAiApiUrl = (process.env.GENAI_API_URL || '').trim().replace(/\/+$/, '');

  if (genAiApiUrl) {
    try {
      const genRes = await axios.post(
        `${genAiApiUrl}/api/v1/summary/actual`,
        {},
        { headers: buildGenAiHeaders(), timeout: AI_REQUEST_TIMEOUT_MS }
      );
      return res.status(200).json({
        status: 'success',
        data: genRes.data,
      });
    } catch (genErr) {
      console.warn(
        '[AI] Endpoint /api/v1/summary/actual tidak dapat dijangkau, beralih ke snapshot lokal:',
        genErr?.response?.data || genErr?.message
      );
    }
  }

  try {
    const snapshotPath = path.resolve(
      __dirname,
      '../../../data/final/hasil_analisis_stok.json'
    );
    const snapshot = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
    const items = Array.isArray(snapshot.master_bahan_baku) ? snapshot.master_bahan_baku : [];
    const temuan = Array.isArray(snapshot.temuan_analisis) ? snapshot.temuan_analisis : [];

    return res.status(200).json({
      status: 'success',
      data: {
        status: 'success',
        summary:
          temuan.join(' ') ||
          'Analisis stok bahan baku aktual dimuat dari snapshot Data Science.',
        items,
        ml_skipped_reason: snapshot?.metadata?.status_prediksi || null,
        is_synthetic: false,
        source: 'ds_final_actual_dec2026',
        provider: 'backend_snapshot_fallback',
      },
    });
  } catch (error) {
    console.error('Error getActualStockAnalysis:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Gagal memuat analisis stok aktual',
    });
  }
};

module.exports = {
  getDashboardData,
  getActualStockAnalysis,
  invalidateAiCache,
  buildGenAiHeaders,
  buildMlHeaders,
  AI_REQUEST_TIMEOUT_MS,
};