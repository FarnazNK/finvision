// apiConfig reads Vite's import.meta.env, which Jest's CommonJS build can't parse.
jest.mock('@/services/apiConfig', () => ({ API_BASE_URL: 'http://api.test' }));

import userEvent from '@testing-library/user-event';
import { fireEvent, within } from '@testing-library/react';
import { renderWithProviders, screen } from '@/test/utils';
import { CurrencyRiskCard } from './CurrencyRiskCard';

const fetchMock = jest.fn();
const asset = (totalReturn: number, maxDrawdown: number) => ({ totalReturn, maxDrawdown, annualizedVolatility: 0.04 });
const report = {
  dataMode: 'published', baseCurrency: 'CAD', dates: ['2025-12-29', '2026-12-24'],
  risk: { assets: { 'USD/CAD': asset(0.05, -0.03), 'EUR/CAD': asset(-0.05, -0.06), 'GBP/CAD': asset(-0.01, -0.04) } },
};
const row = (name: RegExp) => within(screen.getByRole('row', { name }));

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, json: async () => report });
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('CurrencyRiskCard', () => {
  it('scales the published drop by the amount and compares it with the limit', async () => {
    renderWithProviders(<CurrencyRiskCard />);
    expect(await screen.findByRole('row', { name: /Euro/ })).toBeInTheDocument();
    expect(row(/Euro/).getByText('CA$300.00')).toBeInTheDocument();
    expect(row(/Euro/).getByText('Above your limit')).toBeInTheDocument();
    // Exactly at the limit is still within it.
    expect(row(/British pound/).getByText('CA$200.00')).toBeInTheDocument();
    expect(row(/British pound/).getByText('Within your limit')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Your amount (CAD)'), { target: { value: '1000' } });
    expect(row(/Euro/).getByText('CA$60.00')).toBeInTheDocument();
    expect(row(/Euro/).getByText('Within your limit')).toBeInTheDocument();
  });

  it('does not send the amount or limit unless a question is asked', async () => {
    renderWithProviders(<CurrencyRiskCard />);
    await screen.findByRole('row', { name: /Euro/ });
    fireEvent.change(screen.getByLabelText('Your amount (CAD)'), { target: { value: '98765' } });
    await userEvent.selectOptions(screen.getByLabelText('Look back'), '90');
    await screen.findByRole('row', { name: /Euro/ });
    expect(await screen.findByText(/2025-12-29 to 2026-12-24/)).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'http://api.test/api/analytics/published-fx-risk?days=365',
      'http://api.test/api/analytics/published-fx-risk?days=90',
    ]);
    expect(fetchMock.mock.calls.every(([, init]) => init.body === undefined)).toBe(true);
  });

  it('answers a suggested question and clears it when an input changes', async () => {
    renderWithProviders(<CurrencyRiskCard showChat />);
    await screen.findByRole('row', { name: /Euro/ });
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({
      answer: 'The euro would have cost you 300.00 CAD, above your limit.', model: 'cloudflare:test',
      citations: [{ kind: 'metric', ref: 'fx_loss_check' }],
    }) });
    await userEvent.click(screen.getByRole('button', { name: 'Explain my result' }));
    expect(await screen.findByText(/The euro would have cost you/)).toBeInTheDocument();
    expect(screen.getByText(/FinVision calculated the numbers/)).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe('http://api.test/api/insights/currency-risk');
    expect(JSON.parse(init.body)).toEqual({ question: 'Explain my result', amount: 5000, limit: 200, days: 365 });

    fireEvent.change(screen.getByLabelText('Your amount (CAD)'), { target: { value: '10' } });
    expect(screen.queryByText(/The euro would have cost you/)).not.toBeInTheDocument();
  });

  it('sends earlier questions with a follow-up, and forgets them on Start over', async () => {
    renderWithProviders(<CurrencyRiskCard showChat />);
    await screen.findByRole('row', { name: /Euro/ });
    const reply = (extra = {}) => fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({
      answer: 'Facts.', model: 'cloudflare:test', citations: [], ...extra }) });
    const box = screen.getByLabelText('Ask about your result');
    const body = () => JSON.parse(fetchMock.mock.calls[fetchMock.mock.calls.length - 1][1].body);

    reply({ steps: [{ agent: 'Planner', did: 'Chose who should answer' }] });
    await userEvent.click(screen.getByRole('button', { name: 'Explain my result' }));
    expect(await screen.findByText('Planner:')).toBeInTheDocument();
    expect(body().history).toBeUndefined();

    reply({ guardrail: 'refused:advice', model: 'guardrail' });
    await userEvent.type(box, 'and should I sell?{Enter}');
    await screen.findByText('Not something FinVision can advise on');
    expect(body().history).toEqual(['Explain my result']);

    reply();
    await userEvent.clear(box);
    await userEvent.type(box, 'and the pound?{Enter}');
    await screen.findByText(/You asked: and the pound\?/);
    expect(body().history).toEqual(['Explain my result']); // the refused one is not remembered

    await userEvent.click(screen.getByRole('button', { name: 'Start over' }));
    reply();
    await userEvent.type(box, 'explain it{Enter}');
    await screen.findByText(/You asked: explain it/);
    expect(body().history).toBeUndefined();
  });

  it('sends a typed question with Enter', async () => {
    renderWithProviders(<CurrencyRiskCard showChat />);
    await screen.findByRole('row', { name: /Euro/ });
    expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled();
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ answer: 'I can only answer questions about this check.', model: 'guardrail', guardrail: 'refused:off_topic', citations: [] }) });
    await userEvent.type(screen.getByLabelText('Ask about your result'), 'How risky is the yen?{Enter}');
    expect(await screen.findByText('Outside what FinVision covers')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).question).toBe('How risky is the yen?');
  });

  it('keeps the table when an answer fails', async () => {
    renderWithProviders(<CurrencyRiskCard showChat />);
    await screen.findByRole('row', { name: /Euro/ });
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({}) });
    await userEvent.click(screen.getByRole('button', { name: 'Explain my result' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('answer is unavailable');
    expect(screen.getByRole('row', { name: /Euro/ })).toBeInTheDocument();
  });

  it('asks for valid values instead of showing a result', async () => {
    renderWithProviders(<CurrencyRiskCard />);
    await screen.findByRole('row', { name: /Euro/ });
    fireEvent.change(screen.getByLabelText('Your amount (CAD)'), { target: { value: '' } });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Enter an amount');
  });

  it.each([
    ['the API fails', { ok: false, json: async () => ({}) }],
    ['the data is not published data', { ok: true, json: async () => ({ ...report, dataMode: 'synthetic' }) }],
  ])('shows no numbers when %s, and can retry', async (_, response) => {
    fetchMock.mockResolvedValueOnce(response);
    renderWithProviders(<CurrencyRiskCard />);
    expect(await screen.findByRole('alert')).toHaveTextContent('The rates are not available right now.');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('row', { name: /Euro/ })).toBeInTheDocument();
  });
});
