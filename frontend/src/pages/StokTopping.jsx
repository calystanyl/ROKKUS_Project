import React, { useState, useEffect, useMemo } from 'react';
import {
  toppingService,
  convertUnit,
  getCompatibleUnits,
  isCompatibleToppingUnit,
  isPackageUnit,
  isWeightUnit,
} from '../services/toppingService';
import { useAuth } from '../context/AuthContext';
import { dailyNoteService } from '../services/dailyNoteService';
import { useToast } from '../components/Toast';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import { TableSkeleton } from '../components/Skeleton';
import ErrorState from '../components/ErrorState';
import EmptyState from '../components/EmptyState';
import { calculateAverageRepurchaseDays } from '../utils/calculations';
import { formatDateIndo, formatDaysAgo, getTodayDateString } from '../utils/date';
import {
  TOPPING_STATUS,
  TOPPING_UNITS,
  FEATURES,
  COUNTABLE_INGREDIENT_PRESETS,
} from '../config/constants';
import {
  Plus,
  Search,
  Info,
  Calendar,
  AlertCircle,
  ShoppingBag,
  Layers,
  Send,
  Loader2,
} from 'lucide-react';

// Menyamakan format penulisan label status manual tanpa menghitung stok otomatis
const formatManualStatus = (rawStatus) => {
  const val = (rawStatus || '').toString().trim().toLowerCase();
  if (val === 'hampir habis' || val === 'menipis') return TOPPING_STATUS.HAMPIR_HABIS;
  if (val === 'habis') return TOPPING_STATUS.HABIS;
  if (val === 'aman') return TOPPING_STATUS.AMAN;
  return rawStatus || TOPPING_STATUS.AMAN;
};

// Pewarnaan ringkas untuk dropdown status manual
const getStatusSelectStyle = (status) => {
  const current = formatManualStatus(status);
  if (current === TOPPING_STATUS.AMAN) {
    return 'bg-emerald-50/80 text-emerald-700 border-emerald-200 hover:bg-emerald-100/60 focus:ring-emerald-400';
  }
  if (current === TOPPING_STATUS.HAMPIR_HABIS) {
    return 'bg-amber-50/80 text-amber-800 border-amber-300 hover:bg-amber-100/60 focus:ring-amber-400';
  }
  if (current === TOPPING_STATUS.HABIS) {
    return 'bg-red-50/80 text-red-700 border-red-200 hover:bg-red-100/60 focus:ring-red-400';
  }
  return 'bg-white text-slate-700 border-slate-200 focus:ring-brand-light';
};

