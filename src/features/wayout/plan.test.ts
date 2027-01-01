jest.mock('@/services/apiConfig', () => ({ API_BASE_URL: 'http://api.test' }));
import answers from '../../../fixtures/agent_answers.json';
import { checkAnswer } from './answer';
import type { Dataset } from '@/services/marketDatasets';
import { example, type Paper } from '@/features/ledger/workbook';
import { addDays, BASE, expand, forecast, type Entry } from '@/features/shortfall/forecast';
import { runAgent } from './agent';
import { draftEmail } from './email';
import { checkPlan, findByRules, type Facts, type Plan } from './plan';

const today = '2026-12-28';
const rate = (code: string, value: number) => ({ series: `FX${code}CAD`, source: 'Bank of Canada', frequency: 'daily', freshness: 'recent',
  sourceUrl: '', observations: [{ date: today, value }] }) as unknown as Dataset;
const rates = { USD: rate('USD', 1.4339), EUR: rate('EUR', 1.535), JPY: rate('JPY', 0.00885), GBP: rate('GBP', 1.8346) };
const book = example(today);
const through = addDays(today, 90);
const makeFacts = (documents = book.documents, minimum = 500000, items: Entry[] = expand(book.entries, through), opening = 2200000): Facts => ({
  entries: items, documents, today, through, opening, minimum, period: 90, run: entries => forecast(entries, opening, minimum, today, rates, BASE),
  test: scenario => forecast(items, opening, minimum, today, rates, scenario) });
const facts = makeFacts();
const all = new Set(book.documents.map(item => item.id));
const good: Plan = { entryId: 'hengda', action: 'delay', days: 14, documentId: 'hengda-amendment',
  quote: 'The buyer may pay an invoice up to 14 days after the due date. When the buyer does so, a fee of 2.5% of the invoice is added.' };
const email: Plan = { ...good, days: 45, documentId: 'hengda-email', quote: 'If you ever need more time to pay, we can give you 45 days free of charge.' };
const outcome = (plan: Partial<Plan>, read: ReadonlySet<string> = all, about = facts) => checkPlan({ ...good, ...plan }, read, about).outcome;

it('starts short, and accepts the signed term with its exact cost', () => {
  expect(facts.run(facts.entries).short).toMatchObject({ entry: { name: 'Payroll' }, by: 272715 });
  const { outcome: result, accepted } = checkPlan(good, all, facts);
  expect(result).toBe('covered');
  expect(accepted).toMatchObject({ feePercent: 2.5, newDate: '2027-01-24', costCents: 66318 });
});

it('is not misled by an older email that a signed amendment replaced', () => {
  expect(checkPlan(email, new Set(['hengda-email']), facts).outcome).toBe('newer_unread');
  expect(checkPlan(email, all, facts).outcome).toBe('replaced');
});

it('checks the quote word for word, and every number in it', () => {
  expect(outcome({}, new Set())).toBe('not_read');
  expect(outcome({ quote: good.quote.replace('14', '30') })).toBe('quote_not_found');
  expect(outcome({ quote: good.quote.split('. ')[0] + '.' })).toBe('fee_missing');
  expect(outcome({ days: 15 })).toBe('too_many_days');
  expect(outcome({ quote: 'The buyer must ask in writing before the due date.' })).toBe('wrong_term');
  expect(outcome({ entryId: 'brandt', documentId: 'brandt-contract', quote: 'No extension of the payment date is offered.' })).toBe('not_allowed');
  expect(outcome({ entryId: 'brandt' })).toBe('wrong_item');
  expect(outcome({ action: 'early' })).toBe('wrong_item');
});

it('rejects a plan when the calculator still shows a shortfall', () => {
  expect(outcome({ days: 5 })).toBe('still_short');
  expect(outcome({}, all, makeFacts(book.documents, 2500000))).toBe('still_short');
});

it('rejects a delay that only pushes the bill out of the period', () => {
  const bill: Entry = { id: 'x', name: 'Hengda Components (Shenzhen)', type: 'bill', amount: '100', currency: 'CAD', due: through };
  expect(outcome({ entryId: 'x' }, all, makeFacts(book.documents, 0, [bill], 5000))).toBe('outside_period');
});

