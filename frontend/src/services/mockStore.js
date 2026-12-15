import {
  initialBreadStock,
  initialMenuItems,
  initialToppings,
  initialTransactions,
  initialDailyNotes,
} from '../mocks/seed';
import {
  getTodayDateString,
  getDateListBetween,
  getMonthRange,
  getPreviousMonthString,
} from '../utils/date';
import {
  computeNoteMetrics,
  calculatePercentChange,
} from '../utils/finance';
import { buildDailyNoteSuggestions } from '../utils/suggestions';
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHOD_LABELS,
  TOPPING_EXPENSE_CATEGORY,
} from '../config/constants';
import {
  shouldSimulateLoadFail,
  shouldSimulateSaveFail,
  shouldSimulateAiFail,
} from './apiClient';

// In-memory state (resets on page refresh)
class MockStore {
  constructor() {
    this.reset();
  }

  reset() {
    this.breadStock = JSON.parse(JSON.stringify(initialBreadStock));
    this.menuItems = JSON.parse(JSON.stringify(initialMenuItems));
    this.toppings = JSON.parse(JSON.stringify(initialToppings));
    this.transactions = JSON.parse(JSON.stringify(initialTransactions));
    this.dailyNotes = JSON.parse(JSON.stringify(initialDailyNotes));
  }

