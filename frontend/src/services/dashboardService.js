import { USE_MOCK, apiRequest, shouldSimulateAiFail } from './apiClient';
import { mockStore } from './mockStore';
import { getTodayDateString } from '../utils/date';

const MENU_CATEGORIES = ['Roti Manis', 'Roti Asin'];

const roundWhole = (val) => {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.round(num));
};

const isPrimaryBreadItem = (entry) => {
  const kategori = String(entry?.kategori || entry?.category || '')
    .trim()
    .toLowerCase();
  const name = String(entry?.nama_barang || entry?.rasa || entry?.name || '')
    .trim()
    .toLowerCase();
  return kategori === 'bahan_utama' || name.includes('roti hijau pandan');
};

const formatHumanAiSummary = (rawSummary) => {
  if (!rawSummary || typeof rawSummary !== 'string') return '';

  const cleaned = rawSummary
    .replace(/^Ringkasan Stok Harian\s*\([^)]*\)\s*(?:untuk\s+[^:]+)?:\s*/i, '')
    .replace(/\[NO_ACTION\]/gi, '')
    .replace(/\bModel\s*:\s*[\d.a-zA-Z_-]+/gi, '')
    .replace(/\bHorizon\s+H\+\d+\b/gi, '')
    .replace(/\s*\((?:==|<=|>=|<|>|=)\s*[^)]+\)/g, '')
    .replace(/\bEMPTY\s*\(habis\)/gi, 'habis')
    .replace(/\bLOW\s*\(menipis\)/gi, 'menipis')
    .replace(/\bSAFE\s*\(aman\)/gi, 'aman')
    .replace(/\bEMPTY\b/g, 'habis')
    .replace(/\bLOW\b/g, 'menipis')
    .replace(/\bSAFE\b/g, 'aman')
    .replace(/\b(\d+)\.0(\s+[a-zA-Z]+)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();

  const statsMatch = cleaned.match(
    /Dari total\s+\d+\s+barang yang dipantau,\s*tercatat\s+(\d+)\s+berstatus\s+habis,\s*(\d+)\s+berstatus\s+menipis,\s*dan\s+(\d+)\s+berstatus\s+aman\.?/i
  );

  if (statsMatch) {
    const emptyCount = Number(statsMatch[1]);
    const lowCount = Number(statsMatch[2]);
    const safeCount = Number(statsMatch[3]);

    const emptyListMatch = cleaned.match(/Stok habis[^:]*:\s*([^.]+)\./i);
    const lowListMatch = cleaned.match(/Stok menipis[^:]*:\s*([^.]+)\./i);

    const cleanItemNames = (rawList) =>
      rawList
        .split(',')
        .map((s) => s.replace(/\s*\(sisa[^)]*\)/gi, '').trim())
        .filter(Boolean);

    const joinIdList = (arr) => {
      if (arr.length === 0) return '';
      if (arr.length === 1) return arr[0];
      if (arr.length === 2) return `${arr[0]} dan ${arr[1]}`;
      return `${arr.slice(0, -1).join(', ')}, dan ${arr[arr.length - 1]}`;
    };

    const emptyNames = emptyListMatch ? joinIdList(cleanItemNames(emptyListMatch[1])) : '';
    const lowNames = lowListMatch ? joinIdList(cleanItemNames(lowListMatch[1])) : '';

    const parts = [];
    if (emptyCount > 0 && lowCount > 0) {
      parts.push(
        `Terdapat ${emptyCount} bahan baku yang stoknya habis${emptyNames ? ` (${emptyNames})` : ''} dan ${lowCount} bahan baku menipis${lowNames ? ` (${lowNames})` : ''} yang perlu segera diisi ulang.`
      );
    } else if (emptyCount > 0) {
      parts.push(
        `Terdapat ${emptyCount} bahan baku yang stoknya habis dan perlu segera diisi ulang${emptyNames ? `, yaitu ${emptyNames}` : ''}.`
      );
    } else if (lowCount > 0) {
      parts.push(
        `Terdapat ${lowCount} bahan baku yang stoknya menipis dan perlu segera dipantau${lowNames ? `, yaitu ${lowNames}` : ''}.`
      );
    }

    if (safeCount > 0) {
      parts.push(
        parts.length > 0
          ? `Sementara itu, ${safeCount} bahan baku lainnya masih dalam kondisi aman.`
          : `Seluruh ${safeCount} bahan baku yang dipantau saat ini berada dalam kondisi aman.`
      );
    }

    if (parts.length > 0) {
      return parts.join(' ');
    }
  }

  return cleaned;
};

