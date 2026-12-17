import React, { useState, useEffect } from 'react';
import { financeService } from '../services/financeService';
import { CardSkeleton, TableSkeleton } from '../components/Skeleton';
import ErrorState from '../components/ErrorState';
import EmptyState from '../components/EmptyState';
import { formatRupiah } from '../utils/currency';
import {
  formatDateIndo,
  formatMonthYearIndo,
  getCurrentMonthString,
} from '../utils/date';
import {
  Printer,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  CalendarCheck,
  Award,
  Layers,
  AlertCircle,
  AlertTriangle,
  PackageX,
} from 'lucide-react';

function ChangeBadge({ change, invertTone = false }) {
  if (!change) return null;
  const { percent, direction } = change;

  if (direction === 'flat' || percent === 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-500">
        <Minus className="w-3 h-3" />
        <span>0% vs bln lalu</span>
      </span>
    );
  }

  const isUp = direction === 'up';
  const positiveColor = invertTone
    ? isUp
      ? 'text-amber-700'
      : 'text-emerald-700'
    : isUp
    ? 'text-emerald-700'
    : 'text-red-700';

  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-bold ${positiveColor}`}>
      {isUp ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
      <span>
        {percent === null ? 'Baru' : `${isUp ? '+' : ''}${percent}%`} vs bln lalu
      </span>
    </span>
  );
}

export default function KeuanganRekapBulanan() {
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthString());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadReport = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await financeService.getMonthlyReport({ month: selectedMonth });
      setData(res);
    } catch (err) {
      setError(err.message || 'Gagal memuat data. Periksa koneksi lalu coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [selectedMonth]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
        <TableSkeleton rows={10} cols={5} />
      </div>
    );
  }

  if (error) {
    return <ErrorState message={error} onRetry={loadReport} />;
  }

  const summary = data?.summary || {};
  const changes = summary.changes || {};
  const monthLabel = formatMonthYearIndo(selectedMonth);
  const recordedRows = (data?.dailyRows || []).filter((r) => r.hasNote);
  const hasRecordedDays = recordedRows.length > 0;
  const stockRecaps = Array.isArray(data?.stockRecaps) ? data.stockRecaps : [];

  return (
    <div className="print-root space-y-6 pb-12 print:space-y-0 print:pb-0">
      {/* Print-only Header (Halaman 1) */}
      <div className="hidden print:block border-b-2 border-slate-800 pb-2.5 mb-3.5">
        <h1 className="text-xl font-black text-slate-900">
          ROKKUS Stok - Rekap Bulanan {monthLabel}
        </h1>
        <p className="text-xs text-slate-600">
          Outlet Mardani Raya &bull; Ringkasan Operasional & Estimasi Keuangan
        </p>
      </div>

      {/* Screen Header */}
      <div className="no-print bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Analitik Keuangan
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-800">
            Rekap Bulanan
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Perbandingan performa {monthLabel} terhadap {formatMonthYearIndo(data?.previousMonth)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <form noValidate onSubmit={(e) => e.preventDefault()}>
            <input
              type="month"
              value={selectedMonth}
              max={getCurrentMonthString()}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold bg-slate-50/50 focus:outline-none focus:ring-2 focus:ring-brand-light"
            />
          </form>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-dark hover:bg-brand-darkHover text-white text-xs font-bold shadow-sm transition-all"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Rekap</span>
          </button>
        </div>
      </div>

      {/* 7 Summary Cards (4 + 3 responsive grid) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-2 gap-4 print:gap-2.5 print:mb-3">
        <div className="print-container bg-white rounded-3xl p-5 print:p-3.5 print:rounded-2xl border border-slate-200/80 shadow-sm space-y-1.5">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
            Total Omzet
          </span>
          <p className="text-2xl font-black text-slate-900 tabular-nums">
            {formatRupiah(summary.totalOmzet || 0)}
          </p>
          <ChangeBadge change={changes.omzet} />
        </div>

        <div className="print-container bg-white rounded-3xl p-5 print:p-3.5 print:rounded-2xl border border-slate-200/80 shadow-sm space-y-1.5">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
            Total Pengeluaran
          </span>
          <p className="text-2xl font-black text-red-700 tabular-nums">
            {formatRupiah(summary.totalPengeluaran || 0)}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            Ops {formatRupiah(summary.totalOperasional || 0)} + Bahan {formatRupiah(summary.totalBelanjaTopping || 0)}
          </p>
          <ChangeBadge change={changes.pengeluaran} invertTone />
        </div>

        <div className="print-container bg-white rounded-3xl p-5 print:p-3.5 print:rounded-2xl border border-slate-200/80 shadow-sm space-y-1.5">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
            Estimasi Laba
          </span>
          <p
            className={`text-2xl font-black tabular-nums ${
              (summary.estimasiLaba || 0) >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatRupiah(summary.estimasiLaba || 0)}
          </p>
          <ChangeBadge change={changes.laba} />
        </div>

        <div className="print-container bg-white rounded-3xl p-5 print:p-3.5 print:rounded-2xl border border-slate-200/80 shadow-sm space-y-1.5">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
            Margin
          </span>
          <p className="text-2xl font-black text-brand-dark tabular-nums">
            {(summary.margin || 0).toFixed(1)}%
          </p>
          <ChangeBadge change={changes.margin} />
        </div>

        <div className="print-container bg-white rounded-3xl p-5 print:p-3.5 print:rounded-2xl border border-slate-200/80 shadow-sm space-y-1.5">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
            Roti Terjual
          </span>
          <p className="text-2xl font-black text-slate-900 tabular-nums">
            {summary.rotiTerjual || 0}{' '}
            <span className="text-sm font-bold text-slate-500">pcs</span>
          </p>
          <ChangeBadge change={changes.rotiTerjual} />
        </div>

        <div className="print-container bg-white rounded-3xl p-5 print:p-3.5 print:rounded-2xl border border-slate-200/80 shadow-sm space-y-1.5">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
            Rata-rata per Roti
          </span>
          <p className="text-2xl font-black text-slate-900 tabular-nums">
            {formatRupiah(summary.rataRataPerRoti || 0)}
          </p>
          <ChangeBadge change={changes.rataRataPerRoti} />
        </div>

        <div className="print-container bg-white rounded-3xl p-5 print:p-3.5 print:rounded-2xl border border-slate-200/80 shadow-sm space-y-1.5 sm:col-span-2 print:col-span-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Kelengkapan Pencatatan & Indikator Habis
            </span>
            <CalendarCheck className="w-4 h-4 text-brand-dark" />
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-4 pt-1">
            <div>
              <p className="text-2xl font-black text-slate-900 tabular-nums">
                Hari tercatat {summary.daysRecorded || 0} dari {summary.daysRecordedTotal || data?.daysInMonth || 30}
              </p>
              <ChangeBadge change={changes.daysRecorded} />
            </div>
            <div className="px-3.5 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
              <span className="text-slate-500 block">Indikator Roti Habis</span>
              <span className="font-black text-slate-800 tabular-nums">
                {data?.soldOutDays || 0} hari (Terjual &ge; Pasokan)
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Permanent Notice Banner */}
      <div className="print-container print-avoid-break p-4 print:p-3 print:mb-3.5 rounded-2xl bg-amber-50/80 border border-amber-200 text-amber-900 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600 mt-0.5" />
        <p className="text-xs sm:text-sm print:text-[11px] font-medium leading-relaxed">
          Total pengeluaran menggabungkan pengeluaran operasional dari Catatan Harian dan biaya pembelian bahan dari Stok Topping. Belum termasuk biaya tetap seperti sewa, gaji, dan lainnya. Bukan laporan keuangan resmi.
        </p>
      </div>

      {/* Empty State if no notes at all in month */}
      {!hasRecordedDays ? (
        <EmptyState
          title={`Belum ada catatan pada ${monthLabel}`}
          description="Belum ada Catatan Harian yang diisi pada bulan ini sehingga rincian bulanan belum tersedia."
        />
      ) : (
        <>
          {/* Halaman 1 (Bagian Bawah): Top 5 Menu Terjual & Pengeluaran per Kategori */}
          <div className="grid grid-cols-1 lg:grid-cols-2 print:grid-cols-2 gap-5 print:gap-3 print:mb-0">
            {/* Top 5 Menu Terjual */}
            <div className="print-container print-avoid-break bg-white rounded-3xl p-6 print:p-3.5 print:rounded-2xl border border-slate-200/80 shadow-sm space-y-4 print:space-y-2.5">
              <div className="flex items-center gap-2">
                <Award className="w-5 h-5 text-brand-accent shrink-0" />
                <div>
                  <h3 className="text-base print:text-sm font-bold text-slate-800">
                    Top 5 Menu Terjual (Barang Keluar)
                  </h3>
                  <p className="text-xs print:text-[10px] text-slate-500">
                    Menu paling diminati pada bulan {monthLabel}
                  </p>
                </div>
              </div>
              {(data?.topMenus || []).length === 0 ? (
                <p className="text-xs text-slate-400 italic">Belum ada data transaksi Barang Keluar.</p>
              ) : (
                <div className="space-y-2.5 print:space-y-1.5">
                  {data.topMenus.map((m, idx) => (
                    <div
                      key={m.menuItemId}
                      className="flex items-center justify-between px-3.5 py-2.5 print:px-2.5 print:py-1.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs print:text-[10px]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 print:w-5 print:h-5 rounded-full bg-brand-dark text-white font-bold flex items-center justify-center text-[11px] print:text-[10px] shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <span className="font-bold text-slate-800 block leading-tight">{m.name}</span>
                          <span className="text-[11px] print:text-[9px] text-slate-400">{m.category}</span>
                        </div>
                      </div>
                      <span className="font-black text-slate-900 tabular-nums shrink-0">
                        {m.pcsSold} pcs
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Pengeluaran per Kategori */}
            <div className="print-container print-avoid-break bg-white rounded-3xl p-6 print:p-3.5 print:rounded-2xl border border-slate-200/80 shadow-sm space-y-4 print:space-y-2.5">
              <div>
                <h3 className="text-base print:text-sm font-bold text-slate-800">
                  Pengeluaran per Kategori
                </h3>
                <p className="text-xs print:text-[10px] text-slate-500">
                  Distribusi biaya operasional tercatat bulan {monthLabel}
                </p>
              </div>
              <div className="print-table-wrapper overflow-x-auto print:overflow-visible rounded-2xl border border-slate-100">
                <table className="w-full text-left text-xs border-collapse print:min-w-0 print:w-full print:text-[10px]">
                  <thead>
                    <tr className="bg-brand-creamLight border-b border-slate-100 text-slate-600 font-bold uppercase print:text-[9px]">
                      <th className="py-2.5 px-3.5 print:py-1.5 print:px-2">Kategori</th>
                      <th className="py-2.5 px-3.5 print:py-1.5 print:px-2 text-right">Nominal</th>
                      <th className="py-2.5 px-3.5 print:py-1.5 print:px-2 text-right">%</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data?.expensesByCategory || []).map((cat) => (
                      <tr key={cat.kategori}>
                        <td className="py-2.5 px-3.5 print:py-1.5 print:px-2 font-semibold text-slate-800">
                          {cat.kategori}
                        </td>
                        <td className="py-2.5 px-3.5 print:py-1.5 print:px-2 text-right font-bold text-slate-900 tabular-nums">
                          {formatRupiah(cat.nominal)}
                        </td>
                        <td className="py-2.5 px-3.5 print:py-1.5 print:px-2 text-right text-slate-500 font-semibold tabular-nums">
                          {cat.percentage.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Halaman 2: Khusus Rincian Harian Utuh */}
          <div className="print-table-card print-page-break print:mb-0 bg-white rounded-3xl p-6 sm:p-8 print:p-4 print:rounded-2xl border border-slate-200/80 shadow-sm space-y-4 print:space-y-2.5">
            <div>
              <h2 className="text-xl print:text-base font-bold text-slate-800">
                Rincian Harian ({monthLabel})
              </h2>
              <p className="text-xs print:text-[10px] text-slate-500">
                Hari tanpa catatan ditandai secara jelas dan dikecualikan dari perhitungan rata-rata.
              </p>
            </div>

            <div className="print-table-wrapper overflow-x-auto print:overflow-visible rounded-2xl border border-slate-100">
              <table className="w-full text-left text-xs sm:text-sm border-collapse print:min-w-0 print:w-full print:text-[10px] print:leading-tight">
                <thead>
                  <tr className="bg-brand-creamLight border-b border-slate-100 text-slate-600 font-bold text-xs uppercase tracking-wider print:text-[9px] print:leading-tight print:tracking-normal">
                    <th className="py-3 px-4 print:py-1.5 print:px-2">Tanggal</th>
                    <th className="py-3 px-4 print:py-1.5 print:px-2 text-right">Roti Terjual</th>
                    <th className="py-3 px-4 print:py-1.5 print:px-2 text-right">Omzet</th>
                    <th className="py-3 px-4 print:py-1.5 print:px-2 text-right">Pengeluaran</th>
                    <th className="py-3 px-4 print:py-1.5 print:px-2 text-right">Estimasi Laba</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data?.dailyRows || []).map((row) => {
                    if (!row.hasNote) {
                      return (
                        <tr key={row.date} className="bg-amber-50/50 text-amber-900">
                          <td className="py-2.5 px-4 print:py-1.5 print:px-2 print:text-[10px] print:leading-tight font-semibold whitespace-nowrap">
                            {formatDateIndo(row.date)}
                          </td>
                          <td colSpan={4} className="py-2.5 px-4 print:py-1.5 print:px-2 text-xs print:text-[10px] print:leading-tight italic">
                            <span className="inline-flex items-center gap-1.5 font-semibold">
                              <AlertCircle className="w-3.5 h-3.5 print:w-3 print:h-3 text-amber-600 shrink-0" />
                              Belum ada catatan (dikecualikan dari rata-rata)
                            </span>
                          </td>
                        </tr>
                      );
                    }
                    return (
                      <tr key={row.date} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-4 print:py-1.5 print:px-2 print:text-[10px] print:leading-tight font-semibold text-slate-800 whitespace-nowrap">
                          {formatDateIndo(row.date)}
                        </td>
                        <td className="py-2.5 px-4 print:py-1.5 print:px-2 print:text-[10px] print:leading-tight text-right font-bold text-slate-800 tabular-nums">
                          {row.rotiTerjual} pcs
                        </td>
                        <td className="py-2.5 px-4 print:py-1.5 print:px-2 print:text-[10px] print:leading-tight text-right font-bold text-slate-900 tabular-nums">
                          {formatRupiah(row.omzet)}
                        </td>
                        <td className="py-2.5 px-4 print:py-1.5 print:px-2 print:text-[10px] print:leading-tight text-right font-semibold text-red-700 tabular-nums">
                          {formatRupiah(row.pengeluaran)}
                        </td>
                        <td
                          className={`py-2.5 px-4 print:py-1.5 print:px-2 print:text-[10px] print:leading-tight text-right font-black tabular-nums ${
                            row.estimasiLaba >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {formatRupiah(row.estimasiLaba)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-brand-creamLight border-t-2 border-slate-200 font-black text-slate-900">
                    <td className="py-3 px-4 print:py-1.5 print:px-2 print:text-[10px] print:leading-tight">
                      Total ({recordedRows.length} hari tercatat)
                    </td>
                    <td className="py-3 px-4 print:py-1.5 print:px-2 print:text-[10px] print:leading-tight text-right tabular-nums">
                      {summary.rotiTerjual || 0} pcs
                    </td>
                    <td className="py-3 px-4 print:py-1.5 print:px-2 print:text-[10px] print:leading-tight text-right tabular-nums">
                      {formatRupiah(summary.totalOmzet || 0)}
                    </td>
                    <td className="py-3 px-4 print:py-1.5 print:px-2 print:text-[10px] print:leading-tight text-right text-red-700 tabular-nums">
                      {formatRupiah(summary.totalPengeluaran || 0)}
                    </td>
                    <td
                      className={`py-3 px-4 print:py-1.5 print:px-2 print:text-[10px] print:leading-tight text-right tabular-nums ${
                        (summary.estimasiLaba || 0) >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatRupiah(summary.estimasiLaba || 0)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Halaman 3: Bahan Baku, Item Kosong & Rekap Stok & Analisis Bahan Baku */}
      {(hasRecordedDays || stockRecaps.length > 0) && (
        <section className="print-page-break space-y-6 print:space-y-0">
          {hasRecordedDays && (
            <div className="grid grid-cols-1 lg:grid-cols-2 print:grid-cols-2 gap-5 print:gap-3 print:mb-4">
              {/* Pemakaian Bahan Terhitung */}
              <div className="print-container print-avoid-break bg-white rounded-3xl p-6 print:p-3.5 print:rounded-2xl border border-slate-200/80 shadow-sm space-y-4 print:space-y-2.5">
                <div className="flex items-center gap-2">
                  <Layers className="w-5 h-5 text-brand-dark shrink-0" />
                  <div>
                    <h3 className="text-base print:text-sm font-bold text-slate-800">
                      Pemakaian Bahan Terhitung per Bahan
                    </h3>
                    <p className="text-xs print:text-[10px] text-slate-500">
                      Akumulasi selisih harian: jumlah(Dari - Sisa)
                    </p>
                  </div>
                </div>
                {(data?.countableUsage || []).length === 0 ? (
                  <p className="text-xs text-slate-400 italic">
                    Belum ada catatan pemakaian bahan terhitung.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-2.5 print:gap-2">
                    {data.countableUsage.map((u) => (
                      <div
                        key={u.nama}
                        className="flex items-center justify-between px-3.5 py-2.5 print:px-2.5 print:py-1.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs print:text-[10px]"
                      >
                        <span className="font-bold text-slate-800">{u.nama}</span>
                        <span className="font-black text-brand-dark tabular-nums">
                          {u.totalTerpakai} unit
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Barang Kosong Tersering */}
              <div className="print-container print-avoid-break bg-white rounded-3xl p-6 print:p-3.5 print:rounded-2xl border border-slate-200/80 shadow-sm space-y-4 print:space-y-2.5">
                <div className="flex items-center gap-2">
                  <PackageX className="w-5 h-5 text-red-600 shrink-0" />
                  <div>
                    <h3 className="text-base print:text-sm font-bold text-slate-800">
                      Item Paling Sering Kosong
                    </h3>
                    <p className="text-xs print:text-[10px] text-slate-500">
                      Frekuensi kemunculan di kolom Barang Kosong bulan {monthLabel}
                    </p>
                  </div>
                </div>
                {(data?.frequentEmptyItems || []).length === 0 ? (
                  <p className="text-xs text-slate-400 italic">
                    Tidak ada barang kosong yang tercatat bulan ini.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2 print:gap-1.5">
                    {data.frequentEmptyItems.map((item) => (
                      <span
                        key={item.nama}
                        className="inline-flex items-center gap-2 px-3 py-1.5 print:px-2.5 print:py-1 rounded-full text-xs print:text-[10px] font-bold bg-red-50 text-red-800 border border-red-200"
                      >
                        <span>{item.nama}</span>
                        <span className="px-1.5 py-0.5 rounded-full bg-white text-red-700 text-[10px] print:text-[9px] tabular-nums">
                          {item.count}x
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Rekap Stok & Analisis Bahan Baku Bulanan (monthly_stock_recaps) */}
          {stockRecaps.length > 0 && (
            <div className="print-table-card print-avoid-break bg-white rounded-3xl p-6 sm:p-8 print:p-0 print:rounded-2xl border border-slate-200/80 shadow-sm space-y-4 print:space-y-0">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 print:flex print:flex-row print:items-center print:justify-between print:gap-3 print:p-4 print:pb-3">
                <div className="min-w-0">
                  <h2 className="text-xl print:text-base font-bold text-slate-800">
                    Rekap Stok & Analisis Bahan Baku ({monthLabel})
                  </h2>
                  <p className="text-xs print:text-[10px] text-slate-500">
                    Data rekapitulasi stok bahan baku terintegrasi dari analisis Data Science ({stockRecaps.length} item).
                  </p>
                </div>
                <span className="text-[11px] print:text-[10px] font-bold px-3 py-1 rounded-full bg-brand-cream text-brand-dark self-start sm:self-auto print:self-auto print:shrink-0 print:whitespace-nowrap">
                  Basis: {stockRecaps[0]?.tipeData === 'AKTUAL' ? 'Aktual UMKM' : 'Dataset Historis'}
                </span>
              </div>

              <div className="print:px-4 print:pb-4">
                <div className="print-table-wrapper overflow-x-auto print:overflow-visible rounded-2xl border border-slate-100">
                  <table className="w-full text-left text-xs sm:text-sm border-collapse print:min-w-0 print:w-full print:table-fixed print:text-[10px]">
                    <thead>
                      <tr className="bg-brand-creamLight border-b border-slate-100 text-slate-600 font-bold text-xs uppercase tracking-wider print:text-[9px] print:leading-tight print:whitespace-normal print:tracking-normal">
                        <th className="py-3 px-4 print:px-2 print:py-2 print:w-[26%]">Bahan Baku</th>
                        <th className="py-3 px-4 text-right print:px-2 print:py-2 print:w-[8%]">Stok Awal</th>
                        <th className="py-3 px-4 text-right print:px-2 print:py-2 print:w-[8%]">Masuk</th>
                        <th className="py-3 px-4 text-right print:px-2 print:py-2 print:w-[8%]">Keluar</th>
                        <th className="py-3 px-4 text-right print:px-2 print:py-2 print:w-[8%]">Stok Akhir</th>
                        <th className="py-3 px-4 text-right print:px-2 print:py-2 print:w-[11%]">Min / Buffer</th>
                        <th className="py-3 px-4 print:px-2 print:py-2 print:w-[31%] print:text-center">Status Analisis</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {stockRecaps.map((rec) => {
                        const fmtVal = (v) =>
                          v !== null && v !== undefined
                            ? `${Number(Number(v).toFixed(2))} ${rec.satuan}`
                            : '-';
                        const rawStatus = rec.statusAnalisis || rec.statusStok || '-';
                        const humanStatus = rawStatus.replace(/_/g, ' ');
                        return (
                          <tr key={`${rec.periodeBulan}-${rec.kodeBahanBaku}`} className="hover:bg-slate-50/80">
                            <td className="py-2.5 px-4 font-bold text-slate-900 print:px-2 print:py-2.5 print:align-middle print:break-words">
                              <div className="print:leading-snug print:whitespace-normal">
                                {rec.namaBahanBaku}
                              </div>
                              {rec.catatan && (
                                <p className="print-unclamp text-[11px] font-normal text-slate-400 line-clamp-1 mt-0.5 print:whitespace-normal print:overflow-visible print:text-clip print:text-[9px] print:leading-snug print:mt-0.5 print:text-slate-600">
                                  {rec.catatan}
                                </p>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold text-slate-700 tabular-nums whitespace-nowrap print:px-2 print:py-2.5 print:whitespace-normal print:break-words print:align-middle">
                              {fmtVal(rec.stokAwal)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap print:px-2 print:py-2.5 print:whitespace-normal print:break-words print:align-middle">
                              {fmtVal(rec.totalMasuk)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold text-amber-700 tabular-nums whitespace-nowrap print:px-2 print:py-2.5 print:whitespace-normal print:break-words print:align-middle">
                              {fmtVal(rec.totalKeluar)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-black text-slate-900 tabular-nums whitespace-nowrap print:px-2 print:py-2.5 print:whitespace-normal print:break-words print:align-middle">
                              {fmtVal(rec.stokAkhir)}
                            </td>
                            <td className="py-2.5 px-4 text-right text-slate-600 tabular-nums whitespace-nowrap print:px-2 print:py-2.5 print:whitespace-normal print:break-words print:align-middle">
                              {rec.stokMinimum !== null && rec.stokMinimum !== undefined
                                ? `Min ${Number(Number(rec.stokMinimum).toFixed(2))} ${rec.satuan}`
                                : rec.cadangan !== null && rec.cadangan !== undefined
                                ? `+${Number(Number(rec.cadangan).toFixed(2))} ${rec.satuan}`
                                : '-'}
                            </td>
                            <td className="py-2.5 px-4 whitespace-nowrap print:px-2 print:py-2.5 print:whitespace-normal print:align-middle print:text-center">
                              <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 print:inline-flex print:items-center print:justify-center print:max-w-full print:whitespace-normal print:break-words print:text-center print:leading-snug print:text-[9px] print:px-2 print:py-1">
                                {humanStatus}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
