import { Link } from 'react-router-dom';
import { Intro, Page, Panel } from '@/features/shortfall/ui';

const PARTS = [
  ['The calculator', 'Your entries are put in date order and converted with Bank of Canada rates. On the same day, bills are paid first. The first bill that takes you below your minimum is the answer. It all happens in your browser.'],
  ['Photos and scans', 'An open model called PP-OCRv6, by the PaddleOCR team, reads the text on your device. Your picture is never uploaded. The first photo downloads the model and the software that runs it, about 60 MB. It can misread, so you check every value before it is added.'],
  ['What the AI sees', 'When you ask a question on the calculator, only common question words are sent, never names or amounts. The AI picks a calculation from a fixed list. Code does the maths and writes the answer. If the AI is unavailable, rules pick instead.'],
  ['Checked in kdb+/q', 'The currency figures can be recalculated in q, a language used in finance. A saved check is shown on Currency risk, and you can run your own.'],
  ['What it cannot do', 'It does not predict rates or give financial advice. Bank fees and spreads are not included. This is a portfolio project, so do not rely on it alone for real decisions.'],
];

export function HowItWorksPage() {
  return <Page>
    <header><h1>How it works</h1><Intro>What happens to your numbers, what the AI does, and where the limits are.</Intro></header>
    {PARTS.map(([title, text]) => <Panel key={title}><h2>{title}</h2><p>{text}</p></Panel>)}
    <p>See also <Link to="/portfolio-lab">Quant Lab</Link>, <Link to="/system-health">System Health</Link> and the{' '}
      <a href="https://github.com/FarnazNK/finvision" target="_blank" rel="noopener noreferrer">source code</a>.</p>
  </Page>;
}