export const dashboardService = {
  async getSummary() {
    if (USE_MOCK) return mockStore.getDashboardSummary();

    const [dashRes, trxRes] = await Promise.all([
      apiRequest('/dashboard/summary'),
      apiRequest('/transactions'),
    ]);

    const daftarStok = dashRes?.data?.daftar_stok || [];
    const allTrx = trxRes?.data || [];
    const today = getTodayDateString();

    const breadItem = daftarStok.find(
      (i) =>
        i.kategori === 'bahan_utama' ||
        i.nama_barang?.toLowerCase().includes('roti hijau pandan')
    );

    const todayBreadTrx = breadItem
      ? allTrx.filter(
          (t) =>
            t.item_id === breadItem.id &&
            (t.tanggal_transaksi || t.created_at || '').slice(0, 10) === today
        )
      : [];

    const masukHariIni = Number(
      todayBreadTrx
        .filter((t) => t.tipe_transaksi === 'masuk')
        .reduce((sum, t) => sum + Number(t.jumlah || 0), 0)
    );

    const keluarHariIni = Number(
      todayBreadTrx
        .filter((t) => t.tipe_transaksi === 'keluar')
        .reduce((sum, t) => sum + Number(t.jumlah || 0), 0)
    );

    const todayKeluar = allTrx.filter(
      (t) =>
        t.tipe_transaksi === 'keluar' &&
        (t.tanggal_transaksi || t.created_at || '').slice(0, 10) === today
    );

    const topSales = daftarStok
      .filter((item) => MENU_CATEGORIES.includes(item.kategori))
      .map((item) => {
        const regex = new RegExp(`${item.nama_barang}\\s+(\\d+)`, 'i');
        const sales = todayKeluar.reduce((sum, trx) => {
          const match = (trx.catatan || '').match(regex);
          return sum + (match ? Number(match[1]) : 0);
        }, 0);
        return { name: item.nama_barang, category: item.kategori, sales };
      })
      .filter((m) => m.sales > 0)
      .sort((a, b) => b.sales - a.sales)
      .slice(0, 7);

    const recentTransactions = allTrx.slice(0, 5).map((t) => {
      const iso = t.created_at ? new Date(t.created_at) : new Date();
      const yyyy = iso.getFullYear();
      const mm = String(iso.getMonth() + 1).padStart(2, '0');
      const dd = String(iso.getDate()).padStart(2, '0');
      const hh = String(iso.getHours()).padStart(2, '0');
      const min = String(iso.getMinutes()).padStart(2, '0');

      const datePart =
        t.tanggal_transaksi && /^\d{4}-\d{2}-\d{2}/.test(String(t.tanggal_transaksi))
          ? String(t.tanggal_transaksi).slice(0, 10)
          : `${yyyy}-${mm}-${dd}`;

      return {
        id: t.id,
        datetime: `${datePart} ${hh}:${min}`,
        type: t.tipe_transaksi,
        totalQty: Number(t.jumlah || 0),
        details: t.catatan || t.nama_barang || '-',
        stockAfter: Number(t.stok_sesudah ?? 0),
        recordedBy: t.dicatat_oleh || 'Pemilik ROKKUS',
      };
    });

    return {
      stock: Number(breadItem?.stok_terkini ?? 0),
      masukHariIni: Number(masukHariIni ?? 0),
      keluarHariIni: Number(keluarHariIni ?? 0),
      topSales,
      recentTransactions,
    };
  },

  async getAiSummary(shouldFail = false, forceRefresh = false) {
    if (USE_MOCK) return mockStore.getAiSummary(shouldFail);

    if (shouldFail || shouldSimulateAiFail()) {
      throw new Error('Layanan AI tidak dapat dihubungi saat ini.');
    }

    const endpoint = forceRefresh
      ? '/dashboard/ai-summary?refresh_ai=true'
      : '/dashboard/ai-summary';
    const res = await apiRequest(endpoint);
    const ai = res?.data?.ai;
    const daftarStok = Array.isArray(res?.data?.daftar_stok) ? res.data.daftar_stok : [];

    const hasAiContent = Boolean(
      ai &&
        (ai.available ||
          ai.ringkasan_harian ||
          (Array.isArray(ai.ml_predictions) && ai.ml_predictions.length > 0) ||
          (Array.isArray(ai.ml_forecasts) && ai.ml_forecasts.length > 0))
    );

    if (!hasAiContent) {
      throw new Error(ai?.message || 'Layanan AI tidak tersedia saat ini.');
    }

    const physicalStok = daftarStok.filter((item) =>
      ['bahan_utama', 'topping'].includes(String(item.kategori || '').toLowerCase())
    );
    const stockById = new Map(physicalStok.map((item) => [String(item.id), item]));
    const stockByName = new Map(
      physicalStok.map((item) => [String(item.nama_barang || '').trim().toLowerCase(), item])
    );

    const resolveMatchedItem = (entry) => {
      const matchedById =
        entry.id_barang !== undefined && entry.id_barang !== null
          ? stockById.get(String(entry.id_barang))
          : entry.item_id !== undefined && entry.item_id !== null
          ? stockById.get(String(entry.item_id))
          : null;
      const nameKey = String(entry.nama_barang || entry.rasa || '')
        .trim()
        .toLowerCase();
      return matchedById || stockByName.get(nameKey) || null;
    };

    const resolveUnit = (entry, matchedItem) => {
      return entry.unit || entry.satuan || matchedItem?.satuan || 'pcs';
    };

    const URGENCY_RANK = { habis: 0, empty: 0, menipis: 1, low: 1, aman: 2, safe: 2 };
    const getRank = (st) => {
      const k = String(st || '').trim().toLowerCase();
      return Object.prototype.hasOwnProperty.call(URGENCY_RANK, k) ? URGENCY_RANK[k] : 2;
    };

    const compareMlPriority = (a, b, statusKey) => {
      const aPrimary = isPrimaryBreadItem(a) ? 0 : 1;
      const bPrimary = isPrimaryBreadItem(b) ? 0 : 1;
      if (aPrimary !== bPrimary) return aPrimary - bPrimary;

      const rankDiff = getRank(a[statusKey]) - getRank(b[statusKey]);
      if (rankDiff !== 0) return rankDiff;

      return String(a.nama_barang || a.rasa || '').localeCompare(
        String(b.nama_barang || b.rasa || '')
      );
    };

    const normalizedPredictions = Array.isArray(ai.ml_predictions)
      ? ai.ml_predictions
          .map((pred) => {
            const matchedItem = resolveMatchedItem(pred);
            return {
              ...pred,
              kategori: matchedItem?.kategori || pred.kategori || null,
              unit: resolveUnit(pred, matchedItem),
            };
          })
          .sort((a, b) => compareMlPriority(a, b, 'status'))
      : [];

    const normalizedForecasts = Array.isArray(ai.ml_forecasts)
      ? ai.ml_forecasts
          .map((fc) => {
            const matchedItem = resolveMatchedItem(fc);
            const unit = resolveUnit(fc, matchedItem);
            return {
              ...fc,
              kategori: matchedItem?.kategori || fc.kategori || null,
              unit,
              predicted_stock: roundWhole(fc.predicted_stock),
              batas_minimum: roundWhole(fc.batas_minimum),
            };
          })
          .sort((a, b) => compareMlPriority(a, b, 'predicted_status'))
      : [];

    return {
      available: Boolean(ai.available),
      cached: Boolean(ai.cached),
      status: ai.status || 'available',
      generatedAt: ai.meta_genai?.generated_at || new Date().toISOString(),
      summary:
        formatHumanAiSummary(ai.ringkasan_harian) ||
        'Prediksi Machine Learning berhasil dimuat dari layanan AI.',
      statusCounts: ai.status_counts || null,
      recommendations: Array.isArray(ai.saran_aksi) ? ai.saran_aksi : [],
      mlPredictions: normalizedPredictions,
      mlForecasts: normalizedForecasts,
      meta: ai.meta_genai || null,
    };
  },

  async getActualStockAnalysis() {
    if (USE_MOCK) {
      return {
        status: 'success',
        summary:
          'Analisis stok bahan baku aktual UMKM ROKKUS (Desember 2026) dimuat dalam mode simulasi.',
        items: [],
        is_synthetic: false,
        source: 'mock_actual_dec2026',
        provider: 'mock',
      };
    }

    const res = await apiRequest('/dashboard/actual-analysis');
    const payload = res?.data || res;
    return {
      ...payload,
      summary: formatHumanAiSummary(payload?.summary || '') || payload?.summary || '',
    };
  },
};