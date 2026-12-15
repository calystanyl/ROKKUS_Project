import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { dashboardService } from '../services/dashboardService';
import { dailyNoteService } from '../services/dailyNoteService';
import { assistantService } from '../services/assistantService';
import StatusBadge from '../components/StatusBadge';
import { CardSkeleton } from '../components/Skeleton';
import ErrorState from '../components/ErrorState';
import { getBreadStockStatus } from '../utils/calculations';
import { formatDateTimeIndo, formatDateIndo } from '../utils/date';
import { formatRupiah } from '../utils/currency';
import { LOW_STOCK_THRESHOLD, FEATURES, NOTE_DUE_HOUR } from '../config/constants';
import {
  Boxes,
  ArrowDownLeft,
  ArrowUpRight,
  TrendingUp,
  Sparkles,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  RefreshCw,
  Coins,
  Receipt,
  Wallet,
  BookOpenCheck,
  Circle,
  ShoppingCart,
  MessageSquare,
  Send,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
} from 'recharts';

const cleanRecommendationText = (rawText) => {
  let text = String(rawText || '')
    .replace(/\[NO_ACTION\]/gi, '')
    .replace(/\bModel\s*:\s*[\d.a-zA-Z_-]+/gi, '')
    .replace(/\bHorizon\s+H\+\d+\b/gi, '')
    .replace(/\bEMPTY\s*\(habis\)/gi, 'habis')
    .replace(/\bLOW\s*\(menipis\)/gi, 'menipis')
    .replace(/\bSAFE\s*\(aman\)/gi, 'aman')
    .replace(/\s*\((?:==|<=|>=|<|>|=)\s*[^)]+\)/g, '')
    .replace(/\b(\d+)\.0(\s+[a-zA-Z]+)/g, '$1$2')
    .replace(/karena stok habis\b/gi, 'karena stok saat ini habis')
    .replace(/\s+/g, ' ')
    .trim();

  // Hapus pengulangan nama barang di awal kalimat ("Nama Barang: ... Nama Barang ...")
  const prefixMatch = text.match(/^([^:]{2,80}):\s*(.+)$/);
  if (prefixMatch) {
    const prefix = prefixMatch[1].trim();
    const rest = prefixMatch[2].trim();
    if (rest.toLowerCase().includes(prefix.toLowerCase())) {
      text = rest;
    }
  }

  return text;
};

const parseRecommendation = (raw) => {
  const str = String(raw || '').trim();
  const match = str.match(/^\[([A-Z0-9_-]+)\]\s*(.*)$/i);
  if (!match) {
    return {
      isNoAction: false,
      badge: null,
      badgeClass: '',
      text: cleanRecommendationText(str),
    };
  }

  const tag = match[1].toUpperCase();
  const text = cleanRecommendationText(match[2].trim() || str);

  if (tag === 'NO_ACTION' || tag === 'SAFE' || tag === 'AMAN') {
    return { isNoAction: true, badge: null, badgeClass: '', text };
  }
  if (tag.includes('URGENT') || tag.includes('CRITICAL')) {
    return {
      isNoAction: false,
      badge: 'Segera Restock',
      badgeClass: 'bg-red-500/20 text-red-200 border-red-400/30',
      text,
    };
  }
  if (tag.includes('RESTOCK')) {
    return {
      isNoAction: false,
      badge: 'Perlu Restock',
      badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/30',
      text,
    };
  }
  if (tag.includes('ML_RISK')) {
    return {
      isNoAction: false,
      badge: 'Prediksi ML',
      badgeClass: 'bg-sky-500/20 text-sky-200 border-sky-400/30',
      text,
    };
  }
  return { isNoAction: false, badge: null, badgeClass: '', text };
};

const formatForecastStock = (val) => {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0';
  return String(Math.max(0, Math.round(num)));
};

