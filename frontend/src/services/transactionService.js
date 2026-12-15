import { USE_MOCK, apiRequest } from './apiClient';
import { mockStore } from './mockStore';

const extractDateFromTrx = (t, fallbackDate) => {
  if (t.tanggal_transaksi && /^\d{4}-\d{2}-\d{2}/.test(String(t.tanggal_transaksi))) {
    return String(t.tanggal_transaksi).slice(0, 10);
  }
  const noteDateMatch = String(t.catatan || '').match(/\((\d{4}-\d{2}-\d{2})\)/);
  if (noteDateMatch) {
    return noteDateMatch[1];
  }
  return fallbackDate;
};

const formatTrxRow = (t) => {
  const iso = t.created_at ? new Date(t.created_at) : new Date();
  const yyyy = iso.getFullYear();
  const mm = String(iso.getMonth() + 1).padStart(2, '0');
  const dd = String(iso.getDate()).padStart(2, '0');
  const hh = String(iso.getHours()).padStart(2, '0');
  const min = String(iso.getMinutes()).padStart(2, '0');

  const dateStr = extractDateFromTrx(t, `${yyyy}-${mm}-${dd}`);
  const unit = t.satuan || 'pcs';
  const category = t.kategori || '';
  const catatanStr = String(t.catatan || '');
  const toppingMatch = catatanStr.match(/Pembelian topping\s+([\d.]+)\s+([a-zA-Z]+)/i);
  const isTopping =
    Boolean(toppingMatch) ||
    /^Pembelian topping\b/i.test(catatanStr) ||
    String(category).toLowerCase() === 'topping';

  const totalQty = Number(t.jumlah ?? 0);
  const displayQty = toppingMatch ? Number(toppingMatch[1]) : totalQty;
  const displayUnit = toppingMatch ? toppingMatch[2] : unit;
  const methodMatch = catatanStr.match(/\[(Kukus|Bakar)\]/i);
  const cookingMethod = methodMatch ? methodMatch[1] : '-';

  return {
    id: t.id,
    kodeTransaksi: t.kode_transaksi || null,
    kodeBarang: t.kode_barang || null,
    datetime: `${dateStr} ${hh}:${min}`,
    date: dateStr,
    type: t.tipe_transaksi,
    totalQty,
    displayQty,
    displayUnit,
    unit,
    category,
    isTopping,
    hargaBeli:
      t.harga_beli !== null && t.harga_beli !== undefined ? Number(t.harga_beli) : null,
    totalNominal:
      t.total_nominal !== null && t.total_nominal !== undefined
        ? Number(t.total_nominal)
        : null,
    details: t.catatan || t.nama_barang || '-',
    cookingMethod,
    stockBefore:
      t.stok_sebelum !== null && t.stok_sebelum !== undefined
        ? Number(t.stok_sebelum)
        : null,
    stockAfter:
      t.stok_sesudah !== null && t.stok_sesudah !== undefined
        ? Number(t.stok_sesudah)
        : null,
    recordedBy: t.dicatat_oleh || 'Pemilik ROKKUS',
    note: t.catatan || '',
  };
};

