import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { dailyNoteService } from '../services/dailyNoteService';
import { transactionService } from '../services/transactionService';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import ConfirmDialog from '../components/ConfirmDialog';
import CatatanHarianDetailModal from '../components/CatatanHarianDetailModal';
import { CardSkeleton, TableSkeleton } from '../components/Skeleton';
import ErrorState from '../components/ErrorState';
import EmptyState from '../components/EmptyState';
import {
  FINANCE_PERMISSIONS,
  EXPENSE_CATEGORIES,
  COUNTABLE_INGREDIENT_PRESETS,
} from '../config/constants';
import { formatRupiah } from '../utils/currency';
import { computeNoteMetrics } from '../utils/finance';
import { formatDateIndo, getTodayDateString } from '../utils/date';
import {
  BookOpenCheck,
  Copy,
  Plus,
  Trash2,
  Calendar,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Eye,
  Pencil,
  Sparkles,
  Tag,
  X,
  ShoppingBag,
} from 'lucide-react';

const createEmptyForm = (dateStr) => ({
  date: dateStr,
  rotiTerjual: '',
  stokBahanTerhitung: COUNTABLE_INGREDIENT_PRESETS.map((nama) => ({
    nama,
    sisa: '',
    dari: '',
  })),
  barangKosong: [],
  pengeluaran: [{ keterangan: '', kategori: 'Operasional', nominal: '' }],
  uangCash: '',
  modalKembalianAwal: '0',
  transfer: '',
  catatan: '',
});

function hasFormContent(form) {
  if (
    form.uangCash !== '' ||
    (form.modalKembalianAwal !== '' && form.modalKembalianAwal !== '0') ||
    form.transfer !== '' ||
    form.catatan.trim() !== '' ||
    form.barangKosong.length > 0
  ) {
    return true;
  }
  const hasIng = form.stokBahanTerhitung.some(
    (r) => String(r.sisa).trim() !== '' || String(r.dari).trim() !== ''
  );
  const hasExp = form.pengeluaran.some(
    (e) => e.keterangan.trim() !== '' || String(e.nominal).trim() !== ''
  );
  return hasIng || hasExp;
}

