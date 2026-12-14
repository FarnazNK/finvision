import { useState, type FormEvent } from 'react';
import styled, { useTheme } from 'styled-components';
import { useAppStore } from '@/app/hooks';
import {
  selectWatchlist,
  } from '@/features/watchlist/watchlistSlice';
import { Button, Card, Input, TickerBadge } from '@/components/primitives';
import { formatRelativeTime } from '@/utils/format';
import { media } from '@/utils/responsive';
import { quoteLink, quoteDocument } from '@/services/watchlistQuotes';
import { TRADINGVIEW_SANDBOX } from '@/services/tradingViewWidget';
import { selectTradingViewConsent } from '@/features/ui/uiSlice';

export function WatchlistPage() {
  const watchlistItemAdded = useAppStore((s) => s.watchlistItemAdded);
  const watchlistItemRemoved = useAppStore((s) => s.watchlistItemRemoved);
  const items = useAppStore(selectWatchlist);
  const [symbol, setSymbol] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const showQuotes = useAppStore(selectTradingViewConsent);
  const setShowQuotes = useAppStore((s) => s.tradingViewConsentSet);
  const theme = useTheme();
  const colorTheme = theme.name === 'dark' ? 'dark' : 'light';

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

      <Card title="Your watchlist" description="Provider-hosted quotes may be delayed. Loading them shares your connection with TradingView; your choice is remembered in this browser and also applies to Market Explorer." actions={<Button size="sm" variant="ghost" onClick={() => setShowQuotes(!showQuotes)}>{showQuotes ? 'Hide market quotes' : 'Load market quotes'}</Button>} padded={false}>
        {items.length === 0 ? (
          <Empty role="status">
            <EmptyTitle>Nothing here yet</EmptyTitle>
            <EmptyHint>Add a symbol above to start tracking.</EmptyHint>
          </Empty>
        ) : (
          <List>
            {items.map((item, index) => {
              const document = showQuotes && index < 20 ? quoteDocument(item.symbol, colorTheme) : undefined;
              return (
              <Row key={item.symbol}>
                <TickerBadge symbol={item.symbol} />
                <Stack>
                  <Main>{item.name}</Main>
                  <Sub>
                    {item.symbol} · added {formatRelativeTime(item.addedAt)}
                  </Sub>
                  <Sub>
                    {!showQuotes ? 'Market quotes not loaded' : index >= 20 ? 'Quote display limited to first 20 symbols' : !document ? 'Embedded quote unavailable for this symbol' : 'Provider quote below'}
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
                {document && <QuoteFrame title={'TradingView quote for '+item.symbol} sandbox={TRADINGVIEW_SANDBOX} referrerPolicy="no-referrer" src={document} />}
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

const QuoteFrame = styled.iframe`grid-column: 2 / -1; width: 100%; min-width: 0; height: 112px; border: 0;`;