export default function Dashboard() {
  const [summaryData, setSummaryData] = useState(null);
  const [noteStatus, setNoteStatus] = useState(null);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [summaryError, setSummaryError] = useState(null);

  // AI Summary State (Independent Loading & Error Handling)
  const [aiData, setAiData] = useState(null);
  const [loadingAi, setLoadingAi] = useState(true);
  const [aiError, setAiError] = useState(null);

  // Inventory Assistant Chatbot State (POST /api/v1/assistant/chat)
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState([]);
  const [sendingChat, setSendingChat] = useState(false);

  // Dev Switch triggered strictly by URL parameter ?simulateAiFail=1
  const [searchParams] = useSearchParams();
  const simulateAiFail = searchParams.get('simulateAiFail') === '1';

  const navigate = useNavigate();

  // Load Main Dashboard Summary
  const loadSummary = async () => {
    try {
      setLoadingSummary(true);
      setSummaryError(null);
      const [data, statusRes] = await Promise.all([
        dashboardService.getSummary(),
        FEATURES.FINANCE ? dailyNoteService.getStatus() : Promise.resolve(null),
      ]);
      setSummaryData(data);
      setNoteStatus(statusRes);
    } catch (err) {
      setSummaryError(err.message || 'Gagal memuat data. Periksa koneksi lalu coba lagi.');
    } finally {
      setLoadingSummary(false);
    }
  };

  // Load AI Summary Independently
  const loadAiSummary = async (shouldFail, forceRefresh = false) => {
    try {
      setLoadingAi(true);
      setAiError(null);
      const data = await dashboardService.getAiSummary(shouldFail, forceRefresh);
      setAiData(data);
    } catch (err) {
      setAiError(
        'Layanan AI tidak tersedia. Stok dan riwayat transaksi tetap dapat dilihat.'
      );
    } finally {
      setLoadingAi(false);
    }
  };

  useEffect(() => {
    loadSummary();
  }, []);

  useEffect(() => {
    loadAiSummary(simulateAiFail);
  }, [simulateAiFail]);

  const handleAskAssistant = async (promptText) => {
    const text = String(promptText ?? chatInput).trim();
    if (text.length < 2 || sendingChat) return;

    setChatInput('');
    setChatMessages((prev) => [...prev, { role: 'user', text }]);
    try {
      setSendingChat(true);
      const replyData = await assistantService.sendMessage(text);
      setChatMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: replyData.reply,
          actions: replyData.suggestedActions,
        },
      ]);
    } catch (err) {
      setChatMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: err.message || 'Asisten inventaris tidak dapat dihubungi saat ini.',
          isError: true,
        },
      ]);
    } finally {
      setSendingChat(false);
    }
  };

  if (loadingSummary) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  if (summaryError) {
    return <ErrorState message={summaryError} onRetry={loadSummary} />;
  }

  const currentStock = Number(summaryData?.stock ?? 0);
  const status = getBreadStockStatus(currentStock, LOW_STOCK_THRESHOLD);
  const chartData = summaryData?.topSales || [];

  const todayNote = noteStatus?.todayNote || null;
  const latestNote = noteStatus?.latestNote || null;
  const todayToppingExpense = Number(noteStatus?.todayToppingExpense || 0);
  const todayTotalExpense = (todayNote?.totalPengeluaran || 0) + todayToppingExpense;
  const todayEstimasiLaba = (todayNote?.omzet || 0) - todayTotalExpense;
  const isPastDueHour = new Date().getHours() >= NOTE_DUE_HOUR;
  const last7Days = (noteStatus?.days || []).slice(-7);

  // Perlu Dibeli / Disiapkan: hanya dari catatan terbaru -> Barang Kosong + bahan terhitung Sisa === 0
  const shoppingChecklist = (() => {
    if (!latestNote) return [];
    const items = [];
    (latestNote.barangKosong || []).forEach((name) => {
      items.push({ label: name, source: 'Barang Kosong' });
    });
    (latestNote.stokBahanTerhitung || []).forEach((row) => {
      if (Number(row.sisa) === 0) {
        items.push({ label: row.nama, source: 'Sisa 0' });
      }
    });
    return items;
  })();

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Panel Pengawasan Eksekutif
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
              View-Only
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-800">
            Dashboard Manajer
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Monitoring performa perputaran stok roti hijau pandan & analitik penjualan hari ini
          </p>
        </div>

        {/* Status Indicator */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-2xl bg-brand-cream border border-brand-accent/20 text-xs font-semibold text-slate-700">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Sistem Berjalan Normal</span>
        </div>
      </div>

      {/* 1. Main 3 Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        {/* Card 1: Stok Roti Saat Ini */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Stok Roti Saat Ini
            </span>
            <div className="w-10 h-10 rounded-xl bg-brand-cream flex items-center justify-center text-brand-dark">
              <Boxes className="w-5 h-5" />
            </div>
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl sm:text-5xl font-black text-slate-900 tabular-nums">
                {currentStock}
              </span>
              <span className="text-sm font-bold text-slate-500">pcs</span>
            </div>
            <div className="mt-3">
              <StatusBadge status={status} size="md" />
            </div>
          </div>
        </div>

        {/* Card 2: Roti Masuk Hari Ini */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Roti Masuk Hari Ini
            </span>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600">
              <ArrowDownLeft className="w-5 h-5" />
            </div>
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl sm:text-5xl font-black text-emerald-700 tabular-nums">
                +{summaryData?.masukHariIni ?? 0}
              </span>
              <span className="text-sm font-bold text-slate-500">pcs</span>
            </div>
            <p className="text-xs text-slate-400 mt-2">
              Pasokan roti matang dari dapur produksi
            </p>
          </div>
        </div>

        {/* Card 3: Roti Keluar Hari Ini */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Roti Keluar Hari Ini
            </span>
            <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600">
              <ArrowUpRight className="w-5 h-5" />
            </div>
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl sm:text-5xl font-black text-amber-700 tabular-nums">
                -{summaryData?.keluarHariIni ?? 0}
              </span>
              <span className="text-sm font-bold text-slate-500">pcs</span>
            </div>
            <p className="text-xs text-slate-400 mt-2">
              Terjual ke pelanggan gerai Mardani
            </p>
          </div>
        </div>
      </div>

      {/* 1B. Finance & Daily Note Integration Cards (VITE_ENABLE_FINANCE) */}
      {FEATURES.FINANCE && (
        <div className="space-y-5">
          {/* 3 Finance KPI Cards linking to Rekap Bulanan */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <button
              type="button"
              onClick={() => navigate('/keuangan/rekap-bulanan')}
              className="bg-white hover:border-brand-light rounded-3xl p-6 border border-slate-200/80 shadow-sm text-left transition-all flex flex-col justify-between group"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Omzet Hari Ini
                </span>
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <Coins className="w-5 h-5" />
                </div>
              </div>
              <div>
                <p className="text-2xl sm:text-3xl font-black text-slate-900 tabular-nums">
                  {formatRupiah(todayNote?.omzet || 0)}
                </p>
                <p className="text-xs text-slate-400 mt-1.5 flex items-center justify-between">
                  <span>
                    {todayNote ? `${todayNote.rotiTerjual} pcs tercatat` : 'Belum ada catatan hari ini'}
                  </span>
                  <span className="text-brand-dark font-bold group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-1">
                    Rekap <ArrowRight className="w-3 h-3" />
                  </span>
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate('/keuangan/rekap-bulanan')}
              className="bg-white hover:border-brand-light rounded-3xl p-6 border border-slate-200/80 shadow-sm text-left transition-all flex flex-col justify-between group"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Pengeluaran Hari Ini
                </span>
                <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                  <Receipt className="w-5 h-5" />
                </div>
              </div>
              <div>
                <p className="text-2xl sm:text-3xl font-black text-red-700 tabular-nums">
                  {formatRupiah(todayTotalExpense)}
                </p>
                <p className="text-xs text-slate-400 mt-1.5 flex items-center justify-between">
                  <span>
                    {todayNote || todayToppingExpense > 0
                      ? `${todayNote?.pengeluaran?.length || 0} pos ops${
                          todayToppingExpense > 0 ? ' + belanja topping' : ''
                        }`
                      : 'Belum ada catatan hari ini'}
                  </span>
                  <span className="text-brand-dark font-bold group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-1">
                    Rekap <ArrowRight className="w-3 h-3" />
                  </span>
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate('/keuangan/rekap-bulanan')}
              className="bg-white hover:border-brand-light rounded-3xl p-6 border border-slate-200/80 shadow-sm text-left transition-all flex flex-col justify-between group"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Estimasi Laba Hari Ini
                </span>
                <div className="w-9 h-9 rounded-xl bg-brand-cream text-brand-dark flex items-center justify-center">
                  <Wallet className="w-5 h-5" />
                </div>
              </div>
              <div>
                <p
                  className={`text-2xl sm:text-3xl font-black tabular-nums ${
                    todayEstimasiLaba >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {formatRupiah(todayEstimasiLaba)}
                </p>
                <p className="text-xs text-slate-400 mt-1.5 flex items-center justify-between">
                  <span>
                    {todayNote
                      ? `Margin ${
                          todayNote.omzet > 0
                            ? ((todayEstimasiLaba / todayNote.omzet) * 100).toFixed(1)
                            : '0.0'
                        }%`
                      : 'Belum ada catatan hari ini'}
                  </span>
                  <span className="text-brand-dark font-bold group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-1">
                    Rekap <ArrowRight className="w-3 h-3" />
                  </span>
                </p>
              </div>
            </button>
          </div>

          {/* Catatan Hari Ini + Perlu Dibeli / Disiapkan */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Catatan Hari Ini Card */}
            <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm flex flex-col justify-between space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <BookOpenCheck className="w-4 h-4 text-brand-dark" />
                    <h3 className="font-bold text-base text-slate-800">Catatan Hari Ini</h3>
                  </div>
                  {todayNote ? (
                    <div className="space-y-1">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Sudah diisi
                      </span>
                      <p className="text-xs text-slate-500">
                        Diisi oleh <strong>{todayNote.createdBy}</strong> &bull;{' '}
                        {formatDateTimeIndo(todayNote.updatedAt)}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                          isPastDueHour
                            ? 'bg-red-100 text-red-800 border-red-300'
                            : 'bg-amber-100 text-amber-800 border-amber-300'
                        }`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Belum diisi
                      </span>
                      <p className="text-xs text-slate-500">
                        {isPastDueHour
                          ? `Sudah melewati batas jam ${NOTE_DUE_HOUR}:00 WIB dan catatan hari ini belum masuk.`
                          : `Menunggu catatan tutup toko (batas pukul ${NOTE_DUE_HOUR}:00 WIB).`}
                      </p>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => navigate('/catatan-harian')}
                  className="text-xs font-bold text-brand-dark hover:underline shrink-0"
                >
                  Lihat Catatan
                </button>
              </div>

              {/* 7-day strip */}
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-500">7 Hari Terakhir</span>
                  <span className="font-bold text-slate-700">
                    Kelengkapan 30 hari: {noteStatus?.recordedCount || 0} dari{' '}
                    {noteStatus?.totalDays || 30} hari
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-2">
                  {last7Days.map((d) => (
                    <div
                      key={d.date}
                      title={`${formatDateIndo(d.date)}: ${
                        d.hasNote ? 'Sudah diisi' : 'Belum diisi'
                      }`}
                      className={`p-2 rounded-xl border text-center flex flex-col items-center gap-1 ${
                        d.hasNote
                          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-700'
                          : 'bg-slate-50 border-slate-200 text-slate-400'
                      }`}
                    >
                      {d.hasNote ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-300" />
                      )}
                      <span className="text-[10px] font-bold tabular-nums">
                        {d.date.slice(8)}/{d.date.slice(5, 7)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Perlu Dibeli / Disiapkan Card */}
            <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShoppingCart className="w-4 h-4 text-amber-600" />
                  <h3 className="font-bold text-base text-slate-800">
                    Perlu Dibeli / Disiapkan
                  </h3>
                </div>
                {latestNote && (
                  <span className="text-[11px] text-slate-400 font-semibold">
                    Dari catatan {formatDateIndo(latestNote.date)}
                  </span>
                )}
              </div>

              {shoppingChecklist.length === 0 ? (
                <p className="text-xs text-slate-400 italic py-4">
                  Tidak ada barang kosong atau bahan dengan sisa 0 pada catatan terakhir.
                </p>
              ) : (
                <div className="space-y-2">
                  {shoppingChecklist.map((item, idx) => (
                    <div
                      key={`${item.label}-${idx}`}
                      className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-amber-50/60 border border-amber-200/80 text-xs"
                    >
                      <span className="font-bold text-slate-800">{item.label}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          item.source === 'Sisa 0'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {item.source}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. Ringkasan Harian AI Card (INDEPENDENT LOADING & ERROR BOUNDARY) */}
      <div className="bg-gradient-to-br from-slate-900 to-brand-dark text-white rounded-3xl p-6 sm:p-8 shadow-lg border border-slate-800 relative overflow-hidden">
        {/* Subtle glow */}
        <div className="absolute top-0 right-0 w-80 h-80 bg-brand-light/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col gap-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-brand-accent/20 border border-brand-accent/30 flex items-center justify-center text-brand-accent">
                <Sparkles className="w-4 h-4" />
              </div>
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <span>Ringkasan Harian</span>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-brand-accent text-slate-900 tracking-wider">
                  AI
                </span>
              </h3>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setChatOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-accent/20 hover:bg-brand-accent/30 text-xs font-semibold text-brand-accent border border-brand-accent/30 transition-all"
                title="Tanya jawab langsung seputar kondisi stok gerai"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>{chatOpen ? 'Tutup Asisten Stok' : 'Tanya Asisten AI'}</span>
              </button>

              <button
                type="button"
                onClick={() => loadAiSummary(simulateAiFail, true)}
                disabled={loadingAi}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-50 text-xs font-semibold text-white border border-white/15 transition-all"
                title="Muat ulang analisis GenAI dan prediksi ML terbaru"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingAi ? 'animate-spin' : ''}`} />
                <span>{loadingAi ? 'Memperbarui...' : 'Perbarui Analisis AI'}</span>
              </button>
            </div>
          </div>

          {/* AI Loading State: Dedicated Skeleton */}
          {loadingAi && (
            <div className="space-y-2 py-2">
              <div className="h-4 bg-white/10 rounded-lg animate-pulse w-full" />
              <div className="h-4 bg-white/10 rounded-lg animate-pulse w-5/6" />
              <div className="h-4 bg-white/10 rounded-lg animate-pulse w-2/3" />
            </div>
          )}

          {/* AI Failure State: Friendly informative fallback message */}
          {!loadingAi && aiError && (
            <div className="p-4 rounded-2xl bg-red-950/40 border border-red-500/30 text-red-200 text-xs sm:text-sm flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Layanan AI tidak tersedia.</p>
                <p className="mt-0.5 opacity-90">
                  Stok dan riwayat transaksi tetap dapat dilihat dan berfungsi normal.
                </p>
              </div>
            </div>
          )}

          {/* AI Success State: Insights text & recommendations */}
          {!loadingAi && !aiError && aiData && (
            <div className="space-y-4 pt-1">
              <p className="text-sm text-brand-cream/90 leading-relaxed font-normal">
                {aiData.summary}
              </p>
              {aiData.recommendations && aiData.recommendations.length > 0 && (() => {
                const parsedRecs = aiData.recommendations.map(parseRecommendation);
                const hasNoAction = parsedRecs.some((r) => r.isNoAction);
                const actionableRecs = parsedRecs.filter((r) => !r.isNoAction);

                return (
                  <div className="pt-2 border-t border-white/10 space-y-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-brand-accent">
                      Rekomendasi Operasional:
                    </span>
                    {actionableRecs.map((rec, i) => (
                      <div
                        key={i}
                        className="flex items-start gap-2 text-xs text-white/85"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-brand-light shrink-0 mt-0.5" />
                        <div className="flex flex-wrap items-center gap-1.5">
                          {rec.badge && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${rec.badgeClass}`}
                            >
                              {rec.badge}
                            </span>
                          )}
                          <span>{rec.text}</span>
                        </div>
                      </div>
                    ))}
                    {hasNoAction && (
                      <div className="flex items-start gap-2 text-xs text-emerald-200/90">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        <span>Semua bahan baku lainnya dalam kondisi aman.</span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* ML Predictions & Forecasts Grid */}
              {((aiData.mlPredictions && aiData.mlPredictions.length > 0) ||
                (aiData.mlForecasts && aiData.mlForecasts.length > 0)) && (
                <div className="pt-3 border-t border-white/10 grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* ML Predictions: Klasifikasi Risiko Stok */}
                  {aiData.mlPredictions && aiData.mlPredictions.length > 0 && (
                    <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-brand-accent">
                          Prediksi Status Stok (ML)
                        </span>
                        <span className="text-[10px] text-white/60">
                          {aiData.mlPredictions.length} item
                        </span>
                      </div>
                      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                        {aiData.mlPredictions.map((pred, idx) => {
                          const st = String(pred.status || '').toLowerCase();
                          const badgeClass =
                            st === 'habis'
                              ? 'bg-red-500/20 text-red-200 border-red-400/30'
                              : st === 'menipis'
                              ? 'bg-amber-500/20 text-amber-200 border-amber-400/30'
                              : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30';
                          const conf = pred.probabilitas?.[st];
                          return (
                            <div
                              key={idx}
                              className="flex items-center justify-between gap-2 text-xs bg-black/20 rounded-xl px-3 py-2"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-white truncate">
                                  {pred.rasa || pred.nama_barang || `Item ${idx + 1}`}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {typeof conf === 'number' && (
                                  <span className="text-[10px] text-white/70 tabular-nums">
                                    {Math.round(conf * 100)}%
                                  </span>
                                )}
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${badgeClass}`}
                                >
                                  {pred.status || '-'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* ML Forecasts: Proyeksi Stok 7 Hari */}
                  {aiData.mlForecasts && aiData.mlForecasts.length > 0 && (
                    <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-brand-accent">
                          Proyeksi Stok 7 Hari (ML Forecast)
                        </span>
                        <span className="text-[10px] text-white/60">
                          {aiData.mlForecasts.length} item
                        </span>
                      </div>
                      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                        {aiData.mlForecasts.map((fc, idx) => {
                          const st = String(fc.predicted_status || '').toLowerCase();
                          const unitLabel = fc.unit || fc.satuan || 'pcs';
                          const badgeClass =
                            st === 'habis'
                              ? 'bg-red-500/20 text-red-200 border-red-400/30'
                              : st === 'menipis'
                              ? 'bg-amber-500/20 text-amber-200 border-amber-400/30'
                              : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30';
                          return (
                            <div
                              key={fc.id_barang || idx}
                              className="flex items-center justify-between gap-2 text-xs bg-black/20 rounded-xl px-3 py-2"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-white truncate">
                                  {fc.nama_barang || fc.id_barang || `Item ${idx + 1}`}
                                </p>
                                <p className="text-[10px] text-white/60 tabular-nums">
                                  Min: {formatForecastStock(fc.batas_minimum, unitLabel)} {unitLabel}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-bold text-white tabular-nums">
                                  {formatForecastStock(fc.predicted_stock, unitLabel)} {unitLabel}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${badgeClass}`}
                                >
                                  {fc.predicted_status || '-'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Panel Interaktif Inventory Assistant Chatbot (POST /api/v1/assistant/chat) */}
          {chatOpen && (
            <div className="pt-4 mt-1 border-t border-white/15 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-brand-accent">
                  Asisten Inventaris AI (Tanya Jawab Stok Aktual)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Barang apa saja yang stoknya habis atau menipis?',
                    'Berapa sisa stok roti hijau pandan saat ini?',
                    'Apa rekomendasi belanja bahan hari ini?',
                  ].map((qChip) => (
                    <button
                      key={qChip}
                      type="button"
                      disabled={sendingChat}
                      onClick={() => handleAskAssistant(qChip)}
                      className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-50 text-[11px] text-white/90 border border-white/10 transition-colors"
                    >
                      {qChip}
                    </button>
                  ))}
                </div>
              </div>

              {chatMessages.length > 0 && (
                <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                  {chatMessages.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-brand-light/25 border border-brand-light/30 text-white ml-8'
                          : msg.isError
                          ? 'bg-red-950/50 border border-red-400/30 text-red-200 mr-4'
                          : 'bg-black/25 border border-white/10 text-brand-cream/95 mr-4'
                      }`}
                    >
                      <p>{msg.text}</p>
                      {Array.isArray(msg.actions) && msg.actions.length > 0 && (
                        <ul className="mt-2 pt-2 border-t border-white/10 space-y-1 text-[11px] text-white/80">
                          {msg.actions.slice(0, 3).map((act, aIdx) => (
                            <li key={aIdx} className="flex items-start gap-1.5">
                              <CheckCircle2 className="w-3 h-3 text-brand-light shrink-0 mt-0.5" />
                              <span>{act}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAskAssistant();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  maxLength={500}
                  disabled={sendingChat}
                  placeholder="Tanyakan kondisi stok bahan baku atau rekomendasi restock..."
                  className="flex-1 px-3.5 py-2 rounded-xl bg-black/30 border border-white/15 focus:outline-none focus:border-brand-accent text-xs text-white placeholder:text-white/45"
                />
                <button
                  type="submit"
                  disabled={sendingChat || chatInput.trim().length < 2}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-accent hover:bg-amber-400 disabled:opacity-50 text-xs font-bold text-slate-900 transition-colors shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sendingChat ? 'Mengirim...' : 'Kirim'}</span>
                </button>
              </form>
            </div>
          )}
        </div>
      </div>

      {/* 3. Horizontal Bar Chart: Penjualan per Menu Hari Ini */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xl font-bold text-slate-800">
              Penjualan per Menu Hari Ini
            </h3>
            <p className="text-xs sm:text-sm text-slate-500">
              Varian menu terlaris yang terjual di gerai Mardani Raya hari ini
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-brand-cream text-brand-dark flex items-center justify-center">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>

        {chartData.length === 0 ? (
          <p className="text-sm text-slate-400 py-8 text-center italic">
            Belum ada penjualan menu yang tercatat hari ini.
          </p>
        ) : (
          <div className="h-72 w-full pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 5, right: 30, left: 30, bottom: 5 }}
              >
                <XAxis
                  type="number"
                  tick={{ fontSize: 12, fill: '#64748B' }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  tick={{ fontSize: 12, fill: '#1E293B', fontWeight: 600 }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                  width={110}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(154, 195, 81, 0.1)' }}
                  formatter={(val) => [`${val} pcs`, 'Terjual']}
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderRadius: '12px',
                    border: '1px solid #E2E8F0',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
                    fontSize: '12px',
                    fontWeight: 600,
                  }}
                />
                <Bar dataKey="sales" radius={[0, 8, 8, 0]}>
                  {chartData.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={index === 0 ? '#9AC351' : index === 1 ? '#386438' : '#88AE43'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* 4. Riwayat Transaksi Terbaru (5 items) */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xl font-bold text-slate-800">
              Riwayat Transaksi Terbaru
            </h3>
            <p className="text-xs sm:text-sm text-slate-500">
              5 catatan pergerakan stok roti terakhir
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate('/riwayat')}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-dark hover:text-brand-lightHover transition-colors"
          >
            <span>Lihat Semua Riwayat</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {(!summaryData?.recentTransactions || summaryData.recentTransactions.length === 0) ? (
          <div className="p-8 text-center text-slate-400 text-sm italic">
            Belum ada riwayat transaksi terbaru.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-100">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-brand-creamLight border-b border-slate-100 text-slate-600 font-bold text-xs uppercase tracking-wider">
                  <th className="py-3 px-4">Waktu</th>
                  <th className="py-3 px-4">Jenis</th>
                  <th className="py-3 px-4 text-right">Total Roti</th>
                  <th className="py-3 px-4">Rincian</th>
                  <th className="py-3 px-4">Dicatat Oleh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summaryData?.recentTransactions?.map((trx) => (
                  <tr key={trx.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4 font-semibold text-slate-800 whitespace-nowrap text-xs">
                      {formatDateTimeIndo(trx.datetime)}
                    </td>
                    <td className="py-3 px-4">
                      {trx.type === 'masuk' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-300">
                          <ArrowDownLeft className="w-3 h-3 text-emerald-600" />
                          <span>Masuk</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-300">
                          <ArrowUpRight className="w-3 h-3 text-amber-600" />
                          <span>Keluar</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-black tabular-nums text-xs whitespace-nowrap">
                      <span
                        className={
                          trx.type === 'masuk'
                            ? 'text-emerald-700'
                            : 'text-slate-900'
                        }
                      >
                        {trx.type === 'masuk' ? `+${trx.totalQty}` : `-${trx.totalQty}`}{' '}
                        <span className="text-[10px] font-normal text-slate-500">pcs</span>
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-700 text-xs max-w-xs truncate">
                      {trx.details}
                    </td>
                    <td className="py-3 px-4 text-slate-600 text-xs whitespace-nowrap">
                      {trx.recordedBy || 'Budi Santoso'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
