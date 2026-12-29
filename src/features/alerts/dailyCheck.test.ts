import { EMPTY, type Workbook } from '@/features/ledger/workbook';
import { dailyCheck, noEmail, type Account } from './dailyCheck';

const today = '2026-12-28';
const book = (opening: string): Workbook => ({ ...EMPTY, opening, minimum: '100', entries: [
  { id: 'a', name: 'Secret Supplier', type: 'bill', amount: '500', currency: 'CAD', due: '2027-01-05' }] });

function setup(accounts: Account[]) {
  return { list: async function* () { yield* accounts; },
    saveAlert: async (id: string, alert?: string) => { accounts.find(item => item.id === id)!.lastAlert = alert; } };
}

it('emails once per shortfall, without amounts or names, and clears when it is fixed', async () => {
  const accounts: Account[] = [{ id: '1', email: 'a@example.com', book: book('550') }, { id: '2', email: 'b@example.com', book: book('900') }];
  const send = jest.fn(async () => undefined);
  const run = () => dailyCheck(setup(accounts), { send }, {}, today, 'https://example.com');
  expect(await run()).toEqual({ checked: 2, sent: 1, failed: 0 });
  expect(await run()).toEqual({ checked: 2, sent: 0, failed: 0 });
  expect(JSON.stringify(send.mock.calls)).not.toMatch(/Secret|500|550/);
  accounts[0].book = book('900');
  await run();
  expect(accounts[0].lastAlert).toBeUndefined();
});

it('keeps going, and tries again the next day, when an email fails', async () => {
  const accounts: Account[] = [{ id: '1', email: 'a@example.com', book: book('550') }, { id: '2', email: 'b@example.com', book: book('900') }];
  expect(await dailyCheck(setup(accounts), noEmail, {}, today, '')).toEqual({ checked: 2, sent: 0, failed: 1 });
  expect(accounts[0].lastAlert).toBeUndefined();
});
