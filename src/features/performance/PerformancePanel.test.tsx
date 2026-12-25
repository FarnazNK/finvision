// apiConfig reads Vite's import.meta.env, which Jest's CommonJS build can't parse.
jest.mock('@/services/apiConfig', () => ({ API_BASE_URL: 'http://api.test' }));

import userEvent from '@testing-library/user-event';
import { renderWithProviders, screen } from '@/test/utils';
import { PerformancePanel } from './PerformancePanel';

const fetchMock = jest.fn();

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('PerformancePanel', () => {
  it('sends aligned synthetic valuations and shows the returned TWR and XIRR', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ timeWeightedReturn: 0.0812, moneyWeightedAnnualReturn: 0.0734, xirrUnavailableReason: null, periodReturns: Array(12).fill(0.006) }),
    });
    renderWithProviders(<PerformancePanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Calculate TWR and XIRR' }));

    expect(await screen.findByText('8.12%')).toBeInTheDocument();
    expect(screen.getByText('7.34%')).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://api.test/api/investment/performance');
    const body = JSON.parse(init.body);
    expect(body.flows[0]).toBe(0);
    expect(body.values).toHaveLength(body.dates.length);
    expect(body.flows).toHaveLength(body.dates.length);
    expect(body.flows.filter((f: number) => f !== 0)).toEqual([10_000, -5_000]);
    expect(screen.getByText('$10,000.00')).toBeInTheDocument();
  });

  it('shows why XIRR is unavailable', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ timeWeightedReturn: 0.05, moneyWeightedAnnualReturn: null, xirrUnavailableReason: 'ambiguous cash-flow signs', periodReturns: [0.05] }),
    });
    renderWithProviders(<PerformancePanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Calculate TWR and XIRR' }));
    expect(await screen.findByText('XIRR unavailable: ambiguous cash-flow signs.')).toBeInTheDocument();
  });

  it('reports an error instead of estimating results when the API fails', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({}) });
    renderWithProviders(<PerformancePanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Calculate TWR and XIRR' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('not available right now');
  });
});
