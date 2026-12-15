import { HashRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { AppShell } from '@/components/layout/AppShell';
import { FullPageSpinner } from '@/components/ui/Spinner';
import LoginPage from '@/pages/LoginPage';
import DashboardPage from '@/pages/DashboardPage';
import PengajuanPage from '@/pages/PengajuanPage';
import RiwayatPage from '@/pages/RiwayatPage';
import ApprovalPage from '@/pages/ApprovalPage';
import HrdPage from '@/pages/HrdPage';
import ProfilePage from '@/pages/ProfilePage';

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
              <Route path="/pengajuan" element={<PengajuanPage />} />
              <Route path="/riwayat" element={<RiwayatPage />} />
              <Route path="/approval" element={<ApprovalPage />} />
              <Route path="/hrd" element={<HrdPage />} />
              <Route path="/profil" element={<ProfilePage />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </HashRouter>
  );
}
