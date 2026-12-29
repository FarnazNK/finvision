/** What the visitor has saved, and the changes they can make to it. */
import { z } from 'zod';
import company from '../../../ai-service/app/example_company.json';
import { dateValid, maxInvoices, moneyValid } from '@/features/invoices/invoices';
import type { Rates } from '@/features/invoices/cashFlow';
import { addDays, BASE, forecast, nextDate, type Entry } from '@/features/shortfall/forecast';

const day = z.string().refine(dateValid);
const entrySchema = z.object({
  id: z.string().min(1).max(80), name: z.string().min(1).max(80), type: z.enum(['bill', 'receipt']),
  amount: z.string().refine(value => moneyValid(value)), currency: z.string().regex(/^[A-Z]{3}$/), due: day,
  repeat: z.enum(['weekly', 'monthly', 'quarterly']).optional(), day: z.number().int().min(1).max(31).optional(),
  series: z.string().max(80).optional(),
});
const documentSchema = z.object({
  id: z.string().min(1).max(80), company: z.string().min(1).max(80), kind: z.enum(['contract', 'amendment', 'email', 'note']),
  title: z.string().min(1).max(120), date: day, text: z.string().min(1).max(8000),
});
export const workbookSchema = z.object({
  version: z.literal(1), opening: z.string().max(20), minimum: z.string().max(20),
  /** The day the balance was last typed in or changed by a payment. */
  balanceDate: day.optional(),
  entries: z.array(entrySchema).max(maxInvoices),
  paid: z.array(z.object({ id: z.string(), entry: entrySchema, cents: z.number().int(), date: day })).max(200),
  documents: z.array(documentSchema).max(40),
  decisions: z.array(z.object({ id: z.string(), date: day, text: z.string().max(300) })).max(100).default([]),
});
export type Workbook = z.infer<typeof workbookSchema>;
export type Paper = z.infer<typeof documentSchema>;
export const EMPTY: Workbook = { version: 1, opening: '', minimum: '', entries: [], paid: [], documents: [], decisions: [] };

export const toCents = (text: string) => moneyValid(text || '0', true) ? Math.round(Number(text || 0) * 100) : NaN;
const toText = (cents: number) => (cents / 100).toFixed(2).replace(/\.00$/, '');
export const sameCompany = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Made-up companies, dated from today so the example never expires. */
export function example(today: string): Workbook {
  const name = (key: string) => company.items.find(item => item.key === key)!.name;
  return {
    ...EMPTY, opening: company.opening, minimum: company.minimum, balanceDate: today,
    entries: company.items.map(({ key, days, ...item }) => {
      const due = addDays(today, days);
      return { ...item, id: key, due, ...('repeat' in item && { day: Number(due.slice(8)) }) } as Entry;
    }),
    documents: company.documents.map(({ item, daysAgo, ...paper }) =>
      ({ ...paper, company: name(item), date: addDays(today, -daysAgo) }) as Paper),
  };
}

/** Moves the money, records it, and sets up the next date of a repeating entry. */
export function markPaid(book: Workbook, id: string, rates: Rates, today: string): Workbook {
  const entry = book.entries.find(item => item.id === id);
  if (!entry) return book;
  const { moneyIn, moneyOut } = forecast([entry], 0, 0, today, rates, BASE);
  const cents = moneyIn - moneyOut;
  const balance = toCents(book.opening) + cents;
  if (!Number.isFinite(balance)) throw new Error('Enter your bank balance first.');
  if (balance < 0) throw new Error(`Your balance is lower than this bill. Update the balance, then mark ${entry.name} as paid.`);
  const { repeat, day: anchor } = entry;
  return {
    ...book, opening: toText(balance), balanceDate: today,
    paid: [{ id: crypto.randomUUID(), entry, cents, date: today }, ...book.paid].slice(0, 200),
    entries: repeat ? book.entries.map(item => item === entry ? { ...entry, due: nextDate(entry.due, repeat, anchor) } : item)
      : book.entries.filter(item => item !== entry),
  };
}

export function undoPaid(book: Workbook, id: string): Workbook {
  const record = book.paid.find(item => item.id === id);
  if (!record) return book;
  const balance = toCents(book.opening) - record.cents;
  if (!Number.isFinite(balance) || balance < 0) throw new Error('Undoing this would take your balance below zero. Update the balance first.');
  const open = book.entries.some(item => item.id === record.entry.id);
  if (!open && book.entries.length >= maxInvoices) throw new Error(`Use up to ${maxInvoices} entries.`);
  return {
    ...book, opening: toText(balance), paid: book.paid.filter(item => item !== record),
    // A repeating entry goes back only if this was its latest date.
    entries: open ? book.entries.map(item => item.id === record.entry.id && item.due > record.entry.due ? record.entry : item)
      : [...book.entries, record.entry],
  };
}
