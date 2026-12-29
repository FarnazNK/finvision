/**
 * Finds the reference, total, currency and due date in the text of an invoice.
 *
 * Text comes from a PDF, a text file or on-device OCR, as pieces with a position. A label and its
 * value are often separate pieces on one line, so a value is looked for in the label's own text
 * first and then to its right, along the slope of the page. Anything unclear is left blank with a
 * question for the visitor.
 */
export interface TextItem { text: string; x: number; y: number; w: number; h: number; slope?: number }
export interface Fields { reference: string; amount: string; currency: string; due: string; questions: string[] }

const plain = (text: string) => text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\u00a0\u202f]/g, ' ').replace(/[’`]/g, "'");

const MONEY = /(?<![\d.,-])(\d{1,3}(?:[ ,.']\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?![\d]|\s*%|[.,]\d)/;

/** "1,234.56", "1 234,56" and "1.234,56" are all 1234.56. */
export function parseAmount(text: string): string {
  const found = MONEY.exec(plain(text));
  if (!found) return '';
  const raw = found[1];
  const cents = /[.,](\d{1,2})$/.exec(raw);
  const whole = (cents ? raw.slice(0, cents.index) : raw).replace(/\D/g, '');
  const value = Number(whole + (cents ? '.' + cents[1] : ''));
  return value > 0 && value <= 1e9 ? value.toFixed(2) : '';
}

const MONTHS = ['jan', 'fe[bv]', 'mar', 'a[pv]r', 'ma[iy]', 'juin|jun', 'juil|jul', 'aou|aug', 'sep', 'oct', 'nov', 'dec'];
const monthNumber = (word: string) => MONTHS.findIndex(month => new RegExp(`^(?:${month})`).test(word)) + 1;

export function parseDate(text: string): { iso?: string; options?: [string, string] } {
  const line = plain(text).toLowerCase();
  const iso = (y: string | number, m: string | number, d: string | number) => {
    const day = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day ? day : undefined;
  };
  let m = /(\d{4})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{1,2})(?!\d)/.exec(line);
  if (m) return { iso: iso(m[1], m[2], m[3]) };
  m = /(?<!\d)(\d{1,2})(?:er|st|nd|rd|th)?\s*([a-z]{3,9})\.?,?\s*(\d{4})(?!\d)/.exec(line);
  if (m && monthNumber(m[2])) return { iso: iso(m[3], monthNumber(m[2]), m[1]) };
  m = /([a-z]{3,9})\.?\s*(\d{1,2})(?:st|nd|rd|th)?,?\s*(\d{4})(?!\d)/.exec(line);
  if (m && monthNumber(m[1])) return { iso: iso(m[3], monthNumber(m[1]), m[2]) };
  m = /(?<!\d)(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{4})(?!\d)/.exec(line);
  if (!m) return {};
  const dayFirst = iso(m[3], m[2], m[1]);
  const monthFirst = iso(m[3], m[1], m[2]);
  if (dayFirst && monthFirst && dayFirst !== monthFirst) return { options: [monthFirst, dayFirst] };
  return { iso: dayFirst ?? monthFirst };
}

const STRONG_TOTAL = /(?:total\s*(?:amount\s*)?(?:due|payable)|(?:amount|amt|balance)\s*(?:due|payable|owing)|(?:grand|invoice)\s*total|total\s*a\s*payer|montant\s*(?:total|du|a\s*payer)|net\s*a\s*payer|solde\s*(?:du|a\s*payer)|total\s*ttc)/i;
const TOTAL = /(?<!sub[\s-]*)(?<!sous[\s-]*)\btotal\b/i;
const DUE = /(?:payment\s*due|due\s*(?:date|on|by)|(?:please\s*)?pay(?:able)?\s*(?:by|before)|(?<!(?:amount|amt|balance|total|payable)\s*)\bdue\b|(?:date\s*d')?echeance|date\s*limite|payable\s*avant)/i;
const REFERENCE = /(?:invoice|facture|bill)\s*(?:number|num|no|n[°o]|#|id)?\s*[.:#]*\s*|(?:our|your|notre|votre)?\s*ref(?:erence)?\s*(?:no)?\s*[.:#]*\s*/gi;
const REF_VALUE = /^(?!(?:date|due|to|total|net)\b)(?=[\w./-]*\d)[A-Za-z0-9][\w./-]{1,39}(?![/\d-])/;

function after(text: string, label: RegExp): string | undefined {
  const found = label.exec(text);
  return found ? text.slice(found.index + found[0].length) : undefined;
}

/** Pieces to the right of a label on the same line, nearest first. */
function onTheRight(label: TextItem, items: TextItem[], slope: number): TextItem[] {
  const tilt = label.slope ?? slope;
  return items.filter(item => item !== label && item.x > label.x + label.w * 0.5)
    .map(item => ({ item, off: Math.abs(item.y - (label.y + tilt * (item.x - label.x))) }))
    .filter(({ item, off }) => off < Math.max(label.h, item.h) * 0.75)
    .sort((a, b) => a.off - b.off || a.item.x - b.item.x).map(({ item }) => item);
}

export function readFields(raw: TextItem[]): Fields {
  const items = raw.map(item => ({ ...item, text: plain(item.text).trim() })).filter(item => item.text);
  const slopes = items.flatMap(item => item.slope === undefined || item.w < item.h * 4 ? [] : [item.slope]).sort((a, b) => a - b);
  const slope = slopes[Math.floor(slopes.length / 2)] ?? 0;
  const questions: string[] = [];

  /** The label's own text, then whatever sits to its right. */
  function valuesFor<T>(label: RegExp, read: (text: string) => T | undefined): T[] {
    return items.flatMap(item => {
      const rest = after(item.text, label);
      if (rest === undefined) return [];
      for (const text of [rest, ...onTheRight(item, items, slope).map(other => other.text)]) {
        const value = read(text);
        if (value !== undefined) return [value];
      }
      return [];
    });
  }

  const money = (text: string) => parseAmount(text.replace(/\b(?:tps|tvq|gst|hst|pst|qst|vat)\b.*$/i, '')) || undefined;
  // Several totals can sit in one line of plain text.
  const inline = items.flatMap(item => [...item.text.matchAll(new RegExp(TOTAL.source + String.raw`\s*(?:due|payable)?\s*:?\s*(?:[A-Z]{3}\s*)?[$£€]?\s*(\d[\d ,.']*)`, 'gi'))]
    .flatMap(found => parseAmount(found[1]) || []));
  const strong = [...new Set(valuesFor(STRONG_TOTAL, money))];
  const totals = strong.length ? strong : [...new Set([...inline, ...valuesFor(TOTAL, money)])];
  if (totals.length > 1) questions.push(`More than one total was found (${totals.join(', ')}). Which one is owed?`);

  const dates = valuesFor(DUE, text => {
    const date = parseDate(text);
    return date.iso || date.options ? date : undefined;
  });
  const certain = [...new Set(dates.flatMap(date => date.iso ?? []))];
  const options = dates.find(date => date.options)?.options;
  if (!certain.length && options) questions.push(`The due date could be ${options[0]} or ${options[1]}. Which one is it?`);
  if (certain.length > 1) questions.push(`More than one due date was found (${certain.join(', ')}).`);

  let reference = '';
  for (const item of items) {
    for (const found of item.text.matchAll(REFERENCE)) {
      const rest = item.text.slice(found.index + found[0].length);
      const near = rest.trim() ? [rest] : onTheRight(item, items, slope).slice(0, 1).map(other => other.text);
      const value = near.map(text => REF_VALUE.exec(text.trim())?.[0]).find(Boolean);
      if (value && !parseDate(value).iso) { reference = value; break; }
    }
    if (reference) break;
  }

  const all = items.map(item => item.text).join('\n');
  const codes = new Set(all.match(/(?<![A-Z])(?:CAD|USD|EUR|GBP|JPY|CHF|AUD|NZD|CNY|HKD|MXN|INR|SGD|KRW|SEK|NOK|BRL|ZAR|TRY)(?![A-Z])/g) ?? []);
  if (/\bUS\s?\$/.test(all)) codes.add('USD');
  if (/\bCA?\s?\$/.test(all)) codes.add('CAD');
  if (all.includes('€')) codes.add('EUR');
  if (all.includes('£')) codes.add('GBP');
  // Only Canada charges HST or Quebec's sales tax.
  if (!codes.size && all.includes('$') && /\b(?:TVQ|QST|HST|TVH)\b/.test(all)) codes.add('CAD');
  if (!codes.size && all.includes('$')) questions.push('The invoice only shows “$”. Which currency is it?');
  if (codes.size > 1) questions.push(`More than one currency was found (${[...codes].join(', ')}).`);

  return {
    reference, questions,
    amount: totals.length === 1 ? totals[0] : '',
    currency: codes.size === 1 ? [...codes][0] : '',
    due: certain.length === 1 ? certain[0] : '',
  };
}
