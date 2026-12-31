jest.mock('@/services/apiConfig', () => ({ API_BASE_URL: 'http://api.test' }));
import { runAgent, type Trail } from '@/features/wayout/agent';
import type { Facts } from '@/features/wayout/plan';
import { browserAudit as audit, KEEP, type AuditRun } from './audit';

const run = (id: string, more: Partial<AuditRun> = {}): AuditRun => ({ id, at: '2026-12-31T15:00:00.000Z', by: 'ai', company: 'example',
  steps: [{ text: 'Tested: pay Hengda 45 days later', result: 'Rejected: a newer signed paper replaces this one.', good: false }], ended: 'Finished.',
  plan: { text: 'Pay Hengda 14 days later', costCents: 66318, paper: 'Amendment', quote: 'up to 14 days' }, ...more });
const approved = { choice: 'approved', by: 'Sam Lee', at: '2026-12-31T15:01:00.000Z' } as const;

beforeEach(() => localStorage.clear());

it('keeps every step and rejection, newest run first', () => {
  audit.save(run('a', { steps: [], ended: 'Did not finish.' }));
  audit.save(run('a'));
  audit.save(run('b'));
  expect(audit.list().map(item => item.id)).toEqual(['b', 'a']);
  expect(audit.list()[1].steps[0].result).toMatch('Rejected');
});

it('records who decided, once, and nothing can change it afterwards', () => {
  audit.save(run('a'));
  expect(audit.decide('a', { ...approved, by: '  ' })).toBe(false);
  expect(audit.decide('a', approved)).toBe(true);
  expect(audit.decide('a', { ...approved, choice: 'rejected' })).toBe(false);
  expect(audit.save(run('a', { steps: [] }))).toBe(false);
  expect(audit.list()[0]).toMatchObject({ decision: approved, steps: [{}] });
});

it('takes a decision only on a saved run with a plan', () => {
  audit.save(run('a', { plan: undefined }));
  expect(audit.decide('a', approved)).toBe(false);
  expect(audit.decide('missing', approved)).toBe(false);
});

it('shows a reply the server refused as a rejected step', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ next: { tool: 'finish' }, reason: null, refused: 1 }) });
  const seen: Trail[][] = [];
  await runAgent({ entries: [], documents: [], today: '2026-12-31' } as unknown as Facts, {}, trail => seen.push(trail), new AbortController().signal);
  expect(seen).toEqual([[expect.objectContaining({ result: expect.stringMatching('Rejected') })]]);
});

it('drops only broken records, keeps the newest runs, and says when saving failed', () => {
  localStorage.setItem('finvision.audit.v1', JSON.stringify([{ broken: true }, run('ok')]));
  expect(audit.list().map(item => item.id)).toEqual(['ok']);
  localStorage.setItem('finvision.audit.v1', JSON.stringify(Array.from({ length: KEEP }, (_, i) => run(String(i)))));
  audit.save(run('new'));
  expect(audit.list()).toHaveLength(KEEP);
  expect(audit.list()[0].id).toBe('new');
  const full = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
  expect(audit.save(run('x'))).toBe(false);
  full.mockRestore();
});
