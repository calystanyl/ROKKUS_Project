import React, { useCallback, useEffect, useState } from 'react';
import {
  ExternalLink,
  RefreshCw,
  ChartNoAxesCombined,
  Info,
  Sparkles,
} from 'lucide-react';
import ErrorState from '../components/ErrorState';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import { Skeleton } from '../components/Skeleton';
import { shouldSimulateLoadFail } from '../services/apiClient';
import {
  ANALYTICS_TABS,
  analyticsHealthUrl,
  analyticsUrl,
  findTab,
  normalizeBaseUrl,
} from '../utils/analyticsEmbed';

// Menggunakan URL analitik dari .env, dengan fallback port lokal 8503
const BASE_URL = normalizeBaseUrl(
  import.meta.env.VITE_ANALYTICS_URL || 'http://localhost:8503'
);

export default function DashboardAnalitik() {
  const [tabKey, setTabKey] = useState(ANALYTICS_TABS[0]?.key || '');
  const [reachable, setReachable] = useState(null);
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const checkServer = useCallback(async () => {
    setReachable(null);
    setFrameLoaded(false);
    setErrorMessage('');

    if (shouldSimulateLoadFail()) {
      setReachable(false);
      setErrorMessage('Gagal memuat data. Periksa koneksi lalu coba lagi.');
      return;
    }

    try {
      await fetch(analyticsHealthUrl(BASE_URL), {
        mode: 'no-cors',
        cache: 'no-store',
      });
      setReachable(true);
    } catch {
      setReachable(false);
      setErrorMessage(
        `Layanan Dashboard Analitik belum dapat dihubungi di ${BASE_URL}. Pastikan layanan analitik aktif lalu coba lagi.`
      );
    }
  }, []);

  useEffect(() => {
    checkServer();
  }, [checkServer]);

  const tab = ANALYTICS_TABS.length > 0 ? findTab(tabKey) : null;
  const src = tab ? analyticsUrl(BASE_URL, tab.path) : '';

  const selectTab = (key) => {
    if (key === tabKey) return;
    setFrameLoaded(false);
    setTabKey(key);
  };

  const handleRefreshFrame = () => {
    setFrameLoaded(false);
    checkServer();
  };

  const connectionStatus =
    reachable === true ? 'Aman' : reachable === false ? 'Habis' : 'Menipis';

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner (ROKKUS Style) */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Analitik Data Science
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FEF3C7] text-[#904D00] border border-amber-300">
              <Sparkles className="w-3 h-3 text-amber-600" />
              <span>Data Sintetis / Simulasi</span>
            </span>
            <StatusBadge
              status={
                reachable === true
                  ? 'Terhubung'
                  : reachable === false
                  ? 'Offline'
                  : 'Memeriksa...'
              }
              size="sm"
            />
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-800 tracking-tight flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-brand-cream text-brand-dark flex items-center justify-center shrink-0">
              <ChartNoAxesCombined className="w-5 h-5" />
            </span>
            <span className="truncate">Dashboard Analitik</span>
          </h1>

          <p className="text-xs sm:text-sm text-slate-500 mt-1 leading-relaxed">
            Eksplorasi kondisi stok, produk terlaris, pola penjualan harian, perputaran stok, dan tren harga bahan baku.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleRefreshFrame}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 hover:border-brand-dark hover:bg-slate-50 text-slate-700 font-semibold text-xs sm:text-sm transition-all active:scale-95"
          >
            <RefreshCw className={`w-4 h-4 ${reachable === null ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>

          <a
            href={analyticsUrl(BASE_URL, '', { embed: false })}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-brand-light hover:bg-brand-lightHover text-white font-bold text-xs sm:text-sm transition-all shadow-sm active:scale-95"
          >
            <span>Buka Dashboard Lengkap</span>
            <ExternalLink className="w-4 h-4 shrink-0" />
          </a>
        </div>
      </div>

      {/* Sumber Data Disclaimer Banner */}
      <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 text-amber-900 flex items-start gap-3 shadow-2xs">
        <Info className="w-5 h-5 shrink-0 text-amber-600 mt-0.5" />
        <div className="text-xs sm:text-sm leading-relaxed">
          <p className="font-bold">Informasi Sumber Data:</p>
          <p className="mt-0.5 text-amber-800">
            Seluruh grafik pada modul Data Science menggunakan dataset simulasi/sintetis dan referensi publik untuk kebutuhan analisis, bukan pengganti catatan stok atau transaksi aktual di gerai.
          </p>
        </div>
      </div>

      {/* Main Analytics Panel */}
      {ANALYTICS_TABS.length === 0 || !tab ? (
        <EmptyState
          title="Belum ada modul analitik"
          description="Daftar tampilan analisis Data Science belum tersedia saat ini."
          action={
            <button
              type="button"
              onClick={checkServer}
              className="px-4 py-2 bg-brand-light hover:bg-brand-lightHover text-white rounded-xl text-xs font-bold"
            >
              Muat Ulang
            </button>
          }
        />
      ) : reachable === false ? (
        <ErrorState
          message={
            errorMessage ||
            `Dashboard Analitik belum dapat dihubungi di ${BASE_URL}.`
          }
          onRetry={checkServer}
        />
      ) : (
        <div className="bg-white rounded-3xl p-4 sm:p-6 border border-slate-200/80 shadow-sm space-y-4">
          {/* ROKKUS Segmented Pill Tabs (scrollable on 390px) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Pilihan analisis"
              className="flex p-1.5 bg-brand-cream rounded-2xl gap-1 overflow-x-auto max-w-full"
            >
              {ANALYTICS_TABS.map((t) => {
                const active = t.key === tab.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => selectTab(t.key)}
                    className={`px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 shrink-0">
              <span
                className={`w-2 h-2 rounded-full ${
                  connectionStatus === 'Aman'
                    ? 'bg-emerald-500'
                    : connectionStatus === 'Habis'
                    ? 'bg-red-500'
                    : 'bg-amber-400 animate-pulse'
                }`}
              />
              <span className="font-semibold text-slate-700">{tab.label}</span>
            </div>
          </div>

          {/* Embedded Analytics Frame with ROKKUS Skeleton Loader */}
          <div className="relative rounded-2xl border border-slate-200/80 overflow-hidden bg-brand-creamLight/40">
            {(reachable === null || !frameLoaded) && (
              <div className="p-4 sm:p-6 space-y-4 bg-white">
                <div className="flex items-center justify-between gap-3">
                  <div className="space-y-2 flex-1">
                    <Skeleton className="h-5 w-44" />
                    <Skeleton className="h-3.5 w-64 max-w-full" />
                  </div>
                  <Skeleton className="h-8 w-24 rounded-full shrink-0" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <Skeleton className="h-24 w-full rounded-2xl" />
                  <Skeleton className="h-24 w-full rounded-2xl" />
                  <Skeleton className="h-24 w-full rounded-2xl" />
                </div>
                <Skeleton className="h-72 sm:h-80 w-full rounded-2xl" />
                <p className="text-xs text-center text-slate-400 font-medium">
                  Memuat tampilan {tab.label}...
                </p>
              </div>
            )}

            {reachable && src && (
              <iframe
                key={tab.key}
                title={`Analisis ${tab.label}`}
                src={src}
                onLoad={() => setFrameLoaded(true)}
                className={`w-full border-0 ${
                  frameLoaded ? 'block' : 'hidden'
                } h-[68vh] min-h-[460px] sm:min-h-[580px]`}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