export default function CatatanHarian() {
  const { user, role } = useAuth();
  const { addToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const formSectionRef = useRef(null);

  const canEdit = FINANCE_PERMISSIONS.DAILY_NOTE_EDIT_ROLES.includes(role);
  const todayStr = getTodayDateString();

  const [notes, setNotes] = useState([]);
  const [statusData, setStatusData] = useState(null);
  const [suggestions, setSuggestions] = useState({
    expenses: [],
    countableIngredients: COUNTABLE_INGREDIENT_PRESETS,
    barangKosongTags: [],
  });
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Form state
  const [form, setForm] = useState(() => createEmptyForm(todayStr));
  const [editingDate, setEditingDate] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Copy from last note state
  const [copiedHighlight, setCopiedHighlight] = useState(false);
  const [confirmCopyOpen, setConfirmCopyOpen] = useState(false);

  // Barang Kosong tag input
  const [emptyTagInput, setEmptyTagInput] = useState('');

  // History & Detail modal state
  const [historyFilter, setHistoryFilter] = useState('semua'); // 'semua' | 'kosong' | 'tercatat'
  const [selectedDetailNote, setSelectedDetailNote] = useState(null);

  const loadAll = async () => {
    try {
      setLoading(true);
      setError(null);
      const [notesRes, statusRes, suggRes, trxRes] = await Promise.all([
        dailyNoteService.getDailyNotes(),
        dailyNoteService.getStatus(),
        dailyNoteService.getSuggestions(),
        transactionService.getTransactions({ type: 'keluar', page: 1, limit: 500 }),
      ]);
      setNotes(Array.isArray(notesRes) ? notesRes : []);
      setStatusData(statusRes || null);
      if (suggRes) setSuggestions(suggRes);
      setTransactions(Array.isArray(trxRes?.items) ? trxRes.items : []);
    } catch (err) {
      setError(err.message || 'Gagal memuat data. Periksa koneksi lalu coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  // Handle ?date=YYYY-MM-DD query param
  useEffect(() => {
    const paramDate = searchParams.get('date');
    if (!loading && paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate) && canEdit) {
      const existing = notes.find((n) => n.date === paramDate);
      if (existing) {
        loadNoteIntoForm(existing);
      } else {
        const targetDate = paramDate <= todayStr ? paramDate : todayStr;
        setEditingDate(null);
        setForm({
          ...createEmptyForm(targetDate),
          rotiTerjual: targetDate === todayStr ? '' : String(getKeluarQtyForDate(targetDate)),
        });
        setFieldErrors({});
        setCopiedHighlight(false);
      }
      setSearchParams({}, { replace: true });
    }
  }, [loading, searchParams, canEdit, notes, todayStr, setSearchParams]);

  const notesByDate = useMemo(() => {
    return new Map(notes.map((n) => [n.date, n]));
  }, [notes]);

  const latestNote = useMemo(() => {
    if (notes.length === 0) return null;
    return [...notes].sort((a, b) => b.date.localeCompare(a.date))[0];
  }, [notes]);

  const existingNoteForSelectedDate = useMemo(() => {
    return notesByDate.get(form.date) || null;
  }, [notesByDate, form.date]);

  const isDuplicateNewDate =
    Boolean(existingNoteForSelectedDate) && editingDate !== form.date;

  // Expense suggestion lookup by lowercase keterangan
  const expenseSuggestionMap = useMemo(() => {
    const map = new Map();
    (suggestions.expenses || []).forEach((s) => {
      map.set(s.keterangan.trim().toLowerCase(), s);
    });
    return map;
  }, [suggestions.expenses]);

  const isTodaySelected = form.date === todayStr;

  const getKeluarQtyForDate = (targetDate) => {
    return transactions
      .filter((t) => t.type === 'keluar' && !t.isTopping && t.date === targetDate)
      .reduce((sum, t) => sum + (Number(t.totalQty) || 0), 0);
  };

  // Roti Terjual otomatis dari transaksi Barang Keluar pada tanggal terpilih
  const dateKeluarQty = useMemo(() => {
    return getKeluarQtyForDate(form.date);
  }, [transactions, form.date]);

  const effectiveRotiTerjual = useMemo(() => {
    if (isTodaySelected) return dateKeluarQty;
    if (form.rotiTerjual === '' || form.rotiTerjual === null || form.rotiTerjual === undefined) {
      return dateKeluarQty;
    }
    const parsed = Number(form.rotiTerjual);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  }, [isTodaySelected, form.rotiTerjual, dateKeluarQty]);

  // Live metrics calculation using automatic (today) or manual (other dates) Roti Terjual
  const liveMetrics = useMemo(() => {
    return computeNoteMetrics({
      rotiTerjual: effectiveRotiTerjual,
      pengeluaran: form.pengeluaran.map((e) => ({
        ...e,
        nominal: Number(e.nominal) || 0,
      })),
      uangCash: Number(form.uangCash) || 0,
      modalKembalianAwal: Number(form.modalKembalianAwal) || 0,
      transfer: Number(form.transfer) || 0,
    });
  }, [form, effectiveRotiTerjual]);

  const loadNoteIntoForm = (note) => {
    if (!note) return;
    setEditingDate(note.date);
    setCopiedHighlight(false);
    setFieldErrors({});
    setServerError('');
    setForm({
      date: note.date,
      rotiTerjual:
        note.rotiTerjual !== undefined && note.rotiTerjual !== null
          ? String(Number(note.rotiTerjual))
          : String(getKeluarQtyForDate(note.date)),
      stokBahanTerhitung:
        note.stokBahanTerhitung && note.stokBahanTerhitung.length > 0
          ? note.stokBahanTerhitung.map((r) => ({
              nama: r.nama || '',
              sisa: String(r.sisa ?? ''),
              dari: String(r.dari ?? ''),
            }))
          : [{ nama: '', sisa: '', dari: '' }],
      barangKosong: Array.isArray(note.barangKosong) ? [...note.barangKosong] : [],
      pengeluaran:
        note.pengeluaran && note.pengeluaran.length > 0
          ? note.pengeluaran.map((e) => ({
              keterangan: e.keterangan || '',
              kategori: EXPENSE_CATEGORIES.includes(e.kategori) ? e.kategori : 'Operasional',
              nominal: String(e.nominal ?? ''),
            }))
          : [{ keterangan: '', kategori: 'Operasional', nominal: '' }],
      uangCash: String(note.uangCash ?? ''),
      modalKembalianAwal: String(note.modalKembalianAwal ?? 0),
      transfer: String(note.transfer ?? ''),
      catatan: note.catatan || '',
    });
    formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const resetToNewForm = (targetDate = todayStr) => {
    setEditingDate(null);
    setCopiedHighlight(false);
    setFieldErrors({});
    setServerError('');
    setForm({
      ...createEmptyForm(targetDate),
      rotiTerjual: targetDate === todayStr ? '' : String(getKeluarQtyForDate(targetDate)),
    });
    formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Feature: Salin dari catatan terakhir (hanya struktur bahan terhitung & label pengeluaran operasional)
  const executeCopyFromLastNote = () => {
    if (!latestNote) return;
    setConfirmCopyOpen(false);
    setForm((prev) => ({
      ...prev,
      stokBahanTerhitung:
        latestNote.stokBahanTerhitung && latestNote.stokBahanTerhitung.length > 0
          ? latestNote.stokBahanTerhitung.map((r) => ({
              nama: r.nama || '',
              sisa: '',
              dari: String(r.dari ?? ''),
            }))
          : [{ nama: '', sisa: '', dari: '' }],
      barangKosong: [],
      pengeluaran:
        latestNote.pengeluaran && latestNote.pengeluaran.length > 0
          ? latestNote.pengeluaran.map((e) => ({
              keterangan: e.keterangan || '',
              kategori: EXPENSE_CATEGORIES.includes(e.kategori) ? e.kategori : 'Operasional',
              nominal: '',
            }))
          : [{ keterangan: '', kategori: 'Operasional', nominal: '' }],
      uangCash: '',
      modalKembalianAwal: '0',
      transfer: '',
      catatan: '',
    }));
    setCopiedHighlight(true);
    setFieldErrors({});
    addToast(
      `Disalin dari catatan ${formatDateIndo(latestNote.date)}. Periksa kembali isiannya.`,
      'info',
      4500
    );
  };

  const handleCopyLastNoteClick = () => {
    if (!latestNote) {
      addToast('Belum ada catatan sebelumnya untuk disalin.', 'info');
      return;
    }
    if (hasFormContent(form)) {
      setConfirmCopyOpen(true);
    } else {
      executeCopyFromLastNote();
    }
  };

  // Tag handlers for Barang Kosong
  const addEmptyTag = (rawTag) => {
    const clean = String(rawTag || '').trim();
    if (!clean) return;
    if (!form.barangKosong.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setForm((prev) => ({ ...prev, barangKosong: [...prev.barangKosong, clean] }));
    }
    setEmptyTagInput('');
  };

  const removeEmptyTag = (tagToRemove) => {
    setForm((prev) => ({
      ...prev,
      barangKosong: prev.barangKosong.filter((t) => t !== tagToRemove),
    }));
  };

  // Validate form inline
  const validateForm = () => {
    const errors = {};

    if (!form.date) {
      errors.date = 'Tanggal wajib diisi.';
    } else if (form.date > todayStr) {
      errors.date = 'Tanggal tidak boleh melebihi hari ini.';
    } else if (isDuplicateNewDate) {
      errors.date = 'Catatan untuk tanggal ini sudah ada. Buka untuk mengubah.';
    }

    if (!isTodaySelected) {
      const soldVal = form.rotiTerjual === '' ? dateKeluarQty : Number(form.rotiTerjual);
      if (!Number.isInteger(soldVal) || soldVal < 0) {
        errors.rotiTerjual = 'Total barang keluar wajib berupa bilangan bulat (>= 0).';
      }
    }

    // Stok Bahan Terhitung validation
    const ingErrors = {};
    form.stokBahanTerhitung.forEach((row, idx) => {
      const hasAny =
        row.nama.trim() !== '' ||
        String(row.sisa).trim() !== '' ||
        String(row.dari).trim() !== '';
      if (!hasAny) return;
      if (!row.nama.trim()) {
        ingErrors[idx] = 'Nama bahan wajib diisi.';
        return;
      }
      const dari = Number(row.dari);
      const sisa = Number(row.sisa);
      if (row.dari === '' || !Number.isFinite(dari) || dari < 0) {
        ingErrors[idx] = 'Jumlah awal ("Dari") wajib diisi (>= 0).';
        return;
      }
      if (row.sisa === '' || !Number.isFinite(sisa) || sisa < 0) {
        ingErrors[idx] = 'Jumlah sisa wajib diisi (>= 0).';
        return;
      }
      if (sisa > dari) {
        ingErrors[idx] = 'Sisa tidak boleh melebihi jumlah awal ("Dari").';
      }
    });
    if (Object.keys(ingErrors).length > 0) errors.stokBahan = ingErrors;

    // Pengeluaran operasional validation
    const expErrors = {};
    form.pengeluaran.forEach((row, idx) => {
      const hasKet = row.keterangan.trim() !== '';
      const hasNom = String(row.nominal).trim() !== '';
      if (!hasKet && !hasNom) return;
      if (!hasKet) {
        expErrors[idx] = 'Keterangan pengeluaran wajib diisi.';
        return;
      }
      const nom = Number(row.nominal);
      if (!hasNom || !Number.isInteger(nom) || nom < 0) {
        expErrors[idx] = 'Nominal wajib berupa rupiah bulat (>= 0).';
      }
    });
    if (Object.keys(expErrors).length > 0) errors.pengeluaran = expErrors;

    // Pembayaran validation
    const cash = Number(form.uangCash);
    if (form.uangCash === '' || !Number.isInteger(cash) || cash < 0) {
      errors.uangCash = 'Uang cash wajib berupa rupiah bulat (>= 0).';
    }
    const modalVal = form.modalKembalianAwal === '' ? 0 : Number(form.modalKembalianAwal);
    if (!Number.isInteger(modalVal) || modalVal < 0) {
      errors.modalKembalianAwal = 'Modal kembalian awal harus berupa rupiah bulat (>= 0).';
    }
    const tfVal = form.transfer === '' ? 0 : Number(form.transfer);
    if (!Number.isInteger(tfVal) || tfVal < 0) {
      errors.transfer = 'Transfer (QRIS) harus berupa rupiah bulat (>= 0).';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');
    if (!validateForm()) {
      addToast('Mohon periksa kembali kolom yang masih belum valid.', 'error');
      return;
    }

    const payload = {
      date: form.date,
      ...(isTodaySelected ? {} : { rotiTerjual: effectiveRotiTerjual }),
      stokBahanTerhitung: form.stokBahanTerhitung
        .filter((r) => r.nama.trim())
        .map((r) => ({
          nama: r.nama.trim(),
          sisa: Number(r.sisa) || 0,
          dari: Number(r.dari) || 0,
        })),
      barangKosong: form.barangKosong,
      pengeluaran: form.pengeluaran
        .filter((ex) => ex.keterangan.trim())
        .map((ex) => ({
          keterangan: ex.keterangan.trim(),
          kategori: EXPENSE_CATEGORIES.includes(ex.kategori) ? ex.kategori : 'Operasional',
          nominal: Number(ex.nominal) || 0,
        })),
      uangCash: Number(form.uangCash) || 0,
      modalKembalianAwal:
        form.modalKembalianAwal === '' ? 0 : Number(form.modalKembalianAwal) || 0,
      transfer: form.transfer === '' ? 0 : Number(form.transfer) || 0,
      catatan: form.catatan.trim(),
      createdBy: user?.name || 'Pengelola',
    };

    try {
      setIsSaving(true);
      if (editingDate) {
        await dailyNoteService.updateDailyNote(editingDate, payload);
        addToast(`Catatan tanggal ${formatDateIndo(editingDate)} berhasil diperbarui!`, 'success');
      } else {
        await dailyNoteService.createDailyNote(payload);
        addToast(`Catatan harian ${formatDateIndo(payload.date)} berhasil disimpan!`, 'success');
      }
      setEditingDate(null);
      setCopiedHighlight(false);
      await loadAll();
      setForm(createEmptyForm(todayStr));
    } catch (err) {
      setServerError(err.message || 'Transaksi gagal disimpan. Silakan coba lagi.');
    } finally {
      setIsSaving(false);
    }
  };

  // Combine 30-day completeness rows with older notes for the history list
  const historyRows = useMemo(() => {
    const last30Days = statusData?.days || [];
    const last30Set = new Set(last30Days.map((d) => d.date));

    const recentRows = [...last30Days]
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((d) => {
        const note = notesByDate.get(d.date) || null;
        return {
          date: d.date,
          hasNote: Boolean(note),
          note,
          inLast30: true,
        };
      });

    const olderRows = notes
      .filter((n) => !last30Set.has(n.date))
      .map((n) => ({
        date: n.date,
        hasNote: true,
        note: n,
        inLast30: false,
      }));

    const combined = [...recentRows, ...olderRows].sort((a, b) =>
      b.date.localeCompare(a.date)
    );

    if (historyFilter === 'kosong') {
      return combined.filter((r) => !r.hasNote);
    }
    if (historyFilter === 'tercatat') {
      return combined.filter((r) => r.hasNote);
    }
    return combined;
  }, [statusData, notes, notesByDate, historyFilter]);

  if (loading) {
    return (
      <div className="space-y-6">
        <CardSkeleton />
        <TableSkeleton rows={6} cols={5} />
      </div>
    );
  }

  if (error) {
    return <ErrorState message={error} onRetry={loadAll} />;
  }

  const copiedRingClass = copiedHighlight
    ? 'ring-2 ring-amber-300 bg-amber-50/40'
    : '';

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Operasional Tutup Toko
            </span>
            {!canEdit && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                View-Only
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-800 flex items-center gap-2.5">
            <BookOpenCheck className="w-7 h-7 text-brand-dark" />
            <span>Catatan Harian</span>
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {canEdit
              ? 'Pencatatan ringkas tutup toko: setoran pembayaran, sisa bahan terhitung, dan pengeluaran operasional non-bahan'
              : 'Daftar riwayat & rincian catatan tutup toko harian gerai'}
          </p>
        </div>

        {/* Completeness Badge */}
        {statusData && (
          <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-brand-creamLight border border-slate-200/80">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                Kelengkapan 30 Hari
              </span>
              <span className="text-lg font-black text-slate-800 tabular-nums">
                {statusData.recordedCount} dari {statusData.totalDays} hari
              </span>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                statusData.todayHasNote
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {statusData.todayHasNote ? 'Hari ini terisi' : 'Hari ini belum diisi'}
            </span>
          </div>
        )}
      </div>

      {/* FORM SECTION (Editor Only) */}
      {canEdit && (
        <div
          ref={formSectionRef}
          className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-sm space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-xl font-bold text-slate-800">
                {editingDate
                  ? `Ubah Catatan (${formatDateIndo(editingDate)})`
                  : 'Isi Catatan Harian Baru'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Penjualan roti otomatis ditarik dari transaksi Barang Keluar. Kolom bertanda * wajib diisi.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {editingDate && (
                <button
                  type="button"
                  onClick={() => resetToNewForm(todayStr)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-600"
                >
                  Batal Ubah
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyLastNoteClick}
                disabled={!latestNote}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold transition-all disabled:opacity-50"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Salin dari catatan terakhir</span>
              </button>
            </div>
          </div>

          {serverError && (
            <div className="p-4 rounded-2xl bg-red-50 border border-red-300 text-red-900 text-sm flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 shrink-0 text-red-600 mt-0.5" />
              <div>
                <p className="font-bold">Gagal Menyimpan Catatan</p>
                <p className="mt-0.5">{serverError}</p>
              </div>
            </div>
          )}

          {/* Datalists for native autocomplete */}
          <datalist id="datalist-countable-ingredients">
            {suggestions.countableIngredients.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <datalist id="datalist-expense-desc">
            {(suggestions.expenses || []).map((exp) => (
              <option key={exp.keterangan} value={exp.keterangan} />
            ))}
          </datalist>

          <form onSubmit={handleSubmit} noValidate className="space-y-7">
            {/* 1. Tanggal & Read-only Roti Terjual from Transactions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Tanggal <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  value={form.date}
                  max={todayStr}
                  disabled={Boolean(editingDate)}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      date: nextDate,
                      rotiTerjual:
                        nextDate === todayStr ? '' : String(getKeluarQtyForDate(nextDate)),
                    }));
                    setFieldErrors((prev) => ({
                      ...prev,
                      date: undefined,
                      rotiTerjual: undefined,
                    }));
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-brand-light disabled:bg-slate-100 ${
                    fieldErrors.date ? 'border-red-400 bg-red-50/30' : 'border-slate-200 bg-slate-50/50'
                  }`}
                />
                {fieldErrors.date && (
                  <p className="text-xs text-red-600 font-medium mt-1">{fieldErrors.date}</p>
                )}
                {isDuplicateNewDate && (
                  <div className="mt-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1.5">
                    <p className="font-semibold">
                      Catatan untuk tanggal ini sudah ada. Buka untuk mengubah.
                    </p>
                    <button
                      type="button"
                      onClick={() => loadNoteIntoForm(existingNoteForSelectedDate)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px]"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Buka untuk Mengubah</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Roti Terjual: Otomatis untuk hari ini, Manual untuk tanggal selain hari ini */}
              {isTodaySelected ? (
                <div>
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Roti Terjual (Otomatis dari Transaksi)
                  </span>
                  <div className="px-4 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-emerald-900">
                      <ShoppingBag className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span className="text-xs font-semibold">
                        Total Barang Keluar pada {formatDateIndo(form.date)}
                      </span>
                    </div>
                    <span className="text-base font-black text-emerald-800 tabular-nums shrink-0">
                      {dateKeluarQty} pcs
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Diambil otomatis dari menu Catat Transaksi sehingga tidak perlu diinput ulang.
                  </p>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Roti Terjual / Total Barang Keluar (Manual)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={form.rotiTerjual}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, rotiTerjual: e.target.value }));
                        setFieldErrors((prev) => ({ ...prev, rotiTerjual: undefined }));
                      }}
                      placeholder="Contoh: 102"
                      className={`w-full px-3.5 pr-12 py-2.5 rounded-xl border text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-light ${
                        fieldErrors.rotiTerjual
                          ? 'border-red-400 bg-red-50/30'
                          : 'border-slate-200 bg-white'
                      }`}
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                      pcs
                    </span>
                  </div>
                  {fieldErrors.rotiTerjual && (
                    <p className="text-xs text-red-600 font-medium mt-1">
                      {fieldErrors.rotiTerjual}
                    </p>
                  )}
                  <p className="text-[11px] text-slate-500 mt-1">
                    Tanggal selain hari ini dapat diisi atau diubah secara manual (nilai awal diambil dari catatan/transaksi tanggal terkait).
                  </p>
                </div>
              )}
            </div>

            {/* 2. Setoran Pembayaran */}
            <div className="space-y-4 pt-2 border-t border-slate-100">
              <h3 className="text-sm font-bold text-slate-800">Setoran Pembayaran</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Uang Cash (Rp) <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                      Rp
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={form.uangCash}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, uangCash: e.target.value }));
                        setFieldErrors((prev) => ({ ...prev, uangCash: undefined }));
                      }}
                      placeholder="Contoh: 1025000"
                      className={`w-full pl-9 pr-3.5 py-2.5 rounded-xl border text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-light ${
                        fieldErrors.uangCash ? 'border-red-400 bg-red-50/30' : 'border-slate-200'
                      }`}
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                    Uang cash = tunai yang tersisa setelah belanja operasional (termasuk uang untuk kembalian)
                  </p>
                  {fieldErrors.uangCash && (
                    <p className="text-xs text-red-600 font-medium mt-1">
                      {fieldErrors.uangCash}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Modal Kembalian Awal (Opsional)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                      Rp
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={form.modalKembalianAwal}
                      onChange={(e) => {
                        setForm((prev) => ({
                          ...prev,
                          modalKembalianAwal: e.target.value,
                        }));
                        setFieldErrors((prev) => ({
                          ...prev,
                          modalKembalianAwal: undefined,
                        }));
                      }}
                      placeholder="0"
                      className={`w-full pl-9 pr-3.5 py-2.5 rounded-xl border text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-light ${
                        fieldErrors.modalKembalianAwal
                          ? 'border-red-400 bg-red-50/30'
                          : 'border-slate-200'
                      }`}
                    />
                  </div>
                  {fieldErrors.modalKembalianAwal && (
                    <p className="text-xs text-red-600 font-medium mt-1">
                      {fieldErrors.modalKembalianAwal}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Transfer (QRIS) (Rp)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                      Rp
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={form.transfer}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, transfer: e.target.value }));
                        setFieldErrors((prev) => ({ ...prev, transfer: undefined }));
                      }}
                      placeholder="0"
                      className={`w-full pl-9 pr-3.5 py-2.5 rounded-xl border text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-light ${
                        fieldErrors.transfer ? 'border-red-400 bg-red-50/30' : 'border-slate-200'
                      }`}
                    />
                  </div>
                  {fieldErrors.transfer && (
                    <p className="text-xs text-red-600 font-medium mt-1">
                      {fieldErrors.transfer}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* 3. Pengeluaran Operasional (Non-Bahan) */}
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-800">
                    Pengeluaran Operasional (Non-Bahan)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Catat pengeluaran operasional non-bahan seperti plastik, gas, tisu, atau parkir. Pembelian bahan topping dicatat di menu Stok Topping.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      pengeluaran: [
                        ...prev.pengeluaran,
                        { keterangan: '', kategori: 'Operasional', nominal: '' },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-cream hover:bg-brand-light/20 text-brand-dark text-xs font-bold self-start sm:self-auto shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Pengeluaran</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {form.pengeluaran.map((row, idx) => {
                  const matchedSugg = expenseSuggestionMap.get(
                    row.keterangan.trim().toLowerCase()
                  );
                  return (
                    <div key={idx} className="space-y-1.5">
                      <div className="grid grid-cols-12 gap-2 items-center">
                        <div className="col-span-12 sm:col-span-5">
                          <input
                            type="text"
                            list="datalist-expense-desc"
                            value={row.keterangan}
                            onChange={(e) => {
                              const val = e.target.value;
                              const sugg = expenseSuggestionMap.get(val.trim().toLowerCase());
                              const suggestedCat =
                                sugg?.lastKategori && EXPENSE_CATEGORIES.includes(sugg.lastKategori)
                                  ? sugg.lastKategori
                                  : null;
                              setForm((prev) => {
                                const next = [...prev.pengeluaran];
                                next[idx] = {
                                  ...next[idx],
                                  keterangan: val,
                                  kategori: suggestedCat || next[idx].kategori,
                                };
                                return { ...prev, pengeluaran: next };
                              });
                            }}
                            placeholder="Keterangan (mis. Es Batu Kristal, Gas Elpiji)"
                            className={`w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-light ${copiedRingClass}`}
                          />
                        </div>
                        <div className="col-span-5 sm:col-span-3">
                          <select
                            value={row.kategori}
                            onChange={(e) => {
                              const val = e.target.value;
                              setForm((prev) => {
                                const next = [...prev.pengeluaran];
                                next[idx] = { ...next[idx], kategori: val };
                                return { ...prev, pengeluaran: next };
                              });
                            }}
                            className={`w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium bg-white focus:outline-none focus:ring-2 focus:ring-brand-light ${copiedRingClass}`}
                          >
                            {EXPENSE_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="col-span-5 sm:col-span-3 relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                            Rp
                          </span>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={row.nominal}
                            onChange={(e) => {
                              const val = e.target.value;
                              setForm((prev) => {
                                const next = [...prev.pengeluaran];
                                next[idx] = { ...next[idx], nominal: val };
                                return { ...prev, pengeluaran: next };
                              });
                            }}
                            placeholder="0"
                            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-light"
                          />
                        </div>
                        <div className="col-span-2 sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              setForm((prev) => ({
                                ...prev,
                                pengeluaran:
                                  prev.pengeluaran.length > 1
                                    ? prev.pengeluaran.filter((_, i) => i !== idx)
                                    : [{ keterangan: '', kategori: 'Operasional', nominal: '' }],
                              }))
                            }
                            className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50"
                            title="Hapus baris"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {matchedSugg && matchedSugg.lastNominal > 0 && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setForm((prev) => {
                                const next = [...prev.pengeluaran];
                                const validCat = EXPENSE_CATEGORIES.includes(
                                  matchedSugg.lastKategori
                                )
                                  ? matchedSugg.lastKategori
                                  : next[idx].kategori;
                                next[idx] = {
                                  ...next[idx],
                                  nominal: String(matchedSugg.lastNominal),
                                  kategori: validCat,
                                };
                                return { ...prev, pengeluaran: next };
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-cream hover:bg-brand-light/25 text-brand-dark text-[11px] font-bold border border-brand-accent/30 transition-colors"
                          >
                            <Sparkles className="w-3 h-3 text-brand-accent" />
                            <span>Biasanya {formatRupiah(matchedSugg.lastNominal)}</span>
                          </button>
                        </div>
                      )}

                      {fieldErrors.pengeluaran?.[idx] && (
                        <p className="text-xs text-red-600 font-medium">
                          {fieldErrors.pengeluaran[idx]}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end">
                <div className="px-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700">
                  Total Pengeluaran Operasional:{' '}
                  <span className="text-red-700 tabular-nums ml-1">
                    {formatRupiah(liveMetrics.totalPengeluaran)}
                  </span>
                </div>
              </div>
            </div>

            {/* 4. Stok Bahan Terhitung */}
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-800">Stok Bahan Terhitung</h3>
                  <p className="text-xs text-slate-500">
                    Catat sisa bahan terhitung dibandingkan jumlah awal (Dari).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      stokBahanTerhitung: [
                        ...prev.stokBahanTerhitung,
                        { nama: '', sisa: '', dari: '' },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-cream hover:bg-brand-light/20 text-brand-dark text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Bahan</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {form.stokBahanTerhitung.map((row, idx) => (
                  <div key={idx} className="space-y-1">
                    <div className="grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-12 sm:col-span-5">
                        <input
                          type="text"
                          list="datalist-countable-ingredients"
                          value={row.nama}
                          onChange={(e) => {
                            const val = e.target.value;
                            setForm((prev) => {
                              const next = [...prev.stokBahanTerhitung];
                              next[idx] = { ...next[idx], nama: val };
                              return { ...prev, stokBahanTerhitung: next };
                            });
                          }}
                          placeholder="Nama bahan (mis. Beef, Sosis)"
                          className={`w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-light ${copiedRingClass}`}
                        />
                      </div>
                      <div className="col-span-5 sm:col-span-3">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={row.sisa}
                          onChange={(e) => {
                            const val = e.target.value;
                            setForm((prev) => {
                              const next = [...prev.stokBahanTerhitung];
                              next[idx] = { ...next[idx], sisa: val };
                              return { ...prev, stokBahanTerhitung: next };
                            });
                          }}
                          placeholder="Sisa"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-light"
                        />
                      </div>
                      <div className="col-span-5 sm:col-span-3">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={row.dari}
                          onChange={(e) => {
                            const val = e.target.value;
                            setForm((prev) => {
                              const next = [...prev.stokBahanTerhitung];
                              next[idx] = { ...next[idx], dari: val };
                              return { ...prev, stokBahanTerhitung: next };
                            });
                          }}
                          placeholder="Dari"
                          className={`w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-light ${copiedRingClass}`}
                        />
                      </div>
                      <div className="col-span-2 sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              stokBahanTerhitung:
                                prev.stokBahanTerhitung.length > 1
                                  ? prev.stokBahanTerhitung.filter((_, i) => i !== idx)
                                  : [{ nama: '', sisa: '', dari: '' }],
                            }))
                          }
                          className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50"
                          title="Hapus baris"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    {fieldErrors.stokBahan?.[idx] && (
                      <p className="text-xs text-red-600 font-medium">
                        {fieldErrors.stokBahan[idx]}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* 5. Barang Kosong (Tag Input) */}
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-800">Barang Kosong</h3>
                <p className="text-xs text-slate-500">
                  Tambahkan barang/bahan yang habis saat tutup toko (tekan Enter atau klik Tambah).
                </p>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={emptyTagInput}
                  onChange={(e) => setEmptyTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addEmptyTag(emptyTagInput);
                    }
                  }}
                  placeholder="Contoh: Nutella, Plastik Cup"
                  className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-light"
                />
                <button
                  type="button"
                  onClick={() => addEmptyTag(emptyTagInput)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                >
                  Tambah
                </button>
              </div>

              {form.barangKosong.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {form.barangKosong.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-red-50 text-red-700 border border-red-200"
                    >
                      <Tag className="w-3 h-3" />
                      <span>{tag}</span>
                      <button
                        type="button"
                        onClick={() => removeEmptyTag(tag)}
                        className="hover:text-red-900"
                        aria-label={`Hapus ${tag}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {suggestions.barangKosongTags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-slate-400 font-semibold mr-1">Sering kosong:</span>
                  {suggestions.barangKosongTags
                    .filter((t) => !form.barangKosong.includes(t))
                    .slice(0, 6)
                    .map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => addEmptyTag(tag)}
                        className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-brand-cream text-slate-600 hover:text-brand-dark font-medium transition-colors"
                      >
                        + {tag}
                      </button>
                    ))}
                </div>
              )}
            </div>

            {/* 6. Catatan Singkat & Live Summary Box */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Catatan Singkat (Opsional)
                </label>
                <textarea
                  rows="3"
                  value={form.catatan}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, catatan: e.target.value }))
                  }
                  placeholder="Contoh: Kondisi keramaian, catatan kendala gerai, atau pesan untuk shift berikutnya..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-light"
                />
              </div>

              <div className="p-5 rounded-2xl bg-brand-creamLight border border-slate-200/80 flex flex-col justify-between space-y-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Ringkasan Hitungan Otomatis
                </span>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <span className="text-xs text-slate-500 block">Omzet</span>
                    <span className="text-2xl font-black text-brand-dark tabular-nums">
                      {formatRupiah(liveMetrics.omzet)}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 block">
                      Rata-rata per Roti ({dateKeluarQty} pcs)
                    </span>
                    <span className="text-xl font-extrabold text-slate-800 tabular-nums">
                      {formatRupiah(liveMetrics.rataRataPerRoti)}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-400">
                  Rumus: (Uang Cash - Modal Kembalian) + Transfer (QRIS) + Pengeluaran Operasional
                </p>
              </div>
            </div>

            {/* Submit */}
            <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-brand-light hover:bg-brand-lightHover disabled:opacity-50 text-white text-sm font-bold shadow-md transition-all active:scale-95"
              >
                {isSaving ? (
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>{editingDate ? 'Simpan Perubahan Catatan' : 'Simpan Catatan Harian'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* HISTORY LIST & 30-DAY COMPLETENESS */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-800">
              Riwayat & Kelengkapan 30 Hari Terakhir
            </h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Tanggal yang belum tercatat dalam 30 hari terakhir ditandai agar mudah dilengkapi.
            </p>
          </div>

          <div className="inline-flex p-1 bg-brand-cream rounded-2xl gap-1 self-start">
            {[
              { id: 'semua', label: 'Semua' },
              { id: 'kosong', label: 'Belum Ada Catatan' },
              { id: 'tercatat', label: 'Sudah Dicatat' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setHistoryFilter(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  historyFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {historyRows.length === 0 ? (
          <EmptyState
            title="Belum ada catatan harian"
            description="Tidak ada catatan yang cocok dengan filter yang dipilih."
            action={
              historyFilter !== 'semua' ? (
                <button
                  type="button"
                  onClick={() => setHistoryFilter('semua')}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-bold text-slate-700"
                >
                  Tampilkan Semua
                </button>
              ) : null
            }
          />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-100">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-brand-creamLight border-b border-slate-100 text-slate-600 font-bold text-xs uppercase tracking-wider">
                  <th className="py-3.5 px-4">Tanggal</th>
                  <th className="py-3.5 px-4 text-right">Roti Terjual</th>
                  <th className="py-3.5 px-4 text-right">Omzet</th>
                  <th className="py-3.5 px-4 text-right">Pengeluaran Ops</th>
                  <th className="py-3.5 px-4 text-right">Estimasi Laba</th>
                  <th className="py-3.5 px-4 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {historyRows.map((row) => {
                  if (!row.hasNote) {
                    return (
                      <tr key={row.date} className="bg-amber-50/60 hover:bg-amber-50 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <Calendar className="w-4 h-4 text-amber-600 shrink-0" />
                            <div>
                              <span className="font-bold text-slate-800 block text-xs sm:text-sm">
                                {formatDateIndo(row.date)}
                              </span>
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800">
                                <AlertCircle className="w-3 h-3" />
                                Belum ada catatan
                              </span>
                            </div>
                          </div>
                        </td>
                        <td colSpan={4} className="py-3 px-4 text-xs text-amber-800 italic">
                          Data tutup toko pada tanggal ini belum dilengkapi.
                        </td>
                        <td className="py-3 px-4 text-center">
                          {canEdit ? (
                            <button
                              type="button"
                              onClick={() => resetToNewForm(row.date)}
                              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors whitespace-nowrap"
                            >
                              Isi tanggal ini
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  }

                  const note = row.note;
                  return (
                    <tr key={note.date} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <span className="font-bold text-slate-900 block text-xs sm:text-sm">
                          {formatDateIndo(note.date)}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {note.createdBy || 'Pengelola'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-slate-800 tabular-nums text-xs sm:text-sm">
                        {note.rotiTerjual} <span className="text-xs font-normal text-slate-500">pcs</span>
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-slate-900 tabular-nums text-xs sm:text-sm">
                        {formatRupiah(note.omzet)}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-red-700 tabular-nums text-xs sm:text-sm">
                        {formatRupiah(note.totalPengeluaran)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-black tabular-nums text-xs sm:text-sm ${
                          note.estimasiLaba >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {formatRupiah(note.estimasiLaba)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedDetailNote(note)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-brand-dark hover:bg-brand-cream transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Detail</span>
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => loadNoteIntoForm(note)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-brand-dark hover:bg-brand-cream transition-colors"
                              title="Ubah Catatan"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detail Modal */}
      <CatatanHarianDetailModal
        note={selectedDetailNote}
        isOpen={Boolean(selectedDetailNote)}
        onClose={() => setSelectedDetailNote(null)}
        canEdit={canEdit}
        onEdit={(noteToEdit) => {
          setSelectedDetailNote(null);
          loadNoteIntoForm(noteToEdit);
        }}
      />

      {/* Confirm Salin dari Catatan Terakhir */}
      <ConfirmDialog
        isOpen={confirmCopyOpen}
        onClose={() => setConfirmCopyOpen(false)}
        onConfirm={executeCopyFromLastNote}
        title="Salin dari Catatan Terakhir?"
        message={`Sebagian kolom sudah terisi. Menyalin struktur dari catatan ${
          latestNote ? formatDateIndo(latestNote.date) : 'terakhir'
        } akan mengganti daftar bahan terhitung dan label pengeluaran operasional saat ini.`}
        confirmText="Salin Sekarang"
        cancelText="Batal"
      />
    </div>
  );
}
