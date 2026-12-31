import { renderWithProviders, screen } from '@/test/utils';

// apiConfig reads Vite's import.meta.env, which Jest's CommonJS build can't parse.
jest.mock('@/services/apiConfig', () => ({ API_BASE_URL: '' }));
jest.mock('@/pages/CurrencyRiskPage', () => ({ CurrencyRiskPage: () => null })); // it imports a raw .q file
jest.mock('@/pages/PortfolioLabPage', () => ({ PortfolioLabPage: () => <h1>Practice portfolio</h1> }));

import { App } from './App';

test('Quant Lab loads when it is opened', async () => {
  renderWithProviders(<App />, { route: '/portfolio-lab' });
  expect(screen.getByText('Loading Quant Lab…')).toBeInTheDocument();
  expect(await screen.findByRole('heading', { name: 'Practice portfolio' })).toBeInTheDocument();
});
