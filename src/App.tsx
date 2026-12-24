import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { MarketsPage } from '@/pages/MarketsPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { AuthPage } from '@/pages/AuthPage';
import { AccountPage } from '@/pages/AccountPage';
import { PortfolioLabPage } from '@/pages/PortfolioLabPage';
import { ResearchPage } from '@/pages/ResearchPage';
import { SystemHealthPage } from '@/pages/SystemHealthPage';

export function App() {
  const location = useLocation();
  const pathname = location.pathname.replace(/\/+$/, '') || '/';
  const isPublicRoute = pathname === '/auth';

  useEffect(() => {
    const titles: Record<string, string> = {
      '/': 'Market Explorer',
      '/markets': 'Market Explorer',
      '/portfolio-lab': 'Quant Lab',
      '/research': 'AI Research Analyst',
      '/system-health': 'System Health',
      '/auth': 'Sign in',
      '/account': 'Account',
    };
    document.title = (titles[pathname] ?? 'Page not found') + ' | FinVision';
  }, [pathname]);
  const routes = (
      <Routes>
        <Route path="/" element={<MarketsPage />} />
        <Route path="/markets" element={<MarketsPage />} />
        <Route path="/portfolio-lab" element={<PortfolioLabPage />} />
        <Route path="/research" element={<ResearchPage />} />
        <Route path="/system-health" element={<SystemHealthPage />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/welcome" element={<Navigate to="/" replace />} />
        <Route path="/app" element={<Navigate to="/" replace />} />
        <Route path="/holdings" element={<Navigate to="/" replace />} />
        <Route path="/transactions" element={<Navigate to="/" replace />} />
        <Route path="/watchlist" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
  );

  return isPublicRoute ? routes : <AppShell>{routes}</AppShell>;
}
