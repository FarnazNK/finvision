import { renderWithProviders, screen } from '@/test/utils';

jest.mock('@/services/apiConfig', () => ({ API_BASE_URL: '' }));
jest.mock('@/pages/CurrencyRiskPage', () => ({ CurrencyRiskPage: () => null })); // it imports a raw .q file
jest.mock('@/pages/PortfolioLabPage', () => { throw new Error('The file is gone after a new release'); });

import { App } from './App';

test('a page file that cannot be downloaded offers a reload', async () => {
  renderWithProviders(<App />, { route: '/portfolio-lab' });
  expect(await screen.findByRole('button', { name: 'Reload' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'This page did not load' })).toBeInTheDocument();
});
