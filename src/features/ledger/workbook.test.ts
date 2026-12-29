import type { Dataset } from '@/services/marketDatasets';
import { browserStore } from './storage';
import { EMPTY, example, markPaid, undoPaid, type Workbook } from './workbook';

const today = '2026-12-28';
const USD = { series: 'FXUSDCAD', source: 'Bank of Canada', frequency: 'daily', freshness: 'recent', sourceUrl: '', observations: [{ date: today, value: 1.4 }] } as unknown as Dataset;
const book: Workbook = { ...EMPTY, opening: '5000', minimum: '100', entries: [
  { id: 'a', name: 'Supplier', type: 'bill', amount: '1000', currency: 'USD', due: '2027-01-05' },
  { id: 'b', name: 'Client', type: 'receipt', amount: '250.50', currency: 'CAD', due: '2027-01-06' },
  { id: 'r', name: 'Rent', type: 'bill', amount: '900', currency: 'CAD', due: '2027-01-31', repeat: 'monthly', day: 31 },
] };

it('moves the balance when a bill is paid or a payment arrives, and undoes it', () => {
  const paid = markPaid(book, 'a', { USD }, today);
  expect(paid.opening).toBe('3600');
  expect(paid.entries.map(entry => entry.id)).toEqual(['b', 'r']);
  expect(markPaid(paid, 'b', {}, today).opening).toBe('3850.50');
  const back = undoPaid(paid, paid.paid[0].id);
  expect(back.opening).toBe('5000');
  expect(back.entries).toHaveLength(3);
  expect(back.paid).toEqual([]);
});

it('moves a repeating bill to its next date, and undo restores it', () => {
  const paid = markPaid(book, 'r', {}, today);
  expect(paid.opening).toBe('4100');
  expect(paid.entries[2].due).toBe('2027-02-28');
  expect(markPaid(paid, 'r', {}, today).entries[2].due).toBe('2027-03-31');
  expect(undoPaid(paid, paid.paid[0].id)).toMatchObject({ opening: '5000', entries: book.entries });
});

it('refuses a payment the balance cannot cover', () => {
  expect(() => markPaid({ ...book, opening: '10' }, 'r', {}, today)).toThrow('Your balance is lower');
});

it('saves to this browser and ignores damaged data', async () => {
  await browserStore.save(book);
  expect(await browserStore.load()).toEqual(book);
  localStorage.setItem('finvision.workbook.v1', '{"version":1,"entries":"x"}');
  expect(await browserStore.load()).toBeUndefined();
  await browserStore.save(example(today));
  expect((await browserStore.load())?.entries).toHaveLength(7);
  await browserStore.clear();
  expect(await browserStore.load()).toBeUndefined();
});
