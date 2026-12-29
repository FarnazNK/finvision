import * as Papa from 'papaparse';
import { readFields } from './invoiceFields';

export const currencies = ['CAD', 'USD', 'EUR', 'GBP'];
export const maxInvoices = 50;

export interface Invoice {
  reference: string;
  amount: string;
  currency: string;
  due: string;
  direction: string;
  source: string;
}

export function blankInvoice(source = 'Manual entry'): Invoice {
  return { reference: '', amount: '', currency: '', due: '', direction: '', source };
}

export function moneyValid(value: string, allowZero = false) {
  return /^\d+(?:\.\d{1,2})?$/.test(value) && Number(value) <= 1e9 && (allowZero || Number(value) > 0);
}

export function dateValid(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value;
}

export function issues(row: Invoice, rows: Invoice[]) {
  const errors: string[] = [];
  const key = row.reference.trim().toLowerCase();
  if (!key) errors.push('Enter a reference');
  else if (rows.filter(other => other.reference.trim().toLowerCase() === key).length > 1) {
    errors.push('Duplicate reference — check for a repeated invoice');
  }
  if (!['bill', 'receipt'].includes(row.direction)) errors.push('Choose who pays');
  if (!moneyValid(row.amount)) errors.push('Enter a positive amount up to 1 billion with at most two decimals');
  if (!currencies.includes(row.currency)) errors.push('Choose the currency');
  if (!dateValid(row.due)) errors.push('Enter the due date');
  return errors;
}

function amountField(text: string) {
  const value = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(text) ? text.replace(/,/g, '') : text;
  return moneyValid(value) ? value : '';
}

export function csvInvoices(text: string, file: string): Invoice[] {
  const parsed = Papa.parse<Record<string, string>>(text, {
    delimiter: ',', header: true, skipEmptyLines: 'greedy', preview: maxInvoices + 1,
    transformHeader: key => key.trim().toLowerCase().replace(/[_ ]/g, ''),
    transform: value => value.trim(),
  });
  if (parsed.errors.length || !parsed.data.length || !parsed.meta.fields?.some(
    key => ['amount', 'currency', 'due', 'duedate', 'reference'].includes(key)
  )) throw new Error('Use a CSV with the column names shown below.');
  return parsed.data.map((row, index) => ({
    source: `${file} · record ${index + 1}`,
    reference: row.reference || '',
    currency: (row.currency || '').toUpperCase(),
    amount: amountField(row.amount || ''),
    due: row.due || row.duedate || '',
    direction: (row.type || '').toLowerCase(),
  }));
}

/** Fields from plain text, one piece per line. */
export function invoiceText(text: string, file: string): Invoice {
  const items = text.split(/\r?\n/).map((line, i) => ({ text: line, x: 0, y: i * 20, w: 0, h: 10 }));
  const { reference, amount, currency, due } = readFields(items);
  return { ...blankInvoice(file), reference, amount, currency, due };
}
