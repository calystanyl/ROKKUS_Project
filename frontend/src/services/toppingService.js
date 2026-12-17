import { USE_MOCK, apiRequest } from './apiClient';
import { mockStore } from './mockStore';
import { getTodayDateString } from '../utils/date';
import { TOPPING_UNITS } from '../config/constants';

const WEIGHT_UNITS = ['gram', 'kg'];
const PACKAGE_UNITS = ['pack', 'toples'];

const normalizeUnit = (unit) => {
  const u = String(unit || '').trim().toLowerCase();
  if (u === 'g' || u === 'gr' || u === 'gram') return 'gram';
  if (u === 'kg' || u === 'kilogram') return 'kg';
  return u;
};

export const isWeightUnit = (unit) => WEIGHT_UNITS.includes(normalizeUnit(unit));
export const isPackageUnit = (unit) => PACKAGE_UNITS.includes(normalizeUnit(unit));

export const isCompatibleToppingUnit = (purchaseUnit, baseUnit) => {
  const from = normalizeUnit(purchaseUnit);
  const to = normalizeUnit(baseUnit);
  if (!from || !to) return true;
  if (from === to) return true;
  return WEIGHT_UNITS.includes(from) && WEIGHT_UNITS.includes(to);
};

export const getCompatibleUnits = () => [...TOPPING_UNITS];

export const convertUnit = (qty, fromUnit, toUnit) => {
  const num = Number(qty);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error('Jumlah pembelian harus lebih dari 0');
  }

  const from = normalizeUnit(fromUnit);
  const to = normalizeUnit(toUnit);

  if (!from || !to || from === to) {
    return Math.round(num * 10000) / 10000;
  }

  if (from === 'gram' && to === 'kg') {
    return Math.round((num / 1000) * 10000) / 10000;
  }

  if (from === 'kg' && to === 'gram') {
    return Math.round(num * 1000 * 100) / 100;
  }

  const packageLabel = PACKAGE_UNITS.includes(from) ? from : to;
  throw new Error(
    `Item ini dicatat per kemasan (${packageLabel}) sehingga tidak dapat dikonversi otomatis ke kg/gram maupun antar-kemasan. Gunakan satuan '${toUnit}' untuk mencatat pembelian item ini.`
  );
};

const parsePurchaseNote = (catatan, fallbackQty, fallbackUnit) => {
  const match = String(catatan || '').match(
    /Pembelian topping\s+([\d.]+)\s+([a-zA-Z]+)/i
  );
  if (match) {
    return {
      qty: Number(match[1]),
      unit: match[2],
    };
  }
  return {
    qty: Number(fallbackQty ?? 0),
    unit: fallbackUnit,
  };
};

const extractDateFromRecord = (trx) => {
  if (trx.tanggal_transaksi && /^\d{4}-\d{2}-\d{2}/.test(String(trx.tanggal_transaksi))) {
    return String(trx.tanggal_transaksi).slice(0, 10);
  }
  const noteDateMatch = String(trx.catatan || '').match(/\((\d{4}-\d{2}-\d{2})\)/);
  if (noteDateMatch) {
    return noteDateMatch[1];
  }
  return (trx.created_at || '').slice(0, 10);
};

