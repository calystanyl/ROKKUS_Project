import { USE_MOCK, apiRequest } from './apiClient';
import { mockStore } from './mockStore';
import { getTodayDateString } from '../utils/date';

const findBreadItem = (items = []) =>
  items.find(
    (i) =>
      i.kode_barang === 'RM001' ||
      i.kode_barang === 'BB001' ||
      i.kategori === 'bahan_utama' ||
      i.nama_barang?.toLowerCase().includes('roti hijau pandan')
  );

export const stockService = {
  async getBreadStock() {
    if (USE_MOCK) return mockStore.getBreadStock();

    const [stocksRes, trxRes] = await Promise.all([
      apiRequest('/stocks'),
      apiRequest('/transactions'),
    ]);

    const items = stocksRes?.data || [];
    const transactions = trxRes?.data || [];
    const bread = findBreadItem(items);

    if (!bread) {
      return {
        id: null,
        name: 'Stok Roti Hijau Pandan',
        stock: 0,
        initialStock: 0,
        masukHariIni: 0,
        keluarHariIni: 0,
        minThreshold: 20,
      };
    }

    const today = getTodayDateString();
    const todayTrx = transactions.filter(
      (t) =>
        t.item_id === bread.id &&
        (t.tanggal_transaksi || t.created_at || '').slice(0, 10) === today
    );

    const masukHariIni = Number(
      todayTrx
        .filter((t) => t.tipe_transaksi === 'masuk')
        .reduce((sum, t) => sum + Number(t.jumlah || 0), 0)
    );

    const keluarHariIni = Number(
      todayTrx
        .filter((t) => t.tipe_transaksi === 'keluar')
        .reduce((sum, t) => sum + Number(t.jumlah || 0), 0)
    );

    return {
      id: bread.id,
      kodeBarang: bread.kode_barang || null,
      name: bread.nama_barang,
      unit: bread.satuan || 'pcs',
      stock: Number(bread.stok_terkini ?? 0),
      initialStock: Number(bread.stok_awal ?? 0),
      masukHariIni: Number(masukHariIni ?? 0),
      keluarHariIni: Number(keluarHariIni ?? 0),
      minThreshold: Number(bread.batas_minimum ?? 0),
    };
  },

  async updateInitialStock(quantity) {
    if (USE_MOCK) return mockStore.updateInitialStock(quantity);

    const stocksRes = await apiRequest('/stocks');
    const bread = findBreadItem(stocksRes?.data || []);
    const qty = Number(quantity);

    if (bread) {
      const diff = qty - Number(bread.stok_awal || 0);
      const newStock = Math.max(0, Number(bread.stok_terkini || 0) + diff);
      await apiRequest(`/stocks/${bread.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          stok_awal: qty,
          stok_terkini: newStock,
        }),
      });
    } else {
      await apiRequest('/stocks', {
        method: 'POST',
        body: JSON.stringify({
          nama_barang: 'Stok Roti Hijau Pandan',
          kategori: 'bahan_utama',
          satuan: 'pcs',
          stok_awal: qty,
          batas_minimum: 20,
        }),
      });
    }

    return this.getBreadStock();
  },
};