it('finds the cheapest allowed plan with fixed rules, or none', () => {
  expect(findByRules(facts)).toMatchObject({ costCents: 66318, feePercent: 2.5, plan: { entryId: 'hengda', days: 9, documentId: 'hengda-amendment' } });
  expect(findByRules(makeFacts(book.documents.filter(item => ['maple-email', 'brandt-contract'].includes(item.id))))).toBeUndefined();
  const northwind = book.documents.filter(item => item.id === 'northwind-terms');
  expect(findByRules(makeFacts(northwind))).toMatchObject({ plan: { action: 'early', days: 6 }, feePercent: 2 });
});

it('does not guess at a fee that is a fixed amount', () => {
  const paper = { ...book.documents[2], text: 'The buyer may pay up to 14 days after the due date for USD 200.' } as Paper;
  expect(outcome({ quote: paper.text }, all, makeFacts([paper]))).toBe('fee_unclear');
});

it('tells "at no charge" from a refusal', () => {
  const paper = (text: string) => ({ ...book.documents[2], text }) as Paper;
  const test = (text: string) => outcome({ quote: text }, all, makeFacts([paper(text)]));
  expect(test('You may pay up to 14 days after the due date at no charge.')).toBe('covered');
  expect(test('You may not pay up to 14 days after the due date at no charge.')).toBe('not_allowed');
});

it('fills the email from checked values only', () => {
  const text = draftEmail(checkPlan(good, all, facts).accepted!);
  for (const part of ['USD 18,500.00', 'January 10, 2027', 'January 24, 2027', 'USD 18,962.50', '2.5% fee', good.quote]) expect(text).toContain(part);
  expect(text).not.toMatch(/\{\w+\}/);
});

it('lets the AI choose steps, but the checks decide, and sends no figures', async () => {
  const replies = [{ tool: 'list_items' }, { tool: 'read_document', document: 'hengda-email' },
    { tool: 'test_plan', item: 'hengda', action: 'delay', days: 45, document: 'hengda-email', quote: email.quote },
    { tool: 'read_document', document: 'hengda-amendment' },
    { tool: 'test_plan', item: 'hengda', action: 'delay', days: 14, document: 'hengda-amendment', quote: good.quote }, { tool: 'finish' }];
  const sent: string[] = [];
  global.fetch = jest.fn(async (_url, init) => { sent.push(String(init.body)); return { ok: true, status: 200, json: async () => ({ next: replies[sent.length - 1], reason: null }) }; }) as never;
  const steps: string[] = [];
  const { plan, stopped } = await runAgent(facts, { shortId: 'payroll@2027-01-13' }, trail => { steps.push(trail[trail.length - 1].result ?? ''); }, new AbortController().signal);
  expect(stopped).toBeUndefined();
  expect(plan?.costCents).toBe(66318);
  expect(steps[2]).toContain('newer signed paper');
  const last = JSON.parse(sent[5]);
  expect(last.short).toBe('payroll');
  expect(last.steps[4]).toEqual({ tool: 'test_plan', item: 'hengda', action: 'delay', days: 14, document: 'hengda-amendment', outcome: 'covered' });
  expect(sent.join()).not.toMatch(/18500|22000|quote/);
});

it('reports why the AI stopped', async () => {
  global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ next: null, reason: 'limit' }) })) as never;
  expect(await runAgent(facts, { shortId: 'payroll' }, () => undefined, new AbortController().signal)).toMatchObject({ plan: undefined, stopped: 'limit' });
});

const replyWith = (...replies: object[]) => {
  const sent: { question?: string; steps: Record<string, unknown>[] }[] = [];
  global.fetch = jest.fn(async (_url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ next: replies[sent.length - 1] ?? null, reason: replies[sent.length - 1] ? null : 'limit' }) }; }) as never;
  return sent;
};
const ask = (question: string) => runAgent(facts, { shortId: 'payroll@2027-01-13', question }, () => undefined, new AbortController().signal);

