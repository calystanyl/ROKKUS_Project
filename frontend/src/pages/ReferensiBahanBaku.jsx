import React, { useEffect, useMemo, useState } from 'react';
import { Search, ExternalLink, Database, AlertTriangle, RefreshCw } from 'lucide-react';
import { materialReferenceService } from '../services/materialReferenceService';

const MATERIALS = [
  ['BB001', 'Roti Kukus Hijau (Polos)'],
  ['BB002', 'Selai Lotus Biscoff'],
  ['BB003', 'Selai Coklat / Coklat Crunchy'],
  ['BB004', 'Selai Nutella'],
  ['BB005', 'Coklat SilverQueen'],
  ['BB006', 'Selai Ovomaltine'],
  ['BB007', 'Selai Srikaya'],
  ['BB008', 'Selai Strawberry'],
  ['BB009', 'Selai Blueberry'],
  ['BB010', 'Selai Tiramisu'],
  ['BB011', 'Selai Greentea'],
  ['BB012', 'Selai Kacang (Peanut Butter)'],
  ['BB013', 'Telur Ayam'],
  ['BB014', 'Sosis'],
  ['BB015', 'Smoked Beef / Daging Sapi'],
  ['BB016', 'Saus Mayones'],
  ['BB017', 'Keju Cheddar Parut'],
  ['BB018', 'Keju Slice'],
];

const STATUS_LABELS = [
  'KANDIDAT REFERENSI - BELUM FINAL',
  'PERLU VERIFIKASI FORMAT',
  'KANDIDAT PARSIAL',
  'BELUM TERVERIFIKASI',
];

function statusStyle(status) {
  if (status === 'KANDIDAT REFERENSI - BELUM FINAL') return 'bg-blue-50 text-blue-700';
  if (status === 'PERLU VERIFIKASI FORMAT') return 'bg-amber-50 text-amber-800';
  return 'bg-slate-100 text-slate-700';
}

export default function ReferensiBahanBaku() {
  const [rows, setRows] = useState([]);
  const [materialId, setMaterialId] = useState('');
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await materialReferenceService.getReferences({ materialId, status, q: query });
      setRows(data);
    } catch (err) {
      setError(err.message || 'Gagal memuat referensi bahan baku.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [materialId, status, query]);

  const candidateCount = useMemo(
    () => rows.filter((row) => row.decision_status === 'KANDIDAT REFERENSI - BELUM FINAL').length,
    [rows]
  );

  return (
    <div className="space-y-6 pb-10">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="rounded-2xl bg-emerald-50 p-3 text-emerald-700"><Database className="h-6 w-6" /></div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Data Science · Referensi Publik</p>
            <h1 className="mt-1 text-2xl font-extrabold text-slate-800">Referensi Bahan Baku</h1>
            <p className="mt-1 max-w-3xl text-sm text-slate-500">
              Katalog kandidat produk publik untuk mencocokkan nama bahan baku, merek, varian, barcode, dan sumber.
            </p>
          </div>
        </div>
        <div className="mt-5 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            Data ini hanya referensi kandidat. Merek atau produk yang tercantum belum membuktikan bahwa produk tersebut digunakan oleh ROKKUS. Data ini tidak menggantikan angka stok maupun transaksi. BB001 (Roti Kukus Hijau Polos) belum memiliki kandidat aktif yang cocok; record yang tidak cocok dipisahkan dari katalog ini.
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Kandidat ditampilkan</p>
          <p className="mt-1 text-2xl font-bold text-slate-800">{rows.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Kandidat utama dalam hasil</p>
          <p className="mt-1 text-2xl font-bold text-slate-800">{candidateCount}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Jenis bahan baku</p>
          <p className="mt-1 text-2xl font-bold text-slate-800">18</p>
        </div>
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-3 md:grid-cols-[1.5fr_1fr_1fr_auto]">
          <label className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari bahan, produk, merek, barcode..." className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-emerald-200" />
          </label>
          <select value={materialId} onChange={(e) => setMaterialId(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm">
            <option value="">Semua bahan baku</option>
            {MATERIALS.map(([id, name]) => <option key={id} value={id}>{id} · {name}</option>)}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm">
            <option value="">Semua status kandidat</option>
            {STATUS_LABELS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button onClick={load} className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"><RefreshCw className="h-4 w-4" /> Muat ulang</button>
        </div>

        {error && <div className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        {loading ? <p className="py-10 text-center text-sm text-slate-500">Memuat referensi...</p> : (
          <div className="mt-5 overflow-x-auto rounded-2xl border border-slate-100">
            <table className="w-full min-w-[1050px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">ID bahan</th>
                  <th className="px-4 py-3">Nama bahan ROKKUS</th>
                  <th className="px-4 py-3">Produk publik</th>
                  <th className="px-4 py-3">Merek</th>
                  <th className="px-4 py-3">Barcode</th>
                  <th className="px-4 py-3">Sumber</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Tautan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={`${row.material_id}-${row.reference_no}`} className="align-top hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-700">{row.material_id}</td>
                    <td className="max-w-[210px] px-4 py-3">{row.material_name}</td>
                    <td className="max-w-[230px] px-4 py-3 font-medium text-slate-800">{row.public_product_name}</td>
                    <td className="max-w-[180px] px-4 py-3">{row.brand || 'Belum tersedia'}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">{row.barcode || '-'}</td>
                    <td className="px-4 py-3">{row.source_dataset}</td>
                    <td className="px-4 py-3"><span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold ${statusStyle(row.decision_status)}`}>{row.decision_status}</span></td>
                    <td className="px-4 py-3">{row.product_url ? <a href={row.product_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-emerald-700 hover:underline">Buka <ExternalLink className="h-3 w-3" /></a> : '-'}</td>
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan="8" className="px-4 py-10 text-center text-slate-500">Tidak ada kandidat yang cocok dengan filter.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-slate-400">Sumber: gabungan referensi publik yang tercatat pada dataset Data Science ROKKUS. Status penggunaan aktual tetap perlu dikonfirmasi oleh UMKM.</p>
      </div>
    </div>
  );
}
