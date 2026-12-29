import type { Accepted } from './plan';

export const longDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const money = (amount: number, currency: string) => `${currency} ${amount.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const TEMPLATE = {
  delay: `Subject: Request to pay on {newDate}

Hello,

We would like to pay your invoice of {amount}, due {oldDate}, on {newDate} instead.

This follows your {paper} dated {paperDate}:
"{quote}"

{fee}

Please confirm in writing that this is agreed.

Thank you,
[Your name]`,
  early: `Subject: Discount for paying by {newDate}

Hello,

If you pay our invoice of {amount}, due {oldDate}, by {newDate}, {fee}

This follows the {paper} dated {paperDate}:
"{quote}"

Please confirm in writing if you would like to do this.

Thank you,
[Your name]`,
};

/** Code fills every value. No model writes any part of this email. */
export function draftEmail({ plan, entry, paper, feePercent, newDate }: Accepted) {
  const amount = Number(entry.amount);
  const cents = Math.round(amount * 100);
  const fee = Math.ceil(cents * feePercent / 100 - 1e-6);
  const total = (cents + (plan.action === 'delay' ? fee : -fee)) / 100;
  const values: Record<string, string> = {
    amount: money(amount, entry.currency), oldDate: longDay(entry.due), newDate: longDay(newDate), quote: plan.quote,
    paper: paper.title.replace(/^./, first => first.toLowerCase()), paperDate: longDay(paper.date),
    fee: plan.action === 'delay'
      ? feePercent ? `We will pay ${money(total, entry.currency)}, which includes the ${feePercent}% fee.` : 'We understand there is no fee.'
      : feePercent ? `you can take a ${feePercent}% discount and pay ${money(total, entry.currency)}.` : 'it would help us plan our cash.',
  };
  // One pass, so a quote that contains braces is never filled in again.
  return TEMPLATE[plan.action].replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);
}
