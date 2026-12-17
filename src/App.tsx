import { lazy, Suspense, type ReactNode } from 'react';
import { HashRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { AppShell } from '@/components/layout/AppShell';
import { FullPageSpinner } from '@/components/ui/Spinner';
import LoginPage from '@/pages/LoginPage';
import DashboardPage from '@/pages/DashboardPage';

// Halaman sekunder dimuat saja saat dibuka (code splitting).
const PengajuanPage = lazy(() => import('@/pages/PengajuanPage'));
const RiwayatPage = lazy(() => import('@/pages/RiwayatPage'));
const ApprovalPage = lazy(() => import('@/pages/ApprovalPage'));
const HrdPage = lazy(() => import('@/pages/HrdPage'));
const ProfilePage = lazy(() => import('@/pages/ProfilePage'));

function lazyPage(element: ReactNode) {
  return <Suspense fallback={<FullPageSpinner />}>{element}</Suspense>;
}

function ProtectedRoute() {
  const { profile, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (!profile) return <Navigate to="/login" replace />;
  return <Outlet />;
}

function GuestRoute() {
  const { profile, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (profile) return <Navigate to="/" replace />;
  return <Outlet />;
}

export default function App() {
  return (
    <HashRouter>
      <AuthProvider>
        <Routes>
          <Route element={<GuestRoute />}>
            <Route path="/login" element={<LoginPage />} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route element={<AppShell />}>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/pengajuan" element={lazyPage(<PengajuanPage />)} />
              <Route path="/riwayat" element={lazyPage(<RiwayatPage />)} />
              <Route path="/approval" element={lazyPage(<ApprovalPage />)} />
              <Route path="/hrd" element={lazyPage(<HrdPage />)} />
              <Route path="/profil" element={lazyPage(<ProfilePage />)} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </HashRouter>
  );
}
