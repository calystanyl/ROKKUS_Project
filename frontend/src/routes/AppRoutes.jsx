
import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ROLES, FEATURES, FINANCE_PERMISSIONS } from '../config/constants';

import DashboardLayout from '../layouts/DashboardLayout';
import ProtectedRoute from './ProtectedRoute';

import Login from '../pages/Login';
import AksesDitolak from '../pages/AksesDitolak';
import DaftarStok from '../pages/DaftarStok';
import CatatTransaksi from '../pages/CatatTransaksi';
import RiwayatTransaksi from '../pages/RiwayatTransaksi';
import StokTopping from '../pages/StokTopping';
import Dashboard from '../pages/Dashboard';
import CatatanHarian from '../pages/CatatanHarian';
import KeuanganRekapBulanan from '../pages/KeuanganRekapBulanan';
import DashboardAnalitik from '../pages/DashboardAnalitik';
import ReferensiBahanBaku from '../pages/ReferensiBahanBaku';

// Index redirect based on logged in role
function RootRedirect() {
  const { user, isAuthenticated, loading } = useAuth();

  if (loading) return null;
  if (!isAuthenticated) return <Navigate to="/login" replace />;

  if (user?.role === ROLES.MANAJER) {
    return <Navigate to="/dashboard" replace />;
  }
  return <Navigate to="/daftar-stok" replace />;
}

export default function AppRoutes() {
  return (
    <Routes>
      {/* Public routes */}
      <Route path="/login" element={<Login />} />

      {/* Protected routes wrapped in main DashboardLayout */}
      <Route
        element={
          <ProtectedRoute>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<RootRedirect />} />
        <Route path="/akses-ditolak" element={<AksesDitolak />} />

        {/* Pemilik Only routes (Full Access) */}
        <Route
          path="/daftar-stok"
          element={
            <ProtectedRoute allowedRoles={[ROLES.PEMILIK]}>
              <DaftarStok />
            </ProtectedRoute>
          }
        />
        <Route
          path="/catat-transaksi"
          element={
            <ProtectedRoute allowedRoles={[ROLES.PEMILIK]}>
              <CatatTransaksi />
            </ProtectedRoute>
          }
        />

        <Route
          path="/dashboard-analitik"
          element={
            <ProtectedRoute allowedRoles={[ROLES.PEMILIK, ROLES.MANAJER]}>
              <DashboardAnalitik />
            </ProtectedRoute>
          }
        />

        {/* Shared routes (Pemilik & Manajer) */}
        <Route
          path="/riwayat"
          element={
            <ProtectedRoute allowedRoles={[ROLES.PEMILIK, ROLES.MANAJER]}>
              <RiwayatTransaksi />
            </ProtectedRoute>
          }
        />
        <Route
          path="/stok-topping"
          element={
            <ProtectedRoute allowedRoles={[ROLES.PEMILIK, ROLES.MANAJER]}>
              <StokTopping />
            </ProtectedRoute>
          }
        />
        <Route
          path="/referensi-bahan-baku"
          element={
            <ProtectedRoute allowedRoles={[ROLES.PEMILIK, ROLES.MANAJER]}>
              <ReferensiBahanBaku />
            </ProtectedRoute>
          }
        />

        {/* Manajer Only routes (View-Only) */}
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute allowedRoles={[ROLES.MANAJER]}>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/analitik"
          element={
            <ProtectedRoute allowedRoles={[ROLES.MANAJER]}>
              <DashboardAnalitik />
            </ProtectedRoute>
          }
        />

        {/* Finance & Daily Note routes (Gated by VITE_ENABLE_FINANCE) */}
        {FEATURES.FINANCE && (
          <>
            <Route
              path="/catatan-harian"
              element={
                <ProtectedRoute
                  allowedRoles={FINANCE_PERMISSIONS.DAILY_NOTE_VIEW_ROLES}
                >
                  <CatatanHarian />
                </ProtectedRoute>
              }
            />
            <Route
              path="/keuangan/rekap-bulanan"
              element={
                <ProtectedRoute
                  allowedRoles={FINANCE_PERMISSIONS.FINANCE_VIEW_ROLES}
                >
                  <KeuanganRekapBulanan />
                </ProtectedRoute>
              }
            />
            <Route
              path="/keuangan/omzet"
              element={
                <Navigate to="/keuangan/rekap-bulanan" replace />
              }
            />
            <Route
              path="/keuangan/arus-kas"
              element={
                <Navigate to="/keuangan/rekap-bulanan" replace />
              }
            />
            <Route
              path="/keuangan/laba-rugi"
              element={
                <Navigate to="/keuangan/rekap-bulanan" replace />
              }
            />
          </>
        )}
      </Route>

      {/* Fallback to root */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
