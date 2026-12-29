/**
 * The daily shortfall check, ready for when accounts exist. It uses the same
 * forecast as the page. Nothing runs it yet, and no email provider is connected.
 */
import type { Rates } from '@/features/invoices/cashFlow';
import { toCents, type Workbook } from '@/features/ledger/workbook';
import { addDays, BASE, expand, forecast } from '@/features/shortfall/forecast';

export interface Account { id: string; email: string; book: Workbook; /** The last shortfall that was emailed. */ lastAlert?: string }
export interface EmailSender { send(message: { to: string; subject: string; text: string }): Promise<void> }
export interface AccountSource { list(): AsyncIterable<Account>; saveAlert(id: string, alert: string | undefined): Promise<void> }

/** Used until an email provider is set up. */
export const noEmail: EmailSender = { send: () => Promise.reject(new Error('No email provider is set up.')) };

export async function dailyCheck(accounts: AccountSource, sender: EmailSender, rates: Rates, today: string, link: string) {
  const done = { checked: 0, sent: 0, failed: 0 };
  for await (const { id, email, book, lastAlert } of accounts.list()) {
    try {
      const { short } = forecast(expand(book.entries, addDays(today, 90)), toCents(book.opening), toCents(book.minimum), today, rates, BASE);
      done.checked += 1;
      const alert = short && `${short.entry?.id ?? 'balance'}:${short.entry ? short.date : ''}`;
      if (alert === lastAlert) continue; // The same bill on the same date is emailed once.
      if (short) {
        await sender.send({
          to: email, subject: 'A bill may leave you short',
          // No amounts or company names: email is easy to read over a shoulder and hard to take back.
          text: `With the latest Bank of Canada rates, a bill due on ${short.date} would take you below your minimum.\n\nSee the details: ${link}\n\nThis is not financial advice.`,
        });
        done.sent += 1;
      }
      await accounts.saveAlert(id, alert);
    } catch { done.failed += 1; } // One bad account or email never stops the rest. It is tried again the next day.
  }
  return done;
}
