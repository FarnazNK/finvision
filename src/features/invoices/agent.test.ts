jest.mock('@/services/apiConfig', () => ({ API_BASE_URL: 'http://api.test' }));

import { chooseCheck, readInputs } from './agent';

const plan = { today: '2026-01-01', through: '2026-01-31', opening: 0, delayDays: 7, delayedRef: '' };
const signal = new AbortController().signal;

it('applies CAD and date overrides locally and sends only selected question words', async () => {
  const question = 'I have C$12,000. Can I cover everything due next month for Acme?';
  expect(readInputs(question, plan)).toMatchObject({ opening: 1200000, through: '2026-02-28' });
  const request = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ tool: 'coverage' }) });
  global.fetch = request;
  expect(await chooseCheck(question, signal)).toEqual({ tool: 'coverage', ai: true });
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ question: 'i have can i cover everything due next month' });
});

it('falls back on invalid or unavailable AI and rejects unsupported amounts and advice', async () => {
  global.fetch = jest.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ tool: 'fx' }) })
    .mockRejectedValueOnce(new Error('offline'));
  const question = 'What if a customer pays two weeks late?';
  expect(readInputs(question, plan).delayDays).toBe(14);
  expect(await chooseCheck(question, signal)).toEqual({ tool: 'late', ai: false });
  expect(await chooseCheck('Which bill causes a gap?', signal)).toEqual({ tool: 'gap', ai: false });
  expect(() => readInputs('I have US$500', plan)).toThrow();
  await expect(chooseCheck('Should I buy dollars?', signal)).rejects.toThrow();
});

it('does not delay a receipt just because the question asks about cash after paying a supplier', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ tool: 'late' }) });
  const question = 'Will I have enough cash after I pay the supplier?';
  expect(await chooseCheck(question, signal)).toEqual({ tool: 'coverage', ai: false });
  expect(await chooseCheck('What if the customer pays after the bill is due?', signal))
    .toEqual({ tool: 'late', ai: true });
});

it('uses AI to identify receipt exposure and supports the suggested question offline', async () => {
  global.fetch = jest.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ tool: 'compare' }) })
    .mockRejectedValueOnce(new Error('offline'));
  expect(await chooseCheck('Which customer puts us at risk?', signal)).toEqual({ tool: 'compare', ai: true });
  expect(await chooseCheck('Which customer payment am I relying on most?', signal))
    .toEqual({ tool: 'compare', ai: false });
});
