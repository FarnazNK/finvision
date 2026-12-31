import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { CalculatorPage } from '@/pages/CalculatorPage';
import { CurrencyRiskPage } from '@/pages/CurrencyRiskPage';
import { LedgerPage } from '@/pages/LedgerPage';
import { PricingPage } from '@/pages/PricingPage';
import { WorkbookProvider } from '@/features/ledger/WorkbookContext';
import { HowItWorksPage } from '@/pages/HowItWorksPage';
import { SystemHealthPage } from '@/pages/SystemHealthPage';
import { PageLoadError } from '@/pages/PageLoadError';

// Quant Lab brings the chart library, so only its visitors download it. After a new release
// an open tab can ask for a file that is gone, and then it offers a reload.
const PortfolioLabPage = lazy(() => import('@/pages/PortfolioLabPage')
  .then(page => ({ default: page.PortfolioLabPage }), () => ({ default: PageLoadError })));

export function App() {
  const location = useLocation();
  const pathname = location.pathname.replace(/\/+$/, '') || '/';

  useEffect(() => {
    const titles: Record<string, string> = {
      '/': 'Calculator',
      '/currency-risk': 'Currency risk',
      '/bills': 'Bills & Terms',
      '/pricing': 'Pricing',
      '/how-it-works': 'How we check our numbers',
      '/portfolio-lab': 'Quant Lab',
      '/system-health': 'System Health',
    };
    document.title = (titles[pathname] ?? 'Page not found') + ' | FinVision';
  }, [pathname]);
  const routes = (
      <Routes>
        <Route path="/" element={<CalculatorPage />} />
        <Route path="/currency-risk" element={<CurrencyRiskPage />} />
        <Route path="/bills" element={<LedgerPage />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/how-it-works" element={<HowItWorksPage />} />
        <Route path="/markets" element={<Navigate to="/" replace />} />
        <Route path="/portfolio-lab" element={<Suspense fallback={<p role="status">Loading Quant Lab…</p>}><PortfolioLabPage /></Suspense>} />
        <Route path="/research" element={<Navigate to="/" replace />} />
        <Route path="/system-health" element={<SystemHealthPage />} />
        <Route path="/auth" element={<Navigate to="/" replace />} />
        <Route path="/account" element={<Navigate to="/" replace />} />
        <Route path="/welcome" element={<Navigate to="/" replace />} />
        <Route path="/app" element={<Navigate to="/" replace />} />
        <Route path="/holdings" element={<Navigate to="/" replace />} />
        <Route path="/transactions" element={<Navigate to="/" replace />} />
        <Route path="/watchlist" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
  );

  return <WorkbookProvider><AppShell>{routes}</AppShell></WorkbookProvider>;
}
