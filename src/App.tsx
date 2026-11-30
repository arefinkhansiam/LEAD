import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { AppLayout } from '@/components/layout/AppLayout';
import { AuthPage } from '@/pages/AuthPage';
import { PageSkeleton } from '@/components/ui/Skeleton';

const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const AllLeadsPage = lazy(() =>
  import('@/pages/AllLeadsPage').then((m) => ({ default: m.AllLeadsPage }))
);
const AddLeadPage = lazy(() =>
  import('@/pages/AddLeadPage').then((m) => ({ default: m.AddLeadPage }))
);
const AiResearchPage = lazy(() =>
  import('@/pages/AiResearchPage').then((m) => ({ default: m.AiResearchPage }))
);
const LeadProfilePage = lazy(() =>
  import('@/pages/LeadProfilePage').then((m) => ({ default: m.LeadProfilePage }))
);
const OutreachCenterPage = lazy(() =>
  import('@/pages/OutreachCenterPage').then((m) => ({ default: m.OutreachCenterPage }))
);
const ConversationsPage = lazy(() =>
  import('@/pages/ConversationsPage').then((m) => ({ default: m.ConversationsPage }))
);
const FollowupsPage = lazy(() =>
  import('@/pages/FollowupsPage').then((m) => ({ default: m.FollowupsPage }))
);
const PipelinePage = lazy(() =>
  import('@/pages/PipelinePage').then((m) => ({ default: m.PipelinePage }))
);
const AnalyticsPage = lazy(() =>
  import('@/pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage }))
);
const BusinessProfilePage = lazy(() =>
  import('@/pages/BusinessProfilePage').then((m) => ({ default: m.BusinessProfilePage }))
);
const SettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

function ProtectedShell({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--bg)] p-8">
        <PageSkeleton />
      </div>
    );
  }
  if (!user) {
    return <AuthPage />;
  }
  return (
    <AppLayout>
      <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
    </AppLayout>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route
                path="/"
                element={
                  <ProtectedShell>
                    <DashboardPage />
                  </ProtectedShell>
                }
              />
              <Route
                path="/leads"
                element={
                  <ProtectedShell>
                    <AllLeadsPage />
                  </ProtectedShell>
                }
              />
              <Route
                path="/leads/new"
                element={
                  <ProtectedShell>
                    <AddLeadPage />
                  </ProtectedShell>
                }
              />
              <Route
                path="/leads/:id"
                element={
                  <ProtectedShell>
                    <LeadProfilePage />
                  </ProtectedShell>
                }
              />
              <Route
                path="/research"
                element={
                  <ProtectedShell>
                    <AiResearchPage />
                  </ProtectedShell>
                }
              />
              <Route
                path="/outreach"
                element={
                  <ProtectedShell>
                    <OutreachCenterPage />
                  </ProtectedShell>
                }
              />
              <Route
                path="/conversations"
                element={
                  <ProtectedShell>
                    <ConversationsPage />
                  </ProtectedShell>
                }
              />
              <Route
                path="/followups"
                element={
                  <ProtectedShell>
                    <FollowupsPage />
                  </ProtectedShell>
                }
              />
              <Route
                path="/pipeline"
                element={
                  <ProtectedShell>
                    <PipelinePage />
                  </ProtectedShell>
                }
              />
              <Route
                path="/analytics"
                element={
                  <ProtectedShell>
                    <AnalyticsPage />
                  </ProtectedShell>
                }
              />
              <Route
                path="/business-profile"
                element={
                  <ProtectedShell>
                    <BusinessProfilePage />
                  </ProtectedShell>
                }
              />
              <Route
                path="/settings"
                element={
                  <ProtectedShell>
                    <SettingsPage />
                  </ProtectedShell>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
          <Toaster richColors position="bottom-right" />
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
