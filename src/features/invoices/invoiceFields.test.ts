import { parseAmount, parseDate, readFields, type TextItem } from './invoiceFields';

const lines = (...rows: string[]): TextItem[] => rows.flatMap((row, i) => row.split('|').map((text, col) =>
  ({ text, x: col * 400, y: i * 30, w: text.length * 8, h: 16 })));

it.each([['1,234.56', '1234.56'], ['1 966,07 $', '1966.07'], ['1\u00a0966,07 $', '1966.07'], ['1.234,56', '1234.56'],
  ['CAD2,520.00', '2520.00'], ['12,000', '12000.00'], ['9.975 %', ''], ['5%', ''], ['none', '']])('reads %s as %s', (text, value) => {
  expect(parseAmount(text)).toBe(value);
});

it('reads dates in several styles and will not guess', () => {
  for (const text of ['2026-04-13', '13 April 2026', '13April2026', 'April 13, 2026', '13 avril 2026', '13/04/2026']) {
    expect(parseDate(text).iso).toBe('2026-04-13');
  }
  expect(parseDate('04/05/2026')).toEqual({ options: ['2026-04-05', '2026-05-04'] });
  expect(parseDate('05/05/2026').iso).toBe('2026-05-05');
  expect(parseDate('31/02/2026').iso).toBeUndefined();
});

it('reads a French invoice', () => {
  expect(readFields(lines('Facture no AN-2026-014', 'Date : 3 mars 2026', 'Échéance : 2 avril 2026', 'Sous-total|1 710,00 $',
    'TPS 5 %|85,50 $', 'TVQ 9,975 %|170,57 $', 'Total à payer|1 966,07 $')))
    .toEqual({ reference: 'AN-2026-014', amount: '1966.07', currency: 'CAD', due: '2026-04-02', questions: [] });
});

it('reads unusual labels', () => {
  expect(readFields(lines('Our ref PB-1051', 'Raised 14 Mar 2026', 'Please pay by 13 April 2026', 'Goods|2,700.00', 'Amt payable|CAD 2,835.00')))
    .toMatchObject({ reference: 'PB-1051', amount: '2835.00', currency: 'CAD', due: '2026-04-13' });
});

it('asks instead of guessing', () => {
  const found = readFields(lines('Invoice No: CL-7815', 'Invoice date: 03/04/2026', 'Due date: 04/05/2026', 'GST 5%|27.75', 'Total due|$ 582.75'));
  expect(found).toMatchObject({ reference: 'CL-7815', amount: '582.75', currency: '', due: '' });
  expect(found.questions).toHaveLength(2);
});

it('follows the slope of a tilted page to the right total', () => {
  const item = (text: string, x: number, y: number): TextItem => ({ text, x, y, w: 150, h: 20, slope: 0.05 });
  expect(readFields([item('GST 5%', 0, 100), item('120.00', 800, 140), item('Total due', 0, 130), item('CAD 2,520.00', 800, 170)]).amount)
    .toBe('2520.00');
});