it('answers a free question with a checked quote, after its wrong answers are rejected', async () => {
  const say = (text: string, document = 'none', quote = '') => ({ tool: 'answer', text, document, quote });
  const right = say('Hengda lets you pay up to 14 days late for a 2.5% fee.', 'hengda-amendment', good.quote);
  const sent = replyWith(say('Hengda does.'), { tool: 'read_document', document: 'hengda-email' }, say('Yes, 45 days free.', 'hengda-email', email.quote),
    { tool: 'read_document', document: 'hengda-amendment' }, say('It is allowed.'), say('The 2.5% fee is 663.18 dollars.', 'hengda-amendment', good.quote), right);
  const { answer, stopped } = await ask('Which supplier lets me pay later?');
  expect(stopped).toBeUndefined();
  expect(answer).toMatchObject({ text: right.text, quote: good.quote, paper: { id: 'hengda-amendment' } });
  expect(sent[6].steps.filter(step => step.tool === 'answer').map(step => step.outcome)).toEqual(['nothing_checked', 'newer_unread', 'quote_needed', 'number_not_found']);
  expect(sent[0].question).toBe('Which supplier lets me pay later?');
  expect(JSON.stringify(sent)).not.toMatch(/663|18500|22000|45 days/);
});

it('combines what-ifs, and code writes the figures', async () => {
  const sent = replyWith({ tool: 'test_scenario', late_customer: 'northwind', late_days: 14, rate_rise_percent: 5 },
    { tool: 'answer', text: 'You would be short when paying payroll, by {test1_short_by} on {test1_short_date}, even before Northwind pays.', document: 'none', quote: '' });
  const { answer, calculations } = await ask('What if Northwind pays 2 weeks late and rates rise 5%?');
  expect(answer?.text).toContain('short when paying payroll, by CA$4,053.51 on January 13, 2027');
  expect(calculations).toEqual([{ title: 'Northwind Retail pays 14 days late and exchange rates rise 5%', result: 'Short by CA$4,053.51 on January 13, 2027, when paying Payroll.' }]);
  expect(sent[1].steps[0]).toMatchObject({ tool: 'test_scenario', short: 'payroll' });
});

it('rejects an answer that skips the what-if result or blames the wrong bill', async () => {
  const say = (text: string, basis = 'company') => ({ tool: 'answer', text, document: 'none', quote: '', basis });
  const sent = replyWith({ tool: 'read_page' }, { tool: 'test_scenario', late_customer: 'all', late_days: 30, rate_rise_percent: 0 },
    say('You would be short when paying Payroll, by {short_by} on {short_date}.'),
    say("You would be short by the amount shown in the chart's placeholder when paying Hengda."),
    say('You would run short.', 'general'),
    say('You would be {test1_short_by} short on {test1_short_date}, when paying Hengda.'));
  const { answer, calculations } = await ask('What if every customer pays 30 days late?');
  expect(sent[5].steps.slice(2).map(step => step.outcome)).toEqual(['test_left_out', 'placeholder_named', 'test_left_out']);
  const [, by, day] = /^Short by (\S+) on (.+), when paying Hengda/.exec(calculations[1].result) ?? [];
  expect(answer?.text).toBe(`You would be ${by} short on ${day}, when paying Hengda.`);
  expect(JSON.stringify(sent)).not.toContain(by.slice(3));
});

it('shows no answer when the AI stops early', async () => {
  replyWith({ tool: 'list_items' });
  expect(await ask('Am I covered?')).toMatchObject({ answer: undefined, stopped: 'limit' });
});

it('adds the fee from the paper when the model leaves it out', async () => {
  const [days, fee] = good.quote.split(/(?<=date\.) /);
  replyWith({ tool: 'read_document', document: 'hengda-amendment' }, { tool: 'answer', text: 'Hengda does.', document: 'hengda-amendment', quote: days });
  expect((await ask('Which supplier lets me pay later?')).answer).toMatchObject({ quote: days, fee });
  replyWith({ tool: 'read_document', document: 'hengda-amendment' }, { tool: 'answer', text: 'Hengda, for a 2.5% fee.', document: 'hengda-amendment', quote: good.quote });
  expect((await ask('Which supplier lets me pay later?')).answer?.fee).toBeUndefined();
});

