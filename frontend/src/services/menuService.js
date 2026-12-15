import { USE_MOCK, apiRequest } from './apiClient';
import { mockStore } from './mockStore';
import { getTodayDateString } from '../utils/date';

const MENU_CATEGORIES = ['Roti Manis', 'Roti Asin', 'Tambahan'];

export const menuService = {
  async getMenuItems(category) {
    if (USE_MOCK) return mockStore.getMenuItems(category);

    const [stocksRes, trxRes] = await Promise.all([
      apiRequest('/stocks'),
      apiRequest('/transactions?tipe_transaksi=keluar'),
    ]);

    const allItems = stocksRes?.data || [];
    const today = getTodayDateString();
    const todayKeluar = (trxRes?.data || []).filter(
      (t) => (t.tanggal_transaksi || t.created_at || '').slice(0, 10) === today
    );

    let menus = allItems.filter((item) => MENU_CATEGORIES.includes(item.kategori));
    if (category && category !== 'Semua') {
      menus = menus.filter((item) => item.kategori === category);
    }

    return menus.map((item) => {
      const escapedName = String(item.nama_barang || '').replace(
        /[.*+?^${}()|[\]\\]/g,
        '\\$&'
      );
      const regex = new RegExp(`${escapedName}\\s+(\\d+)`, 'i');
      const todaySales = todayKeluar.reduce((sum, trx) => {
        const match = (trx.catatan || '').match(regex);
        return sum + (match ? Number(match[1]) : 0);
      }, 0);

      const rawPrice = item.harga_jual ?? item.harga;
      return {
        id: String(item.id),
        kodeBarang: item.kode_barang || null,
        name: item.nama_barang,
        category: item.kategori,
        tag: item.penanda || null,
        todaySales: Number(todaySales || 0),
        harga: rawPrice !== undefined && rawPrice !== null ? Number(rawPrice) : null,
      };
    });
  },

  async createMenuItem(itemData) {
    if (USE_MOCK) return mockStore.createMenuItem(itemData);

    const cleanName = String(itemData.name || '').trim();
    const existingMenus = await this.getMenuItems();
    const isDuplicate = existingMenus.some(
      (existing) => existing.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (isDuplicate) {
      throw new Error(
        `Menu "${cleanName}" sudah ada di daftar menu dan tidak dapat ditambahkan lagi.`
      );
    }

    const parsedHarga =
      itemData.harga !== undefined && itemData.harga !== null && itemData.harga !== ''
        ? Number(itemData.harga)
        : null;

    const res = await apiRequest('/stocks', {
      method: 'POST',
      body: JSON.stringify({
        nama_barang: cleanName,
        kategori: itemData.category || 'Roti Manis',
        satuan: 'pcs',
        stok_awal: 0,
        batas_minimum: 0,
        penanda: itemData.tag || '',
        harga: parsedHarga,
        harga_jual: parsedHarga,
      }),
    });

    const created = res.data;
    const createdPrice = created.harga_jual ?? created.harga;
    return {
      id: String(created.id),
      kodeBarang: created.kode_barang || null,
      name: created.nama_barang,
      category: created.kategori,
      tag: created.penanda || null,
      todaySales: 0,
      harga: createdPrice !== undefined && createdPrice !== null ? Number(createdPrice) : null,
    };
  },

  async updateMenuItem(id, itemData) {
    if (USE_MOCK) return mockStore.updateMenuItem(id, itemData);

    const cleanName = String(itemData.name || '').trim();
    const existingMenus = await this.getMenuItems();
    const isDuplicate = existingMenus.some(
      (existing) =>
        String(existing.id) !== String(id) &&
        existing.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (isDuplicate) {
      throw new Error(
        `Menu "${cleanName}" sudah ada di daftar menu dan tidak dapat ditambahkan lagi.`
      );
    }

    const parsedHarga =
      itemData.harga !== undefined && itemData.harga !== null && itemData.harga !== ''
        ? Number(itemData.harga)
        : null;

    const res = await apiRequest(`/stocks/${id}`, {
      method: 'PUT',
      body: JSON.stringify({
        nama_barang: cleanName,
        kategori: itemData.category,
        penanda: itemData.tag || '',
        harga: parsedHarga,
        harga_jual: parsedHarga,
      }),
    });

    const updated = res.data;
    const updatedPrice = updated.harga_jual ?? updated.harga;
    return {
      id: String(updated.id),
      kodeBarang: updated.kode_barang || null,
      name: updated.nama_barang,
      category: updated.kategori,
      tag: updated.penanda || null,
      todaySales: 0,
      harga: updatedPrice !== undefined && updatedPrice !== null ? Number(updatedPrice) : null,
    };
  },

  async deleteMenuItem(id) {
    if (USE_MOCK) return mockStore.deleteMenuItem(id);

    await apiRequest(`/stocks/${id}`, { method: 'DELETE' });
    return { success: true };
  },
};