  // Latency simulator
  delay(min = 400, max = 800) {
    const ms = Math.floor(Math.random() * (max - min + 1)) + min;
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // --- Bread Stock ---
  async getBreadStock() {
    await this.delay();
    if (shouldSimulateLoadFail()) {
      throw new Error('Gagal memuat data. Periksa koneksi lalu coba lagi.');
    }
    return { ...this.breadStock };
  }

  async updateInitialStock(newInitialStock) {
    await this.delay();
    if (shouldSimulateSaveFail()) {
      throw new Error('Transaksi gagal disimpan. Silakan coba lagi.');
    }
    const diff = Number(newInitialStock) - (this.breadStock.initialStock || 0);
    this.breadStock.initialStock = Number(newInitialStock);
    this.breadStock.stock += diff;
    return { ...this.breadStock };
  }

  // --- Menu Items ---
  async getMenuItems(category) {
    await this.delay();
    if (shouldSimulateLoadFail()) {
      throw new Error('Gagal memuat data. Periksa koneksi lalu coba lagi.');
    }
    const items = [...this.menuItems];
    if (!category || category === 'Semua') {
      return items;
    }
    return items.filter((m) => m.category === category);
  }

  async createMenuItem(itemData) {
    await this.delay();
    if (shouldSimulateSaveFail()) {
      throw new Error('Transaksi gagal disimpan. Silakan coba lagi.');
    }
    const cleanName = String(itemData.name || '').trim();
    if (
      this.menuItems.some(
        (m) => m.name.trim().toLowerCase() === cleanName.toLowerCase()
      )
    ) {
      throw new Error(
        `Menu "${cleanName}" sudah ada di daftar menu dan tidak dapat ditambahkan lagi.`
      );
    }
    const parsedHarga =
      itemData.harga !== undefined && itemData.harga !== null && itemData.harga !== ''
        ? Math.max(0, Math.round(Number(itemData.harga)))
        : null;
    const newItem = {
      id: `m-${Date.now()}`,
      name: cleanName,
      category: itemData.category,
      tag: itemData.tag || null,
      todaySales: 0,
      harga: Number.isFinite(parsedHarga) ? parsedHarga : null,
    };
    this.menuItems.push(newItem);
    return { ...newItem };
  }

  async updateMenuItem(id, itemData) {
    await this.delay();
    if (shouldSimulateSaveFail()) {
      throw new Error('Transaksi gagal disimpan. Silakan coba lagi.');
    }
    const index = this.menuItems.findIndex((m) => m.id === id);
    if (index === -1) throw new Error('Menu tidak ditemukan');
    const cleanName = String(itemData.name || '').trim();
    if (
      this.menuItems.some(
        (m) =>
          m.id !== id && m.name.trim().toLowerCase() === cleanName.toLowerCase()
      )
    ) {
      throw new Error(
        `Menu "${cleanName}" sudah ada di daftar menu dan tidak dapat ditambahkan lagi.`
      );
    }
    const hasHargaKey = Object.prototype.hasOwnProperty.call(itemData, 'harga');
    const parsedHarga = hasHargaKey
      ? itemData.harga !== undefined && itemData.harga !== null && itemData.harga !== ''
        ? Math.max(0, Math.round(Number(itemData.harga)))
        : null
      : this.menuItems[index].harga ?? null;
    this.menuItems[index] = {
      ...this.menuItems[index],
      name: cleanName,
      category: itemData.category,
      tag: itemData.tag || null,
      harga: Number.isFinite(parsedHarga) ? parsedHarga : null,
    };
    return { ...this.menuItems[index] };
  }

  async deleteMenuItem(id) {
    await this.delay();
    if (shouldSimulateSaveFail()) {
      throw new Error('Transaksi gagal disimpan. Silakan coba lagi.');
    }
    const index = this.menuItems.findIndex((m) => m.id === id);
    if (index === -1) throw new Error('Menu tidak ditemukan');
    const deleted = this.menuItems.splice(index, 1)[0];
    return { success: true, deleted };
  }

  // --- Transactions ---
  async getTransactions({ from, to, type, q, page = 1, limit = 10 } = {}) {
    await this.delay();
    if (shouldSimulateLoadFail()) {
      throw new Error('Gagal memuat data. Periksa koneksi lalu coba lagi.');
    }
    let result = [...this.transactions];

    if (type && type !== 'Semua') {
      result = result.filter((t) => t.type === type.toLowerCase());
    }

    if (from) {
      result = result.filter((t) => t.date >= from);
    }

    if (to) {
      result = result.filter((t) => t.date <= to);
    }

    if (q) {
      const query = q.toLowerCase();
      result = result.filter(
        (t) =>
          t.details.toLowerCase().includes(query) ||
          (t.note && t.note.toLowerCase().includes(query)) ||
          t.recordedBy.toLowerCase().includes(query)
      );
    }

    const total = result.length;
    const startIndex = (page - 1) * limit;
    const items = result.slice(startIndex, startIndex + limit);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async createTransaction(payload) {
    await this.delay(500, 900);
    if (shouldSimulateSaveFail()) {
      throw new Error('Transaksi gagal disimpan. Silakan coba lagi.');
    }
    const today = getTodayDateString();
    const now = new Date();
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const datetime = `${payload.date || today} ${hours}:${minutes}`;

    if (payload.type === 'masuk') {
      const qty = Number(payload.qty);
      if (qty <= 0) throw new Error('Jumlah harus lebih dari 0');

      this.breadStock.stock += qty;
      if ((payload.date || today) === today) {
        this.breadStock.masukHariIni += qty;
      }

      const newTrx = {
        id: `trx-${Date.now()}`,
        datetime,
        date: payload.date || today,
        type: 'masuk',
        totalQty: qty,
        details: `${payload.session || 'Sesi 1'} - Pasokan Roti`,
        session: payload.session || 'Sesi 1',
        cookingMethod: '-',
        stockAfter: this.breadStock.stock,
        recordedBy: payload.recordedBy || 'Budi Santoso',
        note: payload.note || '',
      };

      this.transactions.unshift(newTrx);
      return { success: true, transaction: newTrx, currentStock: this.breadStock.stock };
    }

    if (payload.type === 'keluar') {
      const items = payload.items || [];
      // Calculate total bread reduced (Roti Manis & Roti Asin)
      let totalBreadQty = 0;
      const detailsArr = [];

      items.forEach((item) => {
        const menuItem = this.menuItems.find((m) => m.id === item.menuItemId);
        if (menuItem && item.qty > 0) {
          if (menuItem.category !== 'Tambahan') {
            totalBreadQty += item.qty;
          }
          detailsArr.push(`${menuItem.name} ${item.qty}`);

          // Update todaySales if date is today
          if ((payload.date || today) === today) {
            menuItem.todaySales = (menuItem.todaySales || 0) + item.qty;
          }
        }
      });

      if (totalBreadQty > this.breadStock.stock) {
        const err = new Error(
          `Stok roti tidak mencukupi. Stok tersedia: ${this.breadStock.stock}, jumlah diminta: ${totalBreadQty}.`
        );
        err.code = 'INSUFFICIENT_STOCK';
        err.available = this.breadStock.stock;
        err.requested = totalBreadQty;
        throw err;
      }

      this.breadStock.stock -= totalBreadQty;
      if ((payload.date || today) === today) {
        this.breadStock.keluarHariIni += totalBreadQty;
      }

      const newTrx = {
        id: `trx-${Date.now()}`,
        datetime,
        date: payload.date || today,
        type: 'keluar',
        totalQty: totalBreadQty,
        details: detailsArr.join(', '),
        items: items.map((i) => {
          const m = this.menuItems.find((x) => x.id === i.menuItemId);
          return {
            menuItemId: i.menuItemId,
            name: m ? m.name : 'Unknown',
            qty: i.qty,
            category: m ? m.category : 'Roti Manis',
          };
        }),
        cookingMethod: payload.cookingMethod || '-',
        stockAfter: this.breadStock.stock,
        recordedBy: payload.recordedBy || 'Budi Santoso',
        note: payload.note || '',
      };

      this.transactions.unshift(newTrx);
      return { success: true, transaction: newTrx, currentStock: this.breadStock.stock };
    }

    throw new Error('Tipe transaksi tidak valid');
  }

  // --- Toppings ---
  async getToppings() {
    await this.delay();
    if (shouldSimulateLoadFail()) {
      throw new Error('Gagal memuat data. Periksa koneksi lalu coba lagi.');
    }
    return JSON.parse(JSON.stringify(this.toppings));
  }

  async createTopping({ name, unit = 'kg', status = 'Aman' }) {
    await this.delay();
    if (shouldSimulateSaveFail()) {
      throw new Error('Transaksi gagal disimpan. Silakan coba lagi.');
    }
    const newTop = {
      id: `top-${Date.now()}`,
      name: String(name || '').trim(),
      unit,
      status,
      purchases: [],
    };
    this.toppings.push(newTop);
    return { ...newTop };
  }

  async updateToppingStatus(id, newStatus) {
    await this.delay();
    if (shouldSimulateSaveFail()) {
      throw new Error('Transaksi gagal disimpan. Silakan coba lagi.');
    }
    const topping = this.toppings.find((t) => t.id === id);
    if (!topping) throw new Error('Topping tidak ditemukan');
    topping.status = newStatus;
    return { ...topping };
  }

  async createToppingPurchase({ toppingId, date, qty, unit, hargaBeli, recordedBy }) {
    await this.delay();
    if (shouldSimulateSaveFail()) {
      throw new Error('Transaksi gagal disimpan. Silakan coba lagi.');
    }
    const topping = this.toppings.find((t) => t.id === toppingId);
    if (!topping) throw new Error('Topping tidak ditemukan');

    const newPurchase = {
      id: `tp-${Date.now()}`,
      date: date || getTodayDateString(),
      qty: Number(qty),
      unit: unit || 'kg',
      hargaBeli:
        hargaBeli !== undefined && hargaBeli !== null && hargaBeli !== ''
          ? Number(hargaBeli)
          : null,
      recordedBy: recordedBy || 'Budi Santoso',
    };

    if (!topping.purchases) topping.purchases = [];
    topping.purchases.push(newPurchase);

    return { success: true, topping: { ...topping }, purchase: newPurchase };
  }

  async getAllToppingPurchases() {
    await this.delay();
    if (shouldSimulateLoadFail()) {
      throw new Error('Gagal memuat data. Periksa koneksi lalu coba lagi.');
    }
    const purchases = [];
    this.toppings.forEach((top) => {
      if (top.purchases) {
        top.purchases.forEach((p) => {
          purchases.push({
            ...p,
            toppingId: top.id,
            toppingName: top.name,
          });
        });
      }
    });

    // Sort descending by date
    return purchases.sort((a, b) => new Date(b.date) - new Date(a.date));
  }

  // --- Dashboard ---
  async getDashboardSummary() {
    await this.delay();
    if (shouldSimulateLoadFail()) {
      throw new Error('Gagal memuat data. Periksa koneksi lalu coba lagi.');
    }
    // Top 5 sales today
    const topSales = [...this.menuItems]
      .filter((m) => (m.todaySales || 0) > 0)
      .sort((a, b) => b.todaySales - a.todaySales)
      .slice(0, 7)
      .map((m) => ({
        name: m.name,
        category: m.category,
        sales: m.todaySales,
      }));

    // Recent 5 transactions
    const recentTransactions = this.transactions.slice(0, 5);

    return {
      stock: this.breadStock.stock,
      masukHariIni: this.breadStock.masukHariIni,
      keluarHariIni: this.breadStock.keluarHariIni,
      topSales,
      recentTransactions,
    };
  }

  async getAiSummary(shouldFail = false) {
    await this.delay(600, 1000);
    if (shouldFail || shouldSimulateAiFail()) {
      throw new Error('Layanan AI tidak dapat dihubungi saat ini.');
    }

    return {
      generatedAt: new Date().toISOString(),
      summary:
        "Tren stok roti hijau pandan hari ini berjalan dinamis dengan serapan tertinggi pada varian Coklat Crunchy (14 pcs) dan Coklat Keju (10 pcs). Sisa stok berada di level 45 pcs (Status Menipis), disarankan melakukan persiapan pasokan roti sesi sore/malam untuk menjaga ketersediaan hingga jam operasional berakhir.",
      recommendations: [
        "Persiapkan pasokan sesi sore minimal 40-50 pcs untuk mengantisipasi rush hour malam.",
        "Topping Nutella berstatus Habis dan Keju Parut Hampir Habis; jadwalkan pembelian ulang segera.",
      ],
    };
  }

  // =========================================================================
  // --- Daily Notes (Catatan Harian) ---
  // =========================================================================
  _getKeluarQtyByDate(dateStr) {
    return this.transactions
      .filter((t) => t.type === 'keluar' && t.date === dateStr)
      .reduce((sum, t) => sum + (Number(t.totalQty) || 0), 0);
  }

  _getMasukQtyByDate(dateStr) {
    return this.transactions
      .filter((t) => t.type === 'masuk' && !t.isTopping && t.date === dateStr)
      .reduce((sum, t) => sum + (Number(t.totalQty) || 0), 0);
  }

  _getToppingPurchasesByRange(from, to) {
    const list = [];
    (this.toppings || []).forEach((top) => {
      (top.purchases || []).forEach((p) => {
        const nominal = Number(p.hargaBeli);
        if (!Number.isFinite(nominal) || nominal <= 0) return;
        if (from && p.date < from) return;
        if (to && p.date > to) return;
        list.push({
          date: p.date,
          toppingName: top.name,
          nominal,
        });
      });
    });
    return list;
  }

  _enrichDailyNote(note) {
    if (!note) return null;
    const hasManualSold =
      note.rotiTerjualManual !== undefined && note.rotiTerjualManual !== null;
    const rotiTerjual = hasManualSold
      ? Number(note.rotiTerjualManual)
      : this._getKeluarQtyByDate(note.date);
    const rotiMasuk = this._getMasukQtyByDate(note.date);
    const metrics = computeNoteMetrics({ ...note, rotiTerjual });
    return {
      ...JSON.parse(JSON.stringify(note)),
      ...metrics,
      rotiMasuk,
    };
  }

  async getDailyNotes({ from, to } = {}) {
    await this.delay(250, 500);
    if (shouldSimulateLoadFail()) {
      throw new Error('Gagal memuat data. Periksa koneksi lalu coba lagi.');
    }
    let result = [...this.dailyNotes];
    if (from) result = result.filter((n) => n.date >= from);
    if (to) result = result.filter((n) => n.date <= to);
    result.sort((a, b) => b.date.localeCompare(a.date));
    return result.map((n) => this._enrichDailyNote(n));
  }

  async getDailyNoteByDate(date) {
    await this.delay(200, 400);
    if (shouldSimulateLoadFail()) {
      throw new Error('Gagal memuat data. Periksa koneksi lalu coba lagi.');
    }
    const found = this.dailyNotes.find((n) => n.date === date);
    return found ? this._enrichDailyNote(found) : null;
  }

  async saveDailyNote(payload) {
    await this.delay(350, 650);
    if (shouldSimulateSaveFail()) {
      throw new Error('Transaksi gagal disimpan. Silakan coba lagi.');
    }

    const today = getTodayDateString();
    const date = payload.date || today;
    if (date > today) {
      throw new Error('Tanggal catatan tidak boleh di masa depan.');
    }

    const stokBahanTerhitung = (payload.stokBahanTerhitung || [])
      .filter((row) => String(row?.nama || '').trim())
      .map((row) => ({
        nama: String(row.nama).trim(),
        sisa: Math.max(0, Number(row.sisa) || 0),
        dari: Math.max(0, Number(row.dari) || 0),
      }));

    const barangKosong = Array.from(
      new Set(
        (payload.barangKosong || [])
          .map((t) => String(t || '').trim())
          .filter(Boolean)
      )
    );

    const pengeluaran = (payload.pengeluaran || [])
      .filter((exp) => String(exp?.keterangan || '').trim())
      .map((exp) => ({
        keterangan: String(exp.keterangan).trim(),
        kategori: EXPENSE_CATEGORIES.includes(exp.kategori) ? exp.kategori : 'Operasional',
        nominal: Math.max(0, Math.round(Number(exp.nominal) || 0)),
      }));

    const manualSold =
      date !== today &&
      payload.rotiTerjual !== undefined &&
      payload.rotiTerjual !== null &&
      payload.rotiTerjual !== ''
        ? Math.max(0, Number(payload.rotiTerjual) || 0)
        : null;

    const nowIso = new Date().toISOString();
    const record = {
      id: `dn-${date}`,
      date,
      stokBahanTerhitung,
      barangKosong,
      pengeluaran,
      uangCash: Math.max(0, Math.round(Number(payload.uangCash) || 0)),
      modalKembalianAwal: Math.max(0, Math.round(Number(payload.modalKembalianAwal) || 0)),
      transfer: Math.max(0, Math.round(Number(payload.transfer) || 0)),
      rotiTerjualManual: manualSold,
      catatan: String(payload.catatan || '').trim(),
      createdBy: payload.createdBy || 'Pemilik ROKKUS',
      updatedAt: nowIso,
    };

    const existingIdx = this.dailyNotes.findIndex((n) => n.date === date);
    if (existingIdx >= 0) {
      this.dailyNotes[existingIdx] = record;
    } else {
      this.dailyNotes.push(record);
      this.dailyNotes.sort((a, b) => b.date.localeCompare(a.date));
    }

    return this._enrichDailyNote(record);
  }

  async getDailyNoteStatus({ from, to } = {}) {
    await this.delay(150, 350);
    if (shouldSimulateLoadFail()) {
      throw new Error('Gagal memuat data. Periksa koneksi lalu coba lagi.');
    }

    const today = getTodayDateString();
    const endDate = to || today;
    let startDate = from;
    if (!startDate) {
      const d = new Date(`${endDate}T00:00:00`);
      d.setDate(d.getDate() - 29);
      startDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
    }

    const noteMap = new Map(this.dailyNotes.map((n) => [n.date, n]));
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
    const sortedNotes = [...this.dailyNotes].sort((a, b) => b.date.localeCompare(a.date));
    const latestNote = sortedNotes[0] ? this._enrichDailyNote(sortedNotes[0]) : null;
    const todayNote = noteMap.get(today) ? this._enrichDailyNote(noteMap.get(today)) : null;
    const todaySalesQty = this._getKeluarQtyByDate(today);
    const todayToppingExpense = this._getToppingPurchasesByRange(today, today).reduce(
      (s, p) => s + p.nominal,
      0
    );

    return {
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
    };
  }

  async getDailyNoteSuggestions() {
    await this.delay(150, 300);
    if (shouldSimulateLoadFail()) {
      throw new Error('Gagal memuat data. Periksa koneksi lalu coba lagi.');
    }
    return buildDailyNoteSuggestions(this.dailyNotes);
  }

  // =========================================================================
  // --- Finance Analytics (Keuangan) ---
  // =========================================================================
  _filterNotesByRange(from, to) {
    return this.dailyNotes
      .filter((n) => (!from || n.date >= from) && (!to || n.date <= to))
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((n) => this._enrichDailyNote(n));
  }

  _aggregateProductSales(from, to) {
    const keluarTrx = this.transactions.filter(
      (t) =>
        t.type === 'keluar' &&
        (!from || t.date >= from) &&
        (!to || t.date <= to)
    );

    const menuMap = new Map(this.menuItems.map((m) => [m.id, m]));
    const menuByName = new Map(
      this.menuItems.map((m) => [m.name.toLowerCase(), m])
    );

    const productMap = new Map();
    let totalPcs = 0;

    keluarTrx.forEach((trx) => {
      (trx.items || []).forEach((item) => {
        if (item.category === 'Tambahan') return;
        const qty = Number(item.qty) || 0;
        if (qty <= 0) return;

        const menu =
          menuMap.get(item.menuItemId) ||
          menuByName.get(String(item.name || '').toLowerCase());
        const key = menu ? menu.id : String(item.name || 'Lainnya');
        const name = menu ? menu.name : item.name;
        const category = menu ? menu.category : item.category || 'Roti Manis';
        const harga = menu?.harga ?? null;

        totalPcs += qty;
        const existing = productMap.get(key) || {
          menuItemId: key,
          name,
          category,
          pcsSold: 0,
          harga,
        };
        existing.pcsSold += qty;
        productMap.set(key, existing);
      });
    });

    const products = Array.from(productMap.values()).map((p) => ({
      ...p,
      percentage: totalPcs > 0 ? Math.round((p.pcsSold / totalPcs) * 1000) / 10 : 0,
      estimasiOmzet:
        p.harga !== null && p.harga !== undefined ? p.pcsSold * p.harga : null,
    }));

    return {
      totalPcs,
      products: products.sort((a, b) => b.pcsSold - a.pcsSold),
    };
  }

  async getFinanceSummary({ from, to, group = 'day' } = {}) {
    await this.delay(300, 550);
    if (shouldSimulateLoadFail()) {
      throw new Error('Gagal memuat data. Periksa koneksi lalu coba lagi.');
    }

    const notes = this._filterNotesByRange(from, to);
    const totalOmzet = notes.reduce((s, n) => s + n.omzet, 0);
    const totalRotiTerjual = notes.reduce((s, n) => s + n.rotiTerjual, 0);
    const totalTunai = notes.reduce((s, n) => s + n.tunaiOmzet, 0);
    const totalTransfer = notes.reduce((s, n) => s + n.transfer, 0);
    const rataRataPerRoti = totalRotiTerjual > 0 ? totalOmzet / totalRotiTerjual : 0;
    const rataRataOmzetPerHari = notes.length > 0 ? totalOmzet / notes.length : 0;

    // Group series (day | week | month)
    const seriesMap = new Map();
    notes.forEach((n) => {
      let bucketKey = n.date;
      let bucketLabel = n.date;
      if (group === 'month') {
        bucketKey = n.date.slice(0, 7);
        bucketLabel = bucketKey;
      } else if (group === 'week') {
        const d = new Date(`${n.date}T00:00:00`);
        const day = d.getDay();
        const diff = d.getDate() - day + (day === 0 ? -6 : 1);
        const monday = new Date(d.setDate(diff));
        bucketKey = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(
          monday.getDate()
        ).padStart(2, '0')}`;
        bucketLabel = `Mg ${bucketKey.slice(5)}`;
      } else {
        bucketLabel = n.date.slice(5);
      }

      const existing = seriesMap.get(bucketKey) || {
        key: bucketKey,
        label: bucketLabel,
        omzet: 0,
        tunai: 0,
        transfer: 0,
        rotiTerjual: 0,
        days: 0,
      };
      existing.omzet += n.omzet;
      existing.tunai += n.tunaiOmzet;
      existing.transfer += n.transfer;
      existing.rotiTerjual += n.rotiTerjual;
      existing.days += 1;
      seriesMap.set(bucketKey, existing);
    });

    const { products, totalPcs: totalProductPcs } = this._aggregateProductSales(from, to);

    return {
      from,
      to,
      group,
      daysRecorded: notes.length,
      totalOmzet,
      rotiTerjual: totalRotiTerjual,
      rataRataPerRoti,
      rataRataOmzetPerHari,
      paymentSplit: [
        { name: PAYMENT_METHOD_LABELS.TUNAI, value: Math.max(0, totalTunai) },
        { name: PAYMENT_METHOD_LABELS.TRANSFER, value: Math.max(0, totalTransfer) },
      ],
      totalTunai,
      totalTransfer,
      series: Array.from(seriesMap.values()),
      productSales: products,
      totalProductPcs,
    };
  }

  async getFinanceCashflow({ from, to, type = 'Semua', q = '', page = 1, limit = 10 } = {}) {
    await this.delay(300, 550);
    if (shouldSimulateLoadFail()) {
      throw new Error('Gagal memuat data. Periksa koneksi lalu coba lagi.');
    }

    const notes = this._filterNotesByRange(from, to);
    const entries = [];

    notes.forEach((n) => {
      if (n.tunaiOmzet > 0) {
        entries.push({
          id: `cf-in-tunai-${n.date}`,
          date: n.date,
          type: 'Pemasukan',
          keterangan: `Penjualan Harian (${n.rotiTerjual} pcs roti)`,
          kategori: 'Penjualan',
          metode: PAYMENT_METHOD_LABELS.TUNAI,
          nominal: n.tunaiOmzet,
        });
      }
      if (n.transfer > 0) {
        entries.push({
          id: `cf-in-qris-${n.date}`,
          date: n.date,
          type: 'Pemasukan',
          keterangan: 'Penjualan Harian Non-Tunai',
          kategori: 'Penjualan',
          metode: PAYMENT_METHOD_LABELS.TRANSFER,
          nominal: n.transfer,
        });
      }
      (n.pengeluaran || []).forEach((exp, idx) => {
        entries.push({
          id: `cf-out-${n.date}-${idx}`,
          date: n.date,
          type: 'Pengeluaran',
          keterangan: exp.keterangan,
          kategori: exp.kategori || 'Lainnya',
          metode: PAYMENT_METHOD_LABELS.TUNAI,
          nominal: Number(exp.nominal) || 0,
        });
      });
    });

    entries.sort((a, b) => b.date.localeCompare(a.date) || a.type.localeCompare(b.type));

    const totalPemasukan = entries
      .filter((e) => e.type === 'Pemasukan')
      .reduce((s, e) => s + e.nominal, 0);
    const totalPengeluaran = entries
      .filter((e) => e.type === 'Pengeluaran')
      .reduce((s, e) => s + e.nominal, 0);
    const totalTunai = entries
      .filter((e) => e.type === 'Pemasukan' && e.metode === PAYMENT_METHOD_LABELS.TUNAI)
      .reduce((s, e) => s + e.nominal, 0);
    const totalTransfer = entries
      .filter((e) => e.type === 'Pemasukan' && e.metode === PAYMENT_METHOD_LABELS.TRANSFER)
      .reduce((s, e) => s + e.nominal, 0);

    let filtered = entries;
    if (type && type !== 'Semua') {
      filtered = filtered.filter((e) => e.type === type);
    }
    if (q && q.trim()) {
      const query = q.trim().toLowerCase();
      filtered = filtered.filter(
        (e) =>
          e.keterangan.toLowerCase().includes(query) ||
          e.kategori.toLowerCase().includes(query) ||
          e.metode.toLowerCase().includes(query)
      );
    }

    const total = filtered.length;
    const totalPages = Math.ceil(total / limit) || 1;
    const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
    const startIdx = (safePage - 1) * limit;

    return {
      summary: {
        totalPemasukan,
        totalPengeluaran,
        saldoTercatat: totalPemasukan - totalPengeluaran,
        totalTunai,
        totalTransfer,
      },
      items: filtered.slice(startIdx, startIdx + limit),
      total,
      page: safePage,
      limit,
      totalPages,
    };
  }

  async getFinanceProfitLoss({ from, to } = {}) {
    await this.delay(300, 550);
    if (shouldSimulateLoadFail()) {
      throw new Error('Gagal memuat data. Periksa koneksi lalu coba lagi.');
    }

    const notes = this._filterNotesByRange(from, to);
    const totalPendapatan = notes.reduce((s, n) => s + n.omzet, 0);
    const totalBiaya = notes.reduce((s, n) => s + n.totalPengeluaran, 0);
    const estimasiLaba = totalPendapatan - totalBiaya;
    const margin = totalPendapatan > 0 ? (estimasiLaba / totalPendapatan) * 100 : 0;

    const categoryMap = new Map(EXPENSE_CATEGORIES.map((c) => [c, 0]));
    notes.forEach((n) => {
      (n.pengeluaran || []).forEach((exp) => {
        const cat = EXPENSE_CATEGORIES.includes(exp.kategori) ? exp.kategori : 'Lainnya';
        categoryMap.set(cat, (categoryMap.get(cat) || 0) + (Number(exp.nominal) || 0));
      });
    });

    const expensesByCategory = Array.from(categoryMap.entries())
      .map(([kategori, nominal]) => ({
        kategori,
        nominal,
        percentage: totalBiaya > 0 ? Math.round((nominal / totalBiaya) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.nominal - a.nominal);

    const dailySeries = notes.map((n) => ({
      date: n.date,
      label: n.date.slice(5),
      pendapatan: n.omzet,
      biaya: n.totalPengeluaran,
      laba: n.estimasiLaba,
    }));

    return {
      from,
      to,
      daysRecorded: notes.length,
      totalPendapatan,
      totalBiaya,
      estimasiLaba,
      margin,
      dailySeries,
      expensesByCategory,
    };
  }

  async getFinanceMonthlyReport({ month } = {}) {
    await this.delay(350, 600);
    if (shouldSimulateLoadFail()) {
      throw new Error('Gagal memuat data. Periksa koneksi lalu coba lagi.');
    }

    const { from, to, daysInMonth } = getMonthRange(month);
    const prevMonth = getPreviousMonthString(month);
    const prevRange = getMonthRange(prevMonth);

    const currNotes = this._filterNotesByRange(from, to);
    const prevNotes = this._filterNotesByRange(prevRange.from, prevRange.to);

    const currToppingPurchases = this._getToppingPurchasesByRange(from, to);
    const prevToppingPurchases = this._getToppingPurchasesByRange(prevRange.from, prevRange.to);

    const summarize = (notes, toppingPurchases) => {
      const totalOmzet = notes.reduce((s, n) => s + n.omzet, 0);
      const totalOperasional = notes.reduce((s, n) => s + n.totalPengeluaran, 0);
      const totalBelanjaTopping = toppingPurchases.reduce((s, p) => s + p.nominal, 0);
      const totalPengeluaran = totalOperasional + totalBelanjaTopping;
      const estimasiLaba = totalOmzet - totalPengeluaran;
      const margin = totalOmzet > 0 ? (estimasiLaba / totalOmzet) * 100 : 0;
      const rotiTerjual = notes.reduce((s, n) => s + n.rotiTerjual, 0);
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

    const today = getTodayDateString();
    const allDates = getDateListBetween(from, to);
    const currNoteMap = new Map(currNotes.map((n) => [n.date, n]));

    const toppingByDate = new Map();
    currToppingPurchases.forEach((p) => {
      toppingByDate.set(p.date, (toppingByDate.get(p.date) || 0) + p.nominal);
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
        const dayTotalExpense = note.totalPengeluaran + toppingCost;
        return {
          date: d,
          hasNote: true,
          rotiTerjual: note.rotiTerjual,
          omzet: note.omzet,
          pengeluaran: dayTotalExpense,
          belanjaTopping: toppingCost,
          estimasiLaba: note.omzet - dayTotalExpense,
        };
      });

    // Top 5 menu terjual dari Barang Keluar
    const { products } = this._aggregateProductSales(from, to);
    const topMenus = products.slice(0, 5);

    // Pengeluaran per kategori (gabungan pengeluaran operasional Catatan Harian + pembelian bahan Stok Topping)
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

    // Pemakaian bahan terhitung per bahan: sum(Dari - Sisa)
    const ingredientUsageMap = new Map();
    currNotes.forEach((n) => {
      (n.stokBahanTerhitung || []).forEach((row) => {
        const name = String(row.nama || '').trim();
        if (!name) return;
        const used = Math.max(0, (Number(row.dari) || 0) - (Number(row.sisa) || 0));
        const existing = ingredientUsageMap.get(name) || { nama: name, totalTerpakai: 0, hariTercatat: 0 };
        existing.totalTerpakai += used;
        existing.hariTercatat += 1;
        ingredientUsageMap.set(name, existing);
      });
    });
    const countableUsage = Array.from(ingredientUsageMap.values()).sort(
      (a, b) => b.totalTerpakai - a.totalTerpakai
    );

    // Hari roti habis (Roti Terjual >= Roti Masuk jika pasokan masuk tercatat)
    const soldOutDays = currNotes.filter(
      (n) => n.rotiMasuk > 0 && n.rotiTerjual >= n.rotiMasuk
    ).length;

    // Barang Kosong tersering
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

    return {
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
      topMenus,
      expensesByCategory,
      countableUsage,
      soldOutDays,
      frequentEmptyItems,
    };
  }
}

export const mockStore = new MockStore();
