import { Link } from 'react-router-dom';
import { Intro, Page, Panel } from '@/features/shortfall/ui';

const PARTS = [
  ['Where the exchange rates come from', 'The Bank of Canada publishes one rate per currency each business day. We use the latest one. Your bank will charge a slightly different rate, and its fees are not included.'],
  ['How we find a shortfall', 'We put your bills and customer payments in date order and add them up one by one. On the same day, bills are paid first. The first bill that takes you below your minimum is the answer. The same steps give the same answer every time.'],
  ['What the “what if” tests do', 'You can make customers pay late, or make foreign bills cost more. The worst rise is the largest one of the past year over the same number of days. The 1-in-20 rise is an estimate from how much the rate usually moves. Neither one is a forecast.'],
  ['What the AI agent does', 'On the example company, you can ask it a question or let it find a way out of a shortfall. It chooses which papers to read and what to test. Code checks the quotes and numbers in its answer. It cannot approve its own plan. Our calculator checks that every bill is covered, that the quote is in the paper word for word, and that no newer signed paper replaces it. On your own bills, fixed rules look for a way out on your device, without AI.'],
  ['What stays on your device', 'Your balance, bills, papers and photos stay in this browser. They are not uploaded. A question you ask the agent is sent to the AI. The agent works on the made-up example only. The first photo downloads the reader, about 60 MB.'],
  ['What it cannot do', 'It does not predict rates, send emails or move money. It can misread a photo or a paper, so check before you act. It is not financial or legal advice.'],
];

export function HowItWorksPage() {
  return <Page>
    <header><h1>How we check our numbers</h1><Intro>Where the figures come from, what the AI may do, and where the limits are.</Intro></header>
    {PARTS.map(([title, text]) => <Panel key={title}><h2>{title}</h2><p>{text}</p></Panel>)}
    <p>For technical readers: the currency figures are also checked in kdb+/q on <Link to="/currency-risk">Currency risk</Link>. See{' '}
      <Link to="/system-health">System Health</Link> and the <a href="https://github.com/FarnazNK/finvision" target="_blank" rel="noopener noreferrer">source code</a>.</p>
  </Page>;
}
