import { lazy, Suspense, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { AnimateUIProvider } from '@animate-ui/react/provider';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ToastProvider } from '@/context/ToastContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { WelcomeMotionProvider } from '@/context/WelcomeMotionContext';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { WelcomeSplash } from '@/components/layout/WelcomeSplash';
import { ErrorAlert, LoadingState } from '@/components/common/StatusUI';

const AppShell = lazy(() =>
  import('@/components/layout/AppShell').then((m) => ({ default: m.AppShell })),
);
const LoginPage = lazy(() =>
  import('@/pages/LoginPage').then((m) => ({ default: m.LoginPage })),
);

const HomePage = lazy(() => import('@/pages/HomePage').then((m) => ({ default: m.HomePage })));
const AllActivitiesPage = lazy(() =>
  import('@/pages/AllActivitiesPage').then((m) => ({ default: m.AllActivitiesPage })),
);
const CategoryPage = lazy(() => import('@/pages/CategoryPage').then((m) => ({ default: m.CategoryPage })));
const ActivitiesPage = lazy(() =>
  import('@/pages/ActivitiesPage').then((m) => ({ default: m.ActivitiesPage })),
);
const DetailPage = lazy(() => import('@/pages/DetailPage').then((m) => ({ default: m.DetailPage })));
const AdminCategoriesPage = lazy(() =>
  import('@/pages/admin/AdminCategoriesPage').then((m) => ({ default: m.AdminCategoriesPage })),
);
const AdminChecklistPage = lazy(() =>
  import('@/pages/admin/AdminChecklistPage').then((m) => ({ default: m.AdminChecklistPage })),
);
const AdminDocumentsPage = lazy(() =>
  import('@/pages/admin/AdminDocumentsPage').then((m) => ({ default: m.AdminDocumentsPage })),
);
const AdminUsersPage = lazy(() =>
  import('@/pages/admin/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage })),
);
const AdminLogsPage = lazy(() =>
  import('@/pages/admin/AdminLogsPage').then((m) => ({ default: m.AdminLogsPage })),
);

function AdminRoute({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth();
  if (!isAdmin) {
    return <ErrorAlert message="Anda tidak memiliki hak akses ke halaman ini." />;
  }
  return <>{children}</>;
}

function ManagerRoute({ children }: { children: ReactNode }) {
  const { canManage } = useAuth();
  if (!canManage) {
    return <ErrorAlert message="Anda tidak memiliki hak akses ke halaman ini." />;
  }
  return <>{children}</>;
}

function AuthenticatedApp() {
  const { booting, bootError, user } = useAuth();

  if (booting) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background">
        <LoadingState label="Memuat ARSITA..." />
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <ErrorAlert message={`Tidak dapat memuat aplikasi: ${bootError}`} />
      </div>
    );
  }

  if (!user) {
    return (
      <Suspense fallback={<LoadingState label="Memuat halaman masuk..." />}>
        <LoginPage />
      </Suspense>
    );
  }

  return (
    <>
      <WelcomeSplash />
      <HashRouter>
        <Suspense fallback={<LoadingState label="Memuat ARSITA..." />}>
          <AppShell>
            <Suspense fallback={<LoadingState />}>
              <Routes>
              <Route path="/home" element={<HomePage />} />
              <Route path="/kegiatan" element={<AllActivitiesPage />} />
              <Route path="/kategori/:id" element={<CategoryPage />} />
              <Route path="/sub/:id" element={<ActivitiesPage />} />
              <Route path="/kegiatan/:id" element={<DetailPage />} />
              <Route
                path="/admin/kategori"
                element={
                  <ManagerRoute>
                    <AdminCategoriesPage />
                  </ManagerRoute>
                }
              />
              <Route
                path="/admin/checklist/:id"
                element={
                  <ManagerRoute>
                    <AdminChecklistPage />
                  </ManagerRoute>
                }
              />
              <Route
                path="/admin/dokumen"
                element={
                  <ManagerRoute>
                    <AdminDocumentsPage />
                  </ManagerRoute>
                }
              />
              <Route
                path="/admin/pic"
                element={
                  <AdminRoute>
                    <AdminUsersPage />
                  </AdminRoute>
                }
              />
              <Route
                path="/admin/log"
                element={
                  <AdminRoute>
                    <AdminLogsPage />
                  </AdminRoute>
                }
              />
                <Route path="*" element={<Navigate to="/home" replace />} />
              </Routes>
            </Suspense>
          </AppShell>
        </Suspense>
      </HashRouter>
    </>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AnimateUIProvider tempo={0.9} checkAnimation="draw">
        <TooltipProvider>
          <ThemeProvider>
            <ToastProvider>
              <WelcomeMotionProvider>
                <AuthProvider>
                  <AuthenticatedApp />
                </AuthProvider>
              </WelcomeMotionProvider>
            </ToastProvider>
          </ThemeProvider>
        </TooltipProvider>
      </AnimateUIProvider>
    </MotionConfig>
  );
}

export default App;