export default function StokTopping() {
  const [toppings, setToppings] = useState([]);
  const [latestNote, setLatestNote] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Search & Status Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('Semua');

  // Add New Topping Modal State (Pemilik Only)
  const [isAddToppingModalOpen, setIsAddToppingModalOpen] = useState(false);
  const [newToppingForm, setNewToppingForm] = useState({
    name: '',
    unit: 'kg',
    status: TOPPING_STATUS.AMAN,
  });
  const [addToppingError, setAddToppingError] = useState('');
  const [isSavingNewTopping, setIsSavingNewTopping] = useState(false);

  // Purchase Modal State (Pemilik Only)
  const [isPurchaseModalOpen, setIsPurchaseModalOpen] = useState(false);
  const [purchaseForm, setPurchaseForm] = useState({
    toppingId: '',
    date: getTodayDateString(),
    qty: '',
    unit: 'gram',
    hargaBeli: '',
  });
  const [purchaseError, setPurchaseError] = useState('');
  const [isSavingPurchase, setIsSavingPurchase] = useState(false);

  // Status Change State (Pemilik Only)
  const [updatingStatusId, setUpdatingStatusId] = useState(null);

  // Kirim Rekap Telegram State (Pemilik & Manajer)
  const [isSendingTelegram, setIsSendingTelegram] = useState(false);

  const { isPemilik, user } = useAuth();
  const { addToast } = useToast();
  const todayStr = getTodayDateString();

  const loadToppings = async () => {
    try {
      setLoading(true);
      setError(null);
      const [data, noteStatusRes] = await Promise.all([
        toppingService.getToppings(),
        FEATURES.FINANCE ? dailyNoteService.getStatus() : Promise.resolve(null),
      ]);
      const formattedData = (Array.isArray(data) ? data : []).map((item) => ({
        ...item,
        status: formatManualStatus(item.status),
      }));
      setToppings(formattedData);
      setLatestNote(noteStatusRes?.latestNote || null);
      if (formattedData.length > 0 && !purchaseForm.toppingId) {
        setPurchaseForm((prev) => ({ ...prev, toppingId: formattedData[0].id }));
      }
    } catch (err) {
      setError(err.message || 'Gagal memuat data. Periksa koneksi lalu coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadToppings();
  }, []);

  // Tampilkan seluruh item berkategori 'topping' pada tabel utama (termasuk Telur Ayam, Sosis, Keju Slice, dan item baru)
  const filteredToppings = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return toppings.filter((top) => {
      const matchSearch = (top.name || '').toLowerCase().includes(q);
      const itemStatus = formatManualStatus(top.status);
      const matchStatus =
        statusFilter === 'Semua' ? true : itemStatus === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [toppings, searchQuery, statusFilter]);

  // Status counters dihitung dari seluruh item topping di tabel utama
  const statusCounts = useMemo(() => {
    return {
      Semua: toppings.length,
      [TOPPING_STATUS.AMAN]: toppings.filter(
        (t) => formatManualStatus(t.status) === TOPPING_STATUS.AMAN
      ).length,
      [TOPPING_STATUS.HAMPIR_HABIS]: toppings.filter(
        (t) => formatManualStatus(t.status) === TOPPING_STATUS.HAMPIR_HABIS
      ).length,
      [TOPPING_STATUS.HABIS]: toppings.filter(
        (t) => formatManualStatus(t.status) === TOPPING_STATUS.HABIS
      ).length,
    };
  }, [toppings]);

  // Perubahan Status Manual oleh Pemilik
  const handleStatusChange = async (toppingId, newStatus) => {
    const previousToppings = [...toppings];
    const targetTopping = toppings.find((t) => t.id === toppingId);

    setToppings((prev) =>
      prev.map((t) =>
        t.id === toppingId ? { ...t, status: newStatus } : t
      )
    );

    try {
      setUpdatingStatusId(toppingId);
      const response = await toppingService.updateToppingStatus(toppingId, newStatus);
      const updatedObj =
        response?.data && typeof response.data === 'object'
          ? response.data
          : response && typeof response === 'object'
          ? response
          : {};

      setToppings((prev) =>
        prev.map((t) =>
          t.id === toppingId
            ? {
                ...t,
                ...updatedObj,
                id: t.id,
                name: updatedObj.name || t.name,
                purchases: updatedObj.purchases ?? t.purchases,
                status: formatManualStatus(updatedObj.status || newStatus),
              }
            : t
        )
      );

      addToast(
        `Status "${targetTopping?.name || 'Topping'}" diubah menjadi ${newStatus}`,
        'success'
      );
    } catch (err) {
      setToppings(previousToppings);
      addToast(err.message || 'Gagal mengubah status topping', 'error');
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const openAddToppingModal = () => {
    setNewToppingForm({
      name: '',
      unit: 'kg',
      status: TOPPING_STATUS.AMAN,
    });
    setAddToppingError('');
    setIsAddToppingModalOpen(true);
  };

  const handleSaveNewTopping = async (e) => {
    e.preventDefault();
    const cleanName = newToppingForm.name.trim();
    if (!cleanName) {
      setAddToppingError('Nama topping wajib diisi');
      return;
    }

    try {
      setIsSavingNewTopping(true);
      const created = await toppingService.createTopping({
        name: cleanName,
        unit: newToppingForm.unit,
        status: newToppingForm.status,
      });
      await loadToppings();
      setPurchaseForm((prev) => ({
        ...prev,
        toppingId: created.id,
        unit: created.unit || newToppingForm.unit,
      }));
      setIsAddToppingModalOpen(false);
      addToast(`Topping "${created.name}" berhasil ditambahkan!`, 'success');
    } catch (err) {
      setAddToppingError(err?.message || 'Gagal menambahkan topping baru.');
    } finally {
      setIsSavingNewTopping(false);
    }
  };

  // Open Catat Pembelian Modal
  const openPurchaseModal = (toppingId = '') => {
    const targetId = toppingId || toppings[0]?.id || '';
    const targetTopping = toppings.find((t) => String(t.id) === String(targetId));
    setPurchaseForm({
      toppingId: targetId,
      date: getTodayDateString(),
      qty: '',
      unit: targetTopping?.unit || 'gram',
      hargaBeli: '',
    });
    setPurchaseError('');
    setIsPurchaseModalOpen(true);
  };

  // Save Purchase (Hanya mencatat riwayat beli tanpa mengubah status manual)
  const handleSavePurchase = async (e) => {
    e.preventDefault();
    const qty = parseFloat(purchaseForm.qty);
    if (isNaN(qty) || qty <= 0) {
      setPurchaseError('Jumlah pembelian harus lebih dari 0');
      return;
    }

    const hargaBeli = parseFloat(purchaseForm.hargaBeli);
    if (isNaN(hargaBeli) || hargaBeli < 0) {
      setPurchaseError('Harga pembelian wajib diisi dan tidak boleh negatif');
      return;
    }

    const selectedTop = toppings.find(
      (t) => String(t.id) === String(purchaseForm.toppingId)
    );
    if (
      selectedTop?.unit &&
      !isCompatibleToppingUnit(purchaseForm.unit, selectedTop.unit)
    ) {
      const packageLabel = isPackageUnit(purchaseForm.unit)
        ? purchaseForm.unit
        : selectedTop.unit;
      setPurchaseError(
        `Item ini dicatat per kemasan (${packageLabel}) sehingga tidak dapat dikonversi otomatis ke kg/gram maupun antar-kemasan. Gunakan satuan '${selectedTop.unit}' untuk mencatat pembelian item ini.`
      );
      return;
    }

    try {
      setIsSavingPurchase(true);
      await toppingService.createToppingPurchase({
        toppingId: purchaseForm.toppingId,
        date: purchaseForm.date,
        qty,
        unit: purchaseForm.unit,
        hargaBeli,
        recordedBy: user?.name || 'Pemilik ROKKUS',
      });

      await loadToppings();

      setIsPurchaseModalOpen(false);
      addToast('Pembelian topping berhasil dicatat!', 'success');
    } catch (err) {
      setPurchaseError(err?.message || 'Transaksi gagal disimpan. Silakan coba lagi.');
    } finally {
      setIsSavingPurchase(false);
    }
  };

  const handleSendTelegramSummary = async () => {
    if (isSendingTelegram) return;
    try {
      setIsSendingTelegram(true);
      const res = await toppingService.sendTelegramStockAlert();
      addToast(
        res?.message || 'Rekap stok kritis berhasil dikirim ke Telegram!',
        'success'
      );
    } catch (err) {
      addToast(
        err?.message || 'Gagal mengirim rekap stok ke Telegram. Periksa konfigurasi bot.',
        'error'
      );
    } finally {
      setIsSendingTelegram(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-16 bg-white rounded-2xl animate-pulse" />
        <TableSkeleton rows={8} cols={5} />
      </div>
    );
  }

  if (error) {
    return <ErrorState message={error} onRetry={loadToppings} />;
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Inventaris Bahan Pelengkap
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-brand-accent/20 text-brand-accent">
              Tambahan
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-800">
            Stok Topping
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Monitoring kondisi persediaan topping, saus, dan bahan pendukung
          </p>
        </div>

        {/* Header CTA: Pemilik (Tambah, Pembelian) + Pemilik & Manajer (Rekap Telegram) */}
        <div className="flex flex-wrap items-center gap-2.5">
          {isPemilik && (
            <>
              <button
                type="button"
                onClick={openAddToppingModal}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white hover:bg-brand-cream text-brand-dark border border-slate-200 rounded-xl text-sm font-bold shadow-2xs transition-all active:scale-95"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Topping</span>
              </button>
              <button
                type="button"
                onClick={() => openPurchaseModal()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-brand-light hover:bg-brand-lightHover text-white rounded-xl text-sm font-bold shadow-sm transition-all active:scale-95"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Catat Pembelian</span>
              </button>
            </>
          )}
          <button
            type="button"
            disabled={isSendingTelegram}
            onClick={handleSendTelegramSummary}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-xl text-sm font-bold shadow-sm transition-all active:scale-95"
          >
            {isSendingTelegram ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>{isSendingTelegram ? 'Mengirim...' : 'Kirim Rekap Telegram'}</span>
          </button>
        </div>
      </div>

      {/* Crucial Business Rule Notice Banner */}
      <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 text-amber-900 flex items-start gap-3 shadow-2xs">
        <Info className="w-5 h-5 shrink-0 text-amber-600 mt-0.5" />
        <div className="text-xs sm:text-sm leading-relaxed">
          <p className="font-bold">Informasi Status Topping:</p>
          <p className="mt-0.5 text-amber-800">
            {FEATURES.FINANCE
              ? 'Bahan Terhitung diperbarui otomatis dari Catatan Harian terbaru. Bahan Non-Hitung tetap diisi status manual oleh pengelola berdasarkan pemeriksaan fisik.'
              : 'Stok topping tidak dihitung otomatis. Status diisi manual oleh pemilik. Informasi estimasi beli ulang dihitung berdasarkan riwayat pembelian sebelumnya.'}
          </p>
        </div>
      </div>

      {/* Section 1: Bahan Terhitung (dari Catatan Harian terakhir) */}
      {FEATURES.FINANCE && (
        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-brand-cream text-brand-dark flex items-center justify-center">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-800">Bahan Terhitung</h2>
                <p className="text-xs text-slate-500">
                  {latestNote
                    ? `Kondisi terakhir dari Catatan Harian tanggal ${formatDateIndo(latestNote.date)}`
                    : 'Belum ada Catatan Harian yang merekam bahan terhitung'}
                </p>
              </div>
            </div>
          </div>

          {(() => {
            const rawRows = latestNote?.stokBahanTerhitung || [];
            const rowByName = new Map(
              rawRows.map((r) => [String(r.nama || '').trim().toLowerCase(), r])
            );
            const orderedRows = [
              ...COUNTABLE_INGREDIENT_PRESETS.map((preset) => {
                const matched = rowByName.get(preset.toLowerCase());
                return matched || { nama: preset, sisa: null, dari: null };
              }),
              ...rawRows.filter(
                (r) =>
                  !COUNTABLE_INGREDIENT_PRESETS.some(
                    (p) => p.toLowerCase() === String(r.nama || '').trim().toLowerCase()
                  )
              ),
            ];

            if (!latestNote) {
              return (
                <EmptyState
                  title="Belum ada data bahan terhitung"
                  description="Data sisa bahan terhitung akan muncul setelah Catatan Harian pertama disimpan."
                />
              );
            }

            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                {orderedRows.map((row) => {
                  const hasValues =
                    row.sisa !== null &&
                    row.dari !== null &&
                    Number(row.dari) > 0;
                  const ratio = hasValues
                    ? Math.min(100, Math.max(0, (Number(row.sisa) / Number(row.dari)) * 100))
                    : 0;
                  const isZero = row.sisa !== null && Number(row.sisa) === 0;
                  const isLow = hasValues && !isZero && ratio <= 30;
                  const barColor = isZero
                    ? 'bg-red-500'
                    : isLow
                    ? 'bg-amber-500'
                    : 'bg-brand-light';

                  return (
                    <div
                      key={row.nama}
                      className={`p-4 rounded-2xl border space-y-2.5 ${
                        isZero
                          ? 'bg-red-50/60 border-red-200'
                          : 'bg-brand-creamLight border-slate-200/80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 text-sm truncate">
                          {row.nama}
                        </span>
                        {isZero && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                            Habis
                          </span>
                        )}
                      </div>

                      <p className="text-xs font-bold text-slate-700 tabular-nums">
                        {row.sisa !== null && row.dari !== null
                          ? `Sisa ${row.sisa} dari ${row.dari}`
                          : 'Belum tercatat'}
                      </p>

                      <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${barColor}`}
                          style={{ width: `${ratio}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* Filter Toolbar: Status tabs & Search (Daftar Seluruh Stok Topping) */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm space-y-4">
        {FEATURES.FINANCE && (
          <div className="pb-2 border-b border-slate-100">
            <h2 className="text-lg font-bold text-slate-800">Daftar Stok Topping & Bahan Baku</h2>
            <p className="text-xs text-slate-500">
              Status ketersediaan manual (Aman / Hampir Habis / Habis) dan riwayat pembelian terakhir seluruh item topping
            </p>
          </div>
        )}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Status Tabs */}
          <div className="inline-flex p-1 bg-brand-cream rounded-2xl gap-1 overflow-x-auto max-w-full">
            {[
              'Semua',
              TOPPING_STATUS.AMAN,
              TOPPING_STATUS.HAMPIR_HABIS,
              TOPPING_STATUS.HABIS,
            ].map((status) => {
              const isActive = statusFilter === status;

              let badgeColor = 'bg-slate-200/70 text-slate-600';
              if (status === TOPPING_STATUS.AMAN) {
                badgeColor = isActive
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-emerald-50 text-emerald-700';
              } else if (status === TOPPING_STATUS.HAMPIR_HABIS) {
                badgeColor = isActive
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-amber-50 text-amber-700';
              } else if (status === TOPPING_STATUS.HABIS) {
                badgeColor = isActive
                  ? 'bg-red-100 text-red-700'
                  : 'bg-red-50 text-red-600';
              } else if (isActive) {
                badgeColor = 'bg-brand-cream text-brand-dark';
              }

              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap flex items-center gap-2 ${
                    isActive
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>{status}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${badgeColor}`}
                  >
                    {statusCounts[status] || 0}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search Box */}
          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama topping..."
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-light text-sm bg-slate-50/50"
            />
          </div>
        </div>

        {/* Toppings Table */}
        {filteredToppings.length === 0 ? (
          <EmptyState
            title="Topping tidak ditemukan"
            description="Tidak ada item topping yang cocok dengan filter atau pencarian."
            action={
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('Semua');
                  setSearchQuery('');
                }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-bold text-slate-700"
              >
                Reset Filter
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-100">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-brand-creamLight border-b border-slate-100 text-slate-600 font-bold text-xs uppercase tracking-wider">
                  <th className="py-3.5 px-4 sm:px-6">Nama Topping</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Terakhir Dibeli</th>
                  <th className="py-3.5 px-4 text-right">Jumlah Terakhir</th>
                  <th className="py-3.5 px-4 text-center">Rata-rata Beli Ulang</th>
                  {isPemilik && (
                    <th className="py-3.5 px-4 sm:px-6 text-center">Aksi Cepat</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredToppings.map((top) => {
                  const currentStatus = formatManualStatus(top.status);
                  const sortedPurchases = Array.isArray(top.purchases)
                    ? [...top.purchases].sort(
                        (a, b) => new Date(b.date) - new Date(a.date)
                      )
                    : [];
                  const lastPurchase = sortedPurchases[0];
                  const avgRepurchase = calculateAverageRepurchaseDays(sortedPurchases);

                  return (
                    <tr
                      key={top.id}
                      className="hover:bg-slate-50/80 transition-colors group"
                    >
                      {/* Nama Topping */}
                      <td className="py-3.5 px-4 sm:px-6 font-bold text-slate-900">
                        {top.name}
                      </td>

                      {/* Status Manual */}
                      <td
                        className="py-3.5 px-4"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isPemilik ? (
                          <div className="inline-flex items-center gap-1.5">
                            <select
                              value={currentStatus}
                              disabled={updatingStatusId === top.id}
                              onChange={(e) =>
                                handleStatusChange(top.id, e.target.value)
                              }
                              className={`w-[124px] text-xs font-semibold px-2.5 py-1 rounded-xl border transition-colors focus:outline-none focus:ring-1 cursor-pointer disabled:opacity-60 ${getStatusSelectStyle(
                                currentStatus
                              )}`}
                            >
                              <option
                                value={TOPPING_STATUS.AMAN}
                                className="bg-white text-emerald-700 font-semibold"
                              >
                                Aman
                              </option>
                              <option
                                value={TOPPING_STATUS.HAMPIR_HABIS}
                                className="bg-white text-amber-800 font-semibold"
                              >
                                Hampir Habis
                              </option>
                              <option
                                value={TOPPING_STATUS.HABIS}
                                className="bg-white text-red-700 font-semibold"
                              >
                                Habis
                              </option>
                            </select>

                            {updatingStatusId === top.id && (
                              <span className="w-3.5 h-3.5 border-2 border-slate-300 border-t-brand-dark rounded-full animate-spin" />
                            )}
                          </div>
                        ) : (
                          <StatusBadge status={currentStatus} size="sm" />
                        )}
                      </td>

                      {/* Terakhir Dibeli */}
                      <td className="py-3.5 px-4 text-slate-700">
                        {lastPurchase ? (
                          <div>
                            <span className="font-semibold block text-xs sm:text-sm">
                              {formatDateIndo(lastPurchase.date)}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {formatDaysAgo(lastPurchase.date)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>

                      {/* Jumlah Pembelian Terakhir */}
                      <td className="py-3.5 px-4 text-right font-bold text-slate-800 tabular-nums">
                        {lastPurchase ? (
                          <div>
                            <div>
                              {Number(lastPurchase.qty ?? 0)}{' '}
                              <span className="text-xs font-normal text-slate-500">
                                {lastPurchase.unit}
                              </span>
                            </div>
                            {lastPurchase.hargaBeli !== null &&
                              lastPurchase.hargaBeli !== undefined && (
                                <div className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                                  Rp {new Intl.NumberFormat('id-ID').format(lastPurchase.hargaBeli)}
                                </div>
                              )}
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>

                      {/* Rata-rata Beli Ulang */}
                      <td className="py-3.5 px-4 text-center">
                        <span className="inline-block px-2.5 py-0.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-700">
                          {sortedPurchases.length < 2 ? '-' : avgRepurchase}
                        </span>
                      </td>

                      {/* Pemilik Aksi Tambah Pembelian Khusus */}
                      {isPemilik && (
                        <td className="py-3.5 px-4 sm:px-6 text-center">
                          <button
                            type="button"
                            onClick={() => openPurchaseModal(top.id)}
                            className="px-2.5 py-1 text-xs font-semibold text-brand-dark hover:bg-brand-cream rounded-lg transition-colors border border-transparent hover:border-brand-accent/20"
                          >
                            + Beli Lagi
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Tambah Topping Baru (Pemilik Only) */}
      {isPemilik && (
        <Modal
          isOpen={isAddToppingModalOpen}
          onClose={() => setIsAddToppingModalOpen(false)}
          title="Tambah Item Topping Baru"
          icon={Layers}
        >
          <form onSubmit={handleSaveNewTopping} className="space-y-4">
            {addToppingError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                <span>{addToppingError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Nama Topping / Bahan <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={newToppingForm.name}
                onChange={(e) => {
                  setNewToppingForm({ ...newToppingForm, name: e.target.value });
                  if (addToppingError) setAddToppingError('');
                }}
                placeholder="Contoh: Telur, Selai Pistachio"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-light text-sm font-medium"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Satuan Dasar
                </label>
                <select
                  value={newToppingForm.unit}
                  onChange={(e) =>
                    setNewToppingForm({ ...newToppingForm, unit: e.target.value })
                  }
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-light text-sm font-medium bg-white"
                >
                  {TOPPING_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Status Awal
                </label>
                <select
                  value={newToppingForm.status}
                  onChange={(e) =>
                    setNewToppingForm({ ...newToppingForm, status: e.target.value })
                  }
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-light text-sm font-medium bg-white"
                >
                  <option value={TOPPING_STATUS.AMAN}>Aman</option>
                  <option value={TOPPING_STATUS.HAMPIR_HABIS}>Hampir Habis</option>
                  <option value={TOPPING_STATUS.HABIS}>Habis</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsAddToppingModalOpen(false)}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSavingNewTopping}
                className="px-5 py-2 rounded-xl bg-brand-light hover:bg-brand-lightHover disabled:opacity-50 text-white text-sm font-bold flex items-center gap-2"
              >
                {isSavingNewTopping && (
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                )}
                <span>Simpan Topping</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal: Catat Pembelian Topping (Pemilik Only) */}
      {isPemilik && (
        <Modal
          isOpen={isPurchaseModalOpen}
          onClose={() => setIsPurchaseModalOpen(false)}
          title="Catat Pembelian Topping"
          icon={ShoppingBag}
        >
          <form onSubmit={handleSavePurchase} className="space-y-4">
            {purchaseError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                <span>{purchaseError}</span>
              </div>
            )}

            {/* Pilihan Topping */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                  Nama Topping
                </label>
                {(() => {
                  const selectedTop = toppings.find(
                    (t) => String(t.id) === String(purchaseForm.toppingId)
                  );
                  return selectedTop ? (
                    <span className="text-[11px] font-semibold text-slate-500">
                      Stok dasar:{' '}
                      <strong className="text-brand-dark">{selectedTop.unit}</strong>
                    </span>
                  ) : null;
                })()}
              </div>
              <select
                value={purchaseForm.toppingId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  const nextTop = toppings.find((t) => String(t.id) === String(nextId));
                  setPurchaseForm({
                    ...purchaseForm,
                    toppingId: nextId,
                    unit: nextTop?.unit || purchaseForm.unit,
                  });
                  if (purchaseError) setPurchaseError('');
                }}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-light text-sm font-medium bg-white"
                required
              >
                {toppings.map((top) => (
                  <option key={top.id} value={top.id}>
                    {top.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Tanggal Beli */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>Tanggal Pembelian</span>
              </label>
              <input
                type="date"
                value={purchaseForm.date}
                max={todayStr}
                onChange={(e) =>
                  setPurchaseForm({ ...purchaseForm, date: e.target.value })
                }
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-light text-sm bg-slate-50/50"
                required
              />
            </div>

            {/* Jumlah & Satuan */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Jumlah <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.1"
                  value={purchaseForm.qty}
                  onChange={(e) => {
                    setPurchaseForm({ ...purchaseForm, qty: e.target.value });
                    if (purchaseError) setPurchaseError('');
                  }}
                  placeholder="Contoh: 5"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-light text-sm font-bold"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Satuan
                </label>
                <select
                  value={purchaseForm.unit}
                  onChange={(e) => {
                    setPurchaseForm({ ...purchaseForm, unit: e.target.value });
                    if (purchaseError) setPurchaseError('');
                  }}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-light text-sm font-medium bg-white"
                >
                  {getCompatibleUnits().map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {(() => {
              const selectedTop = toppings.find(
                (t) => String(t.id) === String(purchaseForm.toppingId)
              );
              const baseUnit = selectedTop?.unit;
              const selectedUnit = purchaseForm.unit;
              if (!baseUnit) return null;

              const isSameUnit =
                selectedUnit.toLowerCase() === baseUnit.toLowerCase();
              const isCompatible = isCompatibleToppingUnit(selectedUnit, baseUnit);

              if (!isCompatible) {
                const packageLabel = isPackageUnit(selectedUnit)
                  ? selectedUnit
                  : baseUnit;
                return (
                  <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                    <span>
                      Item ini dicatat per kemasan (<strong>{packageLabel}</strong>)
                      sehingga tidak dapat dikonversi otomatis ke kg/gram maupun
                      antar-kemasan. Gunakan satuan &apos;<strong>{baseUnit}</strong>
                      &apos; untuk mencatat pembelian item ini.
                    </span>
                  </div>
                );
              }

              if (isPackageUnit(baseUnit) && isSameUnit) {
                return (
                  <div className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 text-xs">
                    Item ini dicatat per kemasan (<strong>{baseUnit}</strong>)
                    sehingga tidak dapat dikonversi otomatis ke kg/gram.
                  </div>
                );
              }

              const qtyNum = parseFloat(purchaseForm.qty);
              if (
                isWeightUnit(baseUnit) &&
                isWeightUnit(selectedUnit) &&
                !isSameUnit &&
                Number.isFinite(qtyNum) &&
                qtyNum > 0
              ) {
                try {
                  const converted = convertUnit(qtyNum, selectedUnit, baseUnit);
                  return (
                    <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                      Konversi otomatis:{' '}
                      <strong>
                        {qtyNum} {selectedUnit}
                      </strong>{' '}
                      = <strong>+{converted} {baseUnit}</strong> ke stok dasar.
                    </div>
                  );
                } catch {
                  return null;
                }
              }

              return null;
            })()}

            {/* Harga Pembelian (Rp) */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Harga Pembelian (Rp) <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                  Rp
                </span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={purchaseForm.hargaBeli}
                  onChange={(e) => {
                    setPurchaseForm({ ...purchaseForm, hargaBeli: e.target.value });
                    if (purchaseError) setPurchaseError('');
                  }}
                  placeholder="Contoh: 75000"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-light text-sm font-bold tabular-nums"
                  required
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsPurchaseModalOpen(false)}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100"
              >
                Batal
              </button>
              {(() => {
                const selectedTop = toppings.find(
                  (t) => String(t.id) === String(purchaseForm.toppingId)
                );
                const isIncompatibleUnit =
                  Boolean(selectedTop?.unit) &&
                  !isCompatibleToppingUnit(purchaseForm.unit, selectedTop.unit);

                return (
                  <button
                    type="submit"
                    disabled={isSavingPurchase || isIncompatibleUnit}
                    className="px-5 py-2 rounded-xl bg-brand-light hover:bg-brand-lightHover disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold flex items-center gap-2"
                  >
                    {isSavingPurchase && (
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    )}
                    <span>Simpan Pembelian</span>
                  </button>
                );
              })()}
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}