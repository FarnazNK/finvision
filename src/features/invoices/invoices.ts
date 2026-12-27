import * as Papa from 'papaparse';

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

// Extract only labelled fields. An unqualified dollar sign is ambiguous.
export function invoiceText(text: string, file: string): Invoice {
  const row = blankInvoice(file);
  const ref = text.match(/\binvoice\s*(?:number|no\.?|#|id|:)\s*[:#]?\s*([\w./-]+)/i);
  row.reference = ref?.[1] ?? '';
  const dates = [...text.matchAll(/\b(?:due date|payment due|due)\s*:?\s*(\d{4}-\d{2}-\d{2})\b/gi)];
  if (dates.length === 1) row.due = dates[0][1];
  const totals = [...text.matchAll(/\b(?:amount due|balance due|grand total|total due|invoice total|total)\s*:?\s*(?:[A-Z]{3}\s*)?[$£€]?\s*([\d,.]+)/gi)];
  if (totals.length === 1) row.amount = amountField(totals[0][1]);
  const codes = new Set(text.toUpperCase().match(/\b(?:CAD|USD|EUR|GBP)\b/g) ?? []);
  if (text.includes('€')) codes.add('EUR');
  if (text.includes('£')) codes.add('GBP');
  if (codes.size === 1) row.currency = [...codes][0];
  return row;
}

export async function importInvoices(file: File) {
  if (file.size > 5 * 1024 * 1024) throw new Error('Each file must be at most 5 MB.');
  if (/\.csv$/i.test(file.name)) return csvInvoices(await file.text(), file.name);
  if (/\.txt$/i.test(file.name)) return [invoiceText(await file.text(), file.name)];
  if (!/\.pdf$/i.test(file.name)) throw new Error('Choose PDF, TXT or CSV files.');
  const { readPdf } = await import('./readPdf');
  return [invoiceText(await readPdf(file), file.name)];
}