it('explains the chart with figures that code fills in, and remembers the last question', async () => {
  const sent = replyWith({ tool: 'read_page' }, { tool: 'answer', text: 'It falls to 2,272.85.', document: 'none', quote: '' }, { tool: 'answer', text: 'It falls to {made_up}.', document: 'none', quote: '' },
    { tool: 'answer', text: 'Maple Ridge pays on January 7. The lowest point is on March 13.', document: 'none', quote: '' },
    { tool: 'answer', text: 'The line falls to {lowest} on {lowest_date}, which is {short_by} under your minimum of {minimum}.', document: 'none', quote: '' });
  const earlier = [{ question: 'Am I covered?', answer: 'No.' }];
  const { answer } = await runAgent(facts, { shortId: 'payroll@2027-01-13', question: 'explain me about the plot', earlier }, () => undefined, new AbortController().signal);
  expect(answer?.text).toBe('The line falls to CA$2,272.85 on January 13, 2027, which is CA$2,727.15 under your minimum of CA$5,000.00.');
  expect((sent[0] as unknown as { earlier: unknown }).earlier).toEqual(earlier);
  expect(sent[4].steps[0]).toMatchObject({ tool: 'read_page', today, short: 'payroll', short_day: 16, lowest: 'payroll', lowest_day: 16 });
  expect(sent[4].steps.slice(1).map(step => step.outcome)).toEqual(['number_not_found', 'number_not_found', 'wrong_date']);
  expect(JSON.stringify(sent)).not.toMatch(/2272|2727|22000|18500/);
});

it('answers a general question, but not claims about the company that nothing checked', async () => {
  const general = (text: string) => ({ tool: 'answer', text, document: 'none', quote: '', basis: 'general' });
  replyWith(general('Paris, since 987.'));
  expect((await ask('What is the capital of France?')).answer).toEqual({ text: 'Paris, since 987.', general: true });
  const sent = replyWith(general('Hengda gives you 90 days.'), { tool: 'list_items' });
  expect((await ask('How long do I have?')).answer).toBeUndefined();
  expect(sent[1].steps[0]).toEqual({ tool: 'answer', outcome: 'nothing_checked' });
});

it.each(answers)('judges “$text” as $want', ({ question, text, basis, plans, want, steps = 1, has = '', gone = '#' }) => {
  const names: Record<string, string> = { hengda: 'Hengda Components (Shenzhen)', northwind: 'Northwind Retail' };
  const checked = checkAnswer({ text, basis: basis as 'company' | 'general', document: 'none', quote: '' }, { companies: Object.values(names), documents: [],
    read: new Set(), steps, quoteAsked: false, said: ['14 10 2.5 2'], fill: {}, question, plans: plans.map(key => names[key]) });
  expect('outcome' in checked ? checked.outcome : 'accepted').toBe(want);
  const shown = 'answer' in checked ? checked.answer.text : '';
  expect(shown).toContain(has);
  expect(shown).not.toContain(gone);
});

it('fills in the size of a bill without sending it to the AI', async () => {
  const sent = replyWith({ tool: 'list_items' }, { tool: 'answer', text: 'The Osaka bill is {osaka_cad}.', document: 'none', quote: '' });
  expect((await ask('How much is the Osaka bill in CAD?')).answer?.text).toBe('The Osaka bill is CA$12,832.50.');
  expect(JSON.stringify(sent)).not.toContain('12,832');
});

it('writes the answer from the calculator when the AI does not finish', async () => {
  replyWith({ tool: 'test_scenario', late_customer: 'northwind', late_days: 14, rate_rise_percent: 0 });
  expect((await ask('What if Northwind pays 14 days late?')).answer).toEqual({ byCode: true,
    text: expect.stringMatching(/^If Northwind Retail pays 14 days late: Short by .+, when paying Payroll\. Payroll leaves you short even without this change\.$/) });
  replyWith({ tool: 'read_document', document: 'hengda-amendment' }, { tool: 'test_plan', item: 'hengda', action: 'delay', days: 14, document: 'hengda-amendment', quote: good.quote });
  expect((await ask('What should I do?')).answer).toEqual({ byCode: true, text: 'Every bill is covered if you pay Hengda Components (Shenzhen) 14 days later for a 2.5% fee.' });
});
