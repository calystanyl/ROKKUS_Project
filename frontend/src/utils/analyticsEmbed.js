// Logika murni untuk halaman Dashboard Analitik (tanpa React/Vite) agar mudah diuji dengan `node --test`.

/** Lima analisis Data Science. `path` = url_path halaman Streamlit di data/data-science/rokkus-dashboard/app.py. */
export const ANALYTICS_TABS = [
  { key: 'kondisi-stok', label: 'Kondisi Stok', path: 'kondisi-stok' },
  { key: 'produk-terlaris', label: 'Produk Terlaris', path: 'produk-terlaris' },
  { key: 'penjualan-harian', label: 'Pola Harian', path: 'penjualan-harian' },
  { key: 'perputaran-stok', label: 'Perputaran Stok', path: 'perputaran-stok' },
  { key: 'harga-bahan-baku', label: 'Harga Bahan Baku', path: 'harga-bahan-baku' },
];

export const DEFAULT_ANALYTICS_URL = 'http://localhost:8501';

/** Membersihkan URL dasar (hapus spasi dan garis miring di akhir). Kosong -> URL bawaan. */
export function normalizeBaseUrl(raw) {
  const v = String(raw ?? '').trim().replace(/\/+$/, '');
  return v || DEFAULT_ANALYTICS_URL;
}

/** URL halaman Streamlit. embed=true menyembunyikan header/footer Streamlit saat dimuat di iframe. */
export function analyticsUrl(base, path, { embed = true } = {}) {
  const root = normalizeBaseUrl(base);
  const p = String(path ?? '').replace(/^\/+/, '');
  return `${root}${p ? `/${p}` : ''}${embed ? '?embed=true' : ''}`;
}

/** Endpoint health Streamlit (dipakai untuk mendeteksi server belum berjalan). */
export function analyticsHealthUrl(base) {
  return `${normalizeBaseUrl(base)}/_stcore/health`;
}

export function findTab(key) {
  return ANALYTICS_TABS.find((t) => t.key === key) || ANALYTICS_TABS[0];
}
