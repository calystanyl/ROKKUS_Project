export const LOW_STOCK_THRESHOLD = 50;

export const ROLES = {
  PEMILIK: 'pemilik',
  MANAJER: 'manajer',
};

export const ROLE_LABELS = {
  [ROLES.PEMILIK]: 'Pemilik',
  [ROLES.MANAJER]: 'Manajer',
};

export const MENU_CATEGORIES = {
  ROTI_MANIS: 'Roti Manis',
  ROTI_ASIN: 'Roti Asin',
  TAMBAHAN: 'Tambahan',
};

export const COOKING_METHODS = ['Kukus', 'Bakar'];

export const ENTRY_SESSIONS = ['Sesi 1', 'Sesi 2', 'Lainnya'];

export const TOPPING_STATUS = {
  AMAN: 'Aman',
  HAMPIR_HABIS: 'Hampir Habis',
  HABIS: 'Habis',
};

export const TOPPING_UNITS = ['gram', 'kg', 'pack', 'toples'];

export const DEMO_ACCOUNTS = [
  {
    email: 'pemilik@gmail.com',
    username: 'pemilik',
    role: 'pemilik',
    name: 'Pemilik ROKKUS',
    title: 'Pemilik',
  },
  {
    email: 'manajer@gmail.com',
    username: 'manajer',
    role: 'manajer',
    name: 'Manajer Outlet',
    title: 'Manajer',
  },
];

// Feature Flags
export const FEATURES = {
  FINANCE: import.meta.env.VITE_ENABLE_FINANCE !== 'false',
};

// Aturan & Konstanta Keuangan / Catatan Harian
export const CASH_IS_NET_OF_EXPENSES = true;
export const NOTE_DUE_HOUR = 21;

// Izin akses terpusat untuk modul Catatan Harian & Keuangan.
// Catatan: Pada kode saat ini, ROLES.PEMILIK adalah peran operasional aktif (editor Daftar Stok & Catat Transaksi),
// sedangkan ROLES.MANAJER adalah peran pemantau eksekutif (Dashboard view-only).
// Ubah array di bawah ini bila pemetaan peran berubah.
export const FINANCE_PERMISSIONS = {
  DAILY_NOTE_EDIT_ROLES: [ROLES.PEMILIK],
  DAILY_NOTE_VIEW_ROLES: [ROLES.PEMILIK, ROLES.MANAJER],
  FINANCE_VIEW_ROLES: [ROLES.PEMILIK, ROLES.MANAJER],
};

export const EXPENSE_CATEGORIES = [
  'Kemasan',
  'Operasional',
  'Lainnya',
];

export const TOPPING_EXPENSE_CATEGORY = 'Pembelian Bahan (Topping)';

export const COUNTABLE_INGREDIENT_PRESETS = [
  'Beef',
  'Sosis',
  'Telur Ayam',
  'Silverqueen',
  'Keju Slice',
];

// Termasuk alias untuk memfilter bahan terhitung dari tabel Bahan Non-Hitung di Stok Topping
export const COUNTABLE_INGREDIENT_ALIASES = [
  'Beef',
  'Sosis',
  'Telur Ayam',
  'Telur',
  'Silverqueen',
  'Keju Slice',
];

export const PAYMENT_METHOD_LABELS = {
  TUNAI: 'Tunai',
  TRANSFER: 'Transfer (QRIS)',
};
