
import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, RefreshCw, TrendingUp } from 'lucide-react';
import ErrorState from '../components/ErrorState';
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

// Dashboard Analitik (Data Science, Streamlit) ditampilkan lewat iframe.
export default function DashboardAnalitik() {
  const [tabKey, setTabKey] = useState(ANALYTICS_TABS[0].key);
  const [reachable, setReachable] = useState(null);
  const [frameLoaded, setFrameLoaded] = useState(false);

  const checkServer = useCallback(async () => {
    setReachable(null);

    try {
      await fetch(analyticsHealthUrl(BASE_URL), {
        mode: 'no-cors',
        cache: 'no-store',
      });
      setReachable(true);
    } catch {
      setReachable(false);
    }
  }, []);

  useEffect(() => {
    checkServer();
  }, [checkServer]);

  const tab = findTab(tabKey);
  const src = analyticsUrl(BASE_URL, tab.path);

  const selectTab = (key) => {
    setFrameLoaded(false);
    setTabKey(key);
  };

  return (
    <div className="space-y-5 pb-8">
      <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <TrendingUp className="w-4 h-4 text-brand-light" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Data Science
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
              Data Sintetis
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-800">
            Dashboard Analitik
          </h1>

          <p className="text-sm text-slate-500 mt-0.5">
            Analisis stok, penjualan, perputaran, dan harga bahan baku.
            Angka berasal dari dataset simulasi, bukan stok aktual.
          </p>
        </div>

        <a
          href={analyticsUrl(BASE_URL, '', { embed: false })}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-all"
        >
          <ExternalLink className="w-4 h-4" />
          <span>Buka dashboard lengkap</span>
        </a>
      </div>

      <div
        role="tablist"
        aria-label="Pilihan analisis"
        className="flex flex-wrap gap-2"
      >
        {ANALYTICS_TABS.map((t) => {
          const active = t.key === tabKey;

          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectTab(t.key)}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                active
                  ? 'bg-brand-light text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {reachable === false ? (
        <ErrorState
          message={`Dashboard Analitik belum dapat dihubungi di ${BASE_URL}. Pastikan aplikasi Streamlit sedang berjalan (folder data/data-science/rokkus-dashboard, perintah: streamlit run app.py) dan alamatnya sesuai VITE_ANALYTICS_URL.`}
          onRetry={checkServer}
        />
      ) : (
        <div className="relative bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          {(reachable === null || !frameLoaded) && (
            <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-slate-500 bg-white/80 z-10 pointer-events-none">
              <RefreshCw className="w-5 h-5 animate-spin" />
              <span>Memuat {tab.label}...</span>
            </div>
          )}

          {reachable && (
            <iframe
              key={tab.key}
              title={`Analisis ${tab.label}`}
              src={src}
              onLoad={() => setFrameLoaded(true)}
              className="w-full block border-0"
              style={{ height: 'calc(100vh - 17rem)', minHeight: 560 }}
            />
          )}
        </div>
      )}
    </div>
  );
}
