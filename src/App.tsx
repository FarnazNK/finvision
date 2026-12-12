import { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { OverviewPage } from '@/pages/OverviewPage';
import { HoldingsPage } from '@/pages/HoldingsPage';
import { MarketsPage } from '@/pages/MarketsPage';
import { TransactionsPage } from '@/pages/TransactionsPage';
import { WatchlistPage } from '@/pages/WatchlistPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { AuthPage } from '@/pages/AuthPage';
import { LandingPage } from '@/pages/LandingPage';
import { PortfolioLabPage } from '@/pages/PortfolioLabPage';
import { ResearchPage } from '@/pages/ResearchPage';
import { SystemHealthPage } from '@/pages/SystemHealthPage';
import { useMarketFeed } from '@/hooks/useMarketFeed';

export function App() {
  // Boots the simulated market feed; toggled by the live-feed UI control.
  useMarketFeed();
  const location = useLocation();
  // The marketing page is the front door; the dashboard lives at /app.
  const pathname = location.pathname.replace(/\/+$/, '') || '/';
  const isPublicRoute = pathname === '/' || pathname === '/welcome' || pathname === '/auth';

  useEffect(() => {
    const titles: Record<string, string> = {'/':'Investment analytics','/welcome':'Investment analytics','/app':'Overview','/holdings':'Holdings','/markets':'Market Explorer','/portfolio-lab':'Portfolio Lab','/research':'AI Research Analyst','/system-health':'System Health','/transactions':'Transactions','/watchlist':'Watchlist','/auth':'Account'};
    document.title = (titles[pathname] ?? 'Page not found') + ' | FinVision';
  }, [pathname]);
  const routes = (
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/welcome" element={<LandingPage />} />
        <Route path="/app" element={<OverviewPage />} />
        <Route path="/portfolio-lab" element={<PortfolioLabPage />} />
        <Route path="/research" element={<ResearchPage />} />
        <Route path="/system-health" element={<SystemHealthPage />} />
        <Route path="/holdings" element={<HoldingsPage />} />
        <Route path="/markets" element={<MarketsPage />} />
        <Route path="/transactions" element={<TransactionsPage />} />
        <Route path="/watchlist" element={<WatchlistPage />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
  );

  return isPublicRoute ? routes : <AppShell>{routes}</AppShell>;
}
