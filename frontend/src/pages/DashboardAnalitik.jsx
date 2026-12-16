import React from 'react';

export default function DashboardAnalitik() {
  const dashboardUrl =
    import.meta.env.VITE_STREAMLIT_URL || 'http://localhost:8502';

  const embeddedDashboardUrl =
    `${dashboardUrl}${dashboardUrl.includes('?') ? '&' : '?'}embed=true`;

  return (
    <div className="w-full space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-brand-dark">
          Dashboard Analitik
        </h1>
        <p className="text-sm text-gray-600 mt-1">
          Visualisasi dan analisis data operasional ROKKUS.
        </p>
      </div>

      <div className="w-full bg-white rounded-xl border border-gray-200 overflow-hidden">
        <iframe
          title="Dashboard Analitik ROKKUS"
          src={embeddedDashboardUrl}
          className="w-full border-0"
          style={{ height: 'calc(100vh - 190px)', minHeight: '650px' }}
          allow="fullscreen"
        />
      </div>
    </div>
  );
}
