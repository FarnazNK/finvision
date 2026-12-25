import { Card } from '@/components/primitives';
import { Muted, TableScroll } from '@/components/layout/ResearchWorkspace';
import * as check from '@/data/kdbCheck.json';

const CURRENCIES = [['usd', 'US dollar'], ['eur', 'Euro'], ['gbp', 'British pound']] as const;
const MEASURES = [['maxDrop', 'biggest drop'], ['annualVol', 'yearly volatility']] as const;
const percent = (value: number) => `${(value * 100).toFixed(4)}%`;
const CODE = `maxDrop:{max 1-x%maxs x}
rets:{1_ -1+x%prev x}
annualVol:{sqrt[252]*sdev rets x}`;

/** A saved result: the site itself calculates in Python and does not run kdb+. */
export function KdbCheckCard() {
  return (
    <Card title="Checked in kdb+/q" description="The same Bank of Canada rates, calculated twice: once in Python and once in q.">
      <TableScroll tabIndex={0} role="region" aria-label="Python and q results">
        <table>
          <thead><tr><th>Result</th><th>Python</th><th>q</th><th>Same?</th></tr></thead>
          <tbody>
            {MEASURES.flatMap(([measure, label]) => CURRENCIES.map(([code, name]) => {
              const python = check.python[measure][code];
              const q = check.q[measure][code];
              return (
                <tr key={measure + code}>
                  <td><strong>{name}</strong><Muted>{label}</Muted></td>
                  <td>{percent(python)}</td>
                  <td>{percent(q)}</td>
                  <td>{Math.abs(python - q) <= 1e-6 ? 'Yes' : 'No'}</td>
                </tr>
              );
            }))}
          </tbody>
        </table>
      </TableScroll>
      <Muted>
        {check.rows} daily rates, {check.start} to {check.end}. Run in KDB-X {check.version} on {check.ranOn}. This is a
        saved result. The website calculates in Python.
      </Muted>
      <details>
        <summary>See the q code</summary>
        <pre style={{ overflowX: 'auto', fontSize: 13 }}><code>{CODE}</code></pre>
        <a href="https://github.com/FarnazNK/finvision/blob/main/market_lab/q/fx_check.q" target="_blank" rel="noopener noreferrer">Full script on GitHub</a>
      </details>
    </Card>
  );
}