export const toppingService = {
  async getToppings() {
    if (USE_MOCK) return mockStore.getToppings();

    const [stocksRes, trxRes] = await Promise.all([
      apiRequest('/stocks'),
      apiRequest('/transactions?tipe_transaksi=masuk'),
    ]);

    const toppings = (stocksRes?.data || []).filter(
      (i) => (i.kategori || '').toLowerCase() === 'topping'
    );
    const masukTrx = trxRes?.data || [];

    return toppings.map((t) => {
      const itemPurchases = masukTrx
        .filter((trx) => Number(trx.item_id) === Number(t.id))
        .map((trx) => {
          const parsed = parsePurchaseNote(trx.catatan, trx.jumlah, t.satuan);
          return {
            id: trx.id,
            kodeTransaksi: trx.kode_transaksi || null,
            date: extractDateFromRecord(trx),
            qty: Number(parsed.qty ?? 0),
            unit: parsed.unit || t.satuan,
            hargaBeli:
              trx.harga_beli !== null && trx.harga_beli !== undefined
                ? Number(trx.harga_beli)
                : null,
            totalNominal:
              trx.total_nominal !== null && trx.total_nominal !== undefined
                ? Number(trx.total_nominal)
                : null,
            recordedBy: trx.dicatat_oleh || 'Pemilik ROKKUS',
          };
        })
        .sort(
          (a, b) =>
            String(b.date || '').localeCompare(String(a.date || '')) ||
            Number(b.id || 0) - Number(a.id || 0)
        );

      const latest = itemPurchases[0] || null;

      return {
        id: String(t.id),
        kodeBarang: t.kode_barang || null,
        name: t.nama_barang,
        unit: t.satuan,
        status: t.status_manual || 'Aman',
        stock: Number(t.stok_terkini ?? 0),
        minThreshold: Number(t.batas_minimum ?? 0),
        hargaBeliRef:
          t.harga_beli !== null && t.harga_beli !== undefined ? Number(t.harga_beli) : null,
        purchases: itemPurchases,
        lastPurchaseDate: latest ? latest.date : null,
        lastPurchaseQty: latest ? Number(latest.qty ?? 0) : null,
        lastPurchaseUnit: latest ? latest.unit : null,
        lastPurchasePrice: latest ? latest.hargaBeli : null,
      };
    });
  },

  async createTopping({ name, unit = 'gram', status = 'Aman', stock = 0, minThreshold = 0 }) {
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      throw new Error('Nama topping wajib diisi');
    }

    if (USE_MOCK) {
      return mockStore.createTopping({
        name: cleanName,
        unit,
        status,
      });
    }

    const res = await apiRequest('/stocks', {
      method: 'POST',
      body: JSON.stringify({
        nama_barang: cleanName,
        kategori: 'topping',
        satuan: unit,
        stok_awal: Number(stock || 0),
        batas_minimum: Number(minThreshold || 0),
        status_manual: status || 'Aman',
      }),
    });

    const created = res?.data || res;
    return {
      id: String(created.id),
      kodeBarang: created.kode_barang || null,
      name: created.nama_barang,
      unit: created.satuan,
      status: created.status_manual || 'Aman',
      stock: Number(created.stok_terkini ?? 0),
      minThreshold: Number(created.batas_minimum ?? 0),
      purchases: [],
      lastPurchaseDate: null,
      lastPurchaseQty: null,
      lastPurchaseUnit: null,
      lastPurchasePrice: null,
    };
  },

  async updateToppingStatus(id, status) {
    if (USE_MOCK) return mockStore.updateToppingStatus(id, status);

    await apiRequest(`/stocks/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ status_manual: status }),
    });

    return { id: String(id), status };
  },

  async createToppingPurchase({
    toppingId,
    date,
    qty,
    unit,
    hargaBeli,
    recordedBy,
  }) {
    if (USE_MOCK)
      return mockStore.createToppingPurchase({
        toppingId,
        date,
        qty,
        unit,
        hargaBeli,
        recordedBy,
      });

    const parsedHarga =
      hargaBeli !== undefined && hargaBeli !== null && hargaBeli !== ''
        ? Number(hargaBeli)
        : null;

    const detail = await apiRequest(`/stocks/${toppingId}`);
    const baseUnit = detail?.data?.satuan || unit || 'pack';
    const purchaseUnit = unit || baseUnit;
    const purchaseDate = date || getTodayDateString();

    const convertedQty = convertUnit(qty, purchaseUnit, baseUnit);

    let catatanDetail = `Pembelian topping ${qty} ${purchaseUnit}`;
    if (normalizeUnit(purchaseUnit) !== normalizeUnit(baseUnit)) {
      catatanDetail += ` (+${convertedQty} ${baseUnit})`;
    }

    const res = await apiRequest('/transactions', {
      method: 'POST',
      body: JSON.stringify({
        item_id: Number(toppingId),
        tipe_transaksi: 'masuk',
        jumlah: Number(convertedQty),
        harga_beli: parsedHarga,
        total_nominal: parsedHarga,
        satuan_beli: purchaseUnit,
        tanggal: purchaseDate,
        catatan: `${catatanDetail} (${purchaseDate})`,
      }),
    });

    return { success: true, purchase: res.data?.transaksi };
  },

  async getToppingPurchases() {
    if (USE_MOCK) return mockStore.getAllToppingPurchases();

    const [stocksRes, trxRes] = await Promise.all([
      apiRequest('/stocks'),
      apiRequest('/transactions?tipe_transaksi=masuk'),
    ]);

    const toppingIds = new Set(
      (stocksRes?.data || [])
        .filter((i) => (i.kategori || '').toLowerCase() === 'topping')
        .map((i) => i.id)
    );

    return (trxRes?.data || [])
      .filter((t) => toppingIds.has(t.item_id))
      .map((t) => {
        const parsed = parsePurchaseNote(t.catatan, t.jumlah, t.satuan);
        return {
          id: t.id,
          kodeTransaksi: t.kode_transaksi || null,
          kodeBarang: t.kode_barang || null,
          toppingId: String(t.item_id),
          toppingName: t.nama_barang,
          date: extractDateFromRecord(t),
          qty: Number(parsed.qty ?? 0),
          unit: parsed.unit,
          hargaBeli:
            t.harga_beli !== null && t.harga_beli !== undefined
              ? Number(t.harga_beli)
              : null,
          totalNominal:
            t.total_nominal !== null && t.total_nominal !== undefined
              ? Number(t.total_nominal)
              : null,
          recordedBy: t.dicatat_oleh || 'Pemilik ROKKUS',
        };
      });
  },

  async sendTelegramStockAlert() {
    if (USE_MOCK) {
      const mockToppings = await mockStore.getToppings();
      const habisCount = mockToppings.filter(
        (t) => String(t.status || '').toLowerCase() === 'habis'
      ).length;
      const menipisCount = mockToppings.filter(
        (t) => String(t.status || '').toLowerCase() === 'hampir habis'
      ).length;
      return {
        sent: true,
        dryRun: true,
        habisCount,
        menipisCount,
        message: `Simulasi rekap stok Telegram berhasil (${habisCount} habis, ${menipisCount} menipis).`,
      };
    }

    const res = await apiRequest('/stocks/notify-telegram', {
      method: 'POST',
    });
    const data = res?.data || {};
    return {
      sent: Boolean(data.sent ?? true),
      dryRun: Boolean(data.dryRun),
      habisCount: Number(data.habis_count ?? 0),
      menipisCount: Number(data.menipis_count ?? 0),
      totalPhysical: Number(data.total_physical ?? 0),
      message: res?.message || 'Rekap stok kritis berhasil dikirim ke Telegram.',
    };
  },
};
