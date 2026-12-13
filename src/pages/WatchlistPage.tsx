import { useEffect, useState, type FormEvent } from 'react';
import styled from 'styled-components';
import { useAppStore } from '@/app/hooks';
import {
  selectWatchlist,
  } from '@/features/watchlist/watchlistSlice';
import { Button, Card, Input, TickerBadge } from '@/components/primitives';
import { formatRelativeTime } from '@/utils/format';
import { media } from '@/utils/responsive';
import { fetchQuote, type MarketQuote } from '@/services/marketClient';
import { validateWatchlistQuote, quoteLink } from '@/services/watchlistQuotes';

export function WatchlistPage() {
  const watchlistItemAdded = useAppStore((s) => s.watchlistItemAdded);
  const watchlistItemRemoved = useAppStore((s) => s.watchlistItemRemoved);
  const items = useAppStore(selectWatchlist);
  const [symbol, setSymbol] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const key = items.slice(0, 20).map(item => item.symbol).join('|');
  const [quotes, setQuotes] = useState<{ key: string; values: Record<string, MarketQuote | null> }>({key:'', values:{}});
  useEffect(() => {
    const controller = new AbortController();
    const symbols = key ? key.split('|') : [];
    const run = async () => {
      for (const ticker of symbols) {
        if (controller.signal.aborted) return;
        let value: MarketQuote | null = null;
        const request = new AbortController();
        const abort = () => request.abort();
        controller.signal.addEventListener('abort', abort, {once:true});
        const timer = setTimeout(abort, 10000);
        try {
          value = validateWatchlistQuote(await fetchQuote(ticker, request.signal), ticker);
        } catch {
          // Missing, unauthorized or rate-limited quotes are not simulated.
        } finally {
          clearTimeout(timer);
          controller.signal.removeEventListener('abort', abort);
        }
        if (!controller.signal.aborted) setQuotes(prev => ({key, values:{...(prev.key===key ? prev.values : {}), [ticker]:value}}));
      }
    };
    void run();
    return () => controller.abort();
  }, [key, refresh]);

  const handleAdd = (e: FormEvent) => {
    e.preventDefault();
    const sym = symbol.trim().toUpperCase();
    const nm = name.trim() || sym;
    if (!sym) {
      setError('Symbol is required.');
      return;
    }
    if (items.some((i) => i.symbol === sym)) {
      setError(`${sym} is already on your watchlist.`);
      return;
    }
    watchlistItemAdded({ symbol: sym, name: nm });
    setSymbol('');
    setName('');
    setError(null);
  };

  return (
    <Page>
      <PageHeader>
        <div>
          <Eyebrow>Watchlist</Eyebrow>
          <Title>Tracking {items.length} {items.length === 1 ? 'symbol' : 'symbols'}</Title>
          <Subtitle>Symbols you follow but don't yet own.</Subtitle>
        </div>
      </PageHeader>

      <Card title="Add a symbol" description="Use the ticker as displayed by your exchange.">
        <AddRow onSubmit={handleAdd} noValidate>
          <SymbolField>
            <Input
              label="Symbol"
              placeholder="e.g. AMZN"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              maxLength={8}
              autoCapitalize="characters"
              autoComplete="off"
              error={error}
            />
          </SymbolField>
          <NameField>
            <Input
              label="Name (optional)"
              placeholder="Amazon.com, Inc."
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="off"
            />
          </NameField>
          <Submit>
            <Button type="submit">Add to watchlist</Button>
          </Submit>
        </AddRow>
      </Card>

      <Card title="Your watchlist" description="Provider quotes when available; timestamps indicate the last reported observation, not guaranteed real-time data." actions={<Button size="sm" variant="ghost" onClick={() => { setQuotes({key, values:{}}); setRefresh(v=>v+1); }}>Refresh quotes</Button>} padded={false}>
        {items.length === 0 ? (
          <Empty role="status">
            <EmptyTitle>Nothing here yet</EmptyTitle>
            <EmptyHint>Add a symbol above to start tracking.</EmptyHint>
          </Empty>
        ) : (
          <List>
            {items.map((item, index) => {
              const quote = quotes.key === key ? quotes.values[item.symbol] : undefined;
              return (
              <Row key={item.symbol}>
                <TickerBadge symbol={item.symbol} />
                <Stack>
                  <Main>{item.name}</Main>
                  <Sub>
                    {item.symbol} · added {formatRelativeTime(item.addedAt)}
                  </Sub>
                  <Sub>
                    {quote ? <>
                      <strong>{quote.current.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:4})}</strong>
                      {' · '}{quote.changePercent >= 0 ? '+' : ''}{quote.changePercent.toFixed(2)}%
                      {' · Finnhub · '}{new Date(quote.timestamp*1000).toLocaleString()}
                    </> : index >= 20 ? 'Quote refresh limited to first 20 symbols' : quote === null ? 'Quote unavailable' : 'Loading quote…'}
                    {' · '}<a href={quoteLink(item.symbol)} target="_blank" rel="noreferrer">View market quote</a>
                  </Sub>
                </Stack>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => watchlistItemRemoved(item.symbol)}
                  aria-label={`Remove ${item.symbol} from watchlist`}
                >
                  Remove
                </Button>
              </Row>
            );})}
          </List>
        )}
      </Card>
    </Page>
  );
}

const Page = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space[6]};
`;

const PageHeader = styled.header`
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space[4]};
  flex-wrap: wrap;
`;

const Eyebrow = styled.div`
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: ${({ theme }) => theme.color.textMuted};
`;

const Title = styled.h1`
  font-size: ${({ theme }) => theme.fontSize['2xl']};
  margin-top: ${({ theme }) => theme.space[1]};
  letter-spacing: -0.02em;
  ${media.md`font-size: ${({ theme }) => theme.fontSize['3xl']};`}
`;

const Subtitle = styled.p`
  margin-top: ${({ theme }) => theme.space[1]};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.sm};
`;

const AddRow = styled.form`
  display: grid;
  gap: ${({ theme }) => theme.space[3]};
  grid-template-columns: minmax(0, 1fr);
  align-items: end;

  @media (min-width: 1200px) { grid-template-columns: minmax(0, 160px) minmax(0, 1fr) auto; }
`;

const SymbolField = styled.div`min-width: 0;`;
const NameField = styled.div`min-width: 0;`;
const Submit = styled.div`min-width: 0;`;

const List = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
`;

const Row = styled.li`
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) auto;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  padding: ${({ theme }) => `${theme.space[3]} ${theme.space[4]}`};
  border-bottom: 1px solid ${({ theme }) => theme.color.border};

  &:last-child {
    border-bottom: none;
  }
`;


const Stack = styled.div`
  min-width: 0;
`;

const Main = styled.div`
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  color: ${({ theme }) => theme.color.text};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const Sub = styled.div`
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
  overflow-wrap: anywhere;
  a { text-decoration: underline; }
`;

const Empty = styled.div`
  padding: ${({ theme }) => theme.space[12]};
  text-align: center;
`;

const EmptyTitle = styled.div`
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  color: ${({ theme }) => theme.color.text};
  font-size: ${({ theme }) => theme.fontSize.md};
`;

const EmptyHint = styled.div`
  margin-top: ${({ theme }) => theme.space[2]};
  font-size: ${({ theme }) => theme.fontSize.sm};
  color: ${({ theme }) => theme.color.textMuted};
`;