export const transactionService = {
  async getTransactions(filters = {}) {
    if (USE_MOCK) return mockStore.getTransactions(filters);

    const res = await apiRequest('/transactions');
    let result = (res?.data || []).map(formatTrxRow);

    if (filters.type && filters.type !== 'Semua') {
      result = result.filter((t) => t.type === filters.type.toLowerCase());
    }
    if (filters.from) {
      result = result.filter((t) => t.date >= filters.from);
    }
    if (filters.to) {
      result = result.filter((t) => t.date <= filters.to);
    }
    if (filters.q) {
      const q = filters.q.toLowerCase();
      result = result.filter(
        (t) =>
          t.details.toLowerCase().includes(q) ||
          (t.note && t.note.toLowerCase().includes(q)) ||
          (t.kodeTransaksi && t.kodeTransaksi.toLowerCase().includes(q)) ||
          (t.kodeBarang && t.kodeBarang.toLowerCase().includes(q)) ||
          t.recordedBy.toLowerCase().includes(q)
      );
    }

    const page = Number(filters.page || 1);
    const limit = Number(filters.limit || 10);
    const total = result.length;
    const startIndex = (page - 1) * limit;

    return {
      items: result.slice(startIndex, startIndex + limit),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  },

  async createTransaction(payload) {
    if (USE_MOCK) return mockStore.createTransaction(payload);

    const stocksRes = await apiRequest('/stocks');
    const allItems = stocksRes?.data || [];
    const breadItem = allItems.find(
      (i) =>
        i.kategori === 'bahan_utama' ||
        i.nama_barang?.toLowerCase().includes('roti hijau pandan')
    );

    if (!breadItem) {
      throw new Error(
        'Stok utama roti belum tersedia di database. Jalankan seedItems.js di backend.'
      );
    }

    if (payload.type === 'masuk') {
      const catatan = [payload.session, payload.note].filter(Boolean).join(' - ') || 'Pasokan Roti';
      const res = await apiRequest('/transactions', {
        method: 'POST',
        body: JSON.stringify({
          item_id: breadItem.id,
          tipe_transaksi: 'masuk',
          jumlah: Number(payload.qty),
          tanggal: payload.date || undefined,
          catatan: catatan.slice(0, 250),
        }),
      });

      return {
        success: true,
        transaction: formatTrxRow(res.data.transaksi),
        currentStock: Number(res.data.barang.stok_terkini ?? 0),
      };
    }

    if (payload.type === 'keluar') {
      let totalBreadQty = 0;
      let totalAddonQty = 0;
      let firstAddonItem = null;
      let totalEstNominal = 0;
      const detailsArr = [];

      (payload.items || []).forEach((item) => {
        const menu = allItems.find((m) => String(m.id) === String(item.menuItemId));
        if (menu && Number(item.qty) > 0) {
          const itemQty = Number(item.qty);
          const isAddon = String(menu.kategori || '').trim().toLowerCase() === 'tambahan';
          if (isAddon) {
            totalAddonQty += itemQty;
            if (!firstAddonItem) firstAddonItem = menu;
          } else {
            totalBreadQty += itemQty;
          }
          const menuPrice = Number(menu.harga_jual ?? menu.harga ?? 0);
          if (menuPrice > 0) totalEstNominal += itemQty * menuPrice;
          detailsArr.push(`${menu.nama_barang} ${itemQty}`);
        }
      });

      if (totalBreadQty + totalAddonQty <= 0) {
        throw new Error('Pilih minimal 1 menu atau tambahan dengan jumlah lebih dari 0.');
      }

      const methodStr =
        payload.cookingMethod && payload.cookingMethod !== '-' ? ` [${payload.cookingMethod}]` : '';
      const noteStr = payload.note ? ` - ${payload.note}` : '';
      const catatan = `${detailsArr.join(', ')}${methodStr}${noteStr}`.slice(0, 250);

      const targetItemId = totalBreadQty > 0 ? breadItem.id : firstAddonItem.id;
      const targetQty = totalBreadQty > 0 ? totalBreadQty : totalAddonQty;

      const res = await apiRequest('/transactions', {
        method: 'POST',
        body: JSON.stringify({
          item_id: targetItemId,
          tipe_transaksi: 'keluar',
          jumlah: Number(targetQty),
          total_nominal: totalEstNominal > 0 ? totalEstNominal : null,
          tanggal: payload.date || undefined,
          catatan,
        }),
      });

      return {
        success: true,
        transaction: formatTrxRow(res.data.transaksi),
        currentStock:
          totalBreadQty > 0
            ? Number(res.data.barang.stok_terkini ?? 0)
            : Number(breadItem.stok_terkini ?? 0),
      };
    }

    throw new Error('Tipe transaksi tidak valid');
  },
};