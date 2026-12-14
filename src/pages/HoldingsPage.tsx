import { useMemo, useState } from 'react';
import styled, { css } from 'styled-components';
import { useAppStore } from '@/app/hooks';
import { selectCurrency } from '@/features/ui/uiSlice';
import { selectClosingPrices, selectHoldings } from '@/features/portfolio/portfolioSlice';
import { makeSelectSparkline } from '@/features/markets/marketsSlice';
import { Badge, Card, TickerBadge } from '@/components/primitives';
import { Sparkline } from '@/components/charts/Sparkline';
import {
  ASSET_CLASS_LABEL,
  formatMoney,
  formatNumber,
  formatPercent,
} from '@/utils/format';
import type { Holding } from '@/types/domain';
import { media } from '@/utils/responsive';

type SortKey = 'name' | 'assetClass' | 'quantity' | 'price' | 'value' | 'gain' | 'dayChangePct';
type SortDir = 'asc' | 'desc';

export function HoldingsPage() {
  const holdings = useAppStore(selectHoldings);
  const closing = useAppStore(selectClosingPrices);
  const currency = useAppStore(selectCurrency);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({
    key: 'value',
    dir: 'desc',
  });

  const sorted = useMemo(() => {
    const cmp = (a: Holding, b: Holding) => {
      const va = readSortValue(a, sort.key);
      const vb = readSortValue(b, sort.key);
      if (va < vb) return sort.dir === 'asc' ? -1 : 1;
      if (va > vb) return sort.dir === 'asc' ? 1 : -1;
      return 0;
    };
    return holdings.filter((h) => `${h.name} ${h.symbol} ${h.assetClass}`.toLowerCase().includes(query.trim().toLowerCase())).sort(cmp);
  }, [holdings, sort, query]);

  const totalValue = useMemo(
    () => holdings.reduce((s, h) => s + h.quantity * h.price, 0),
    [holdings],
  );

  const toggleSort = (key: SortKey) => {
    setSort((s) =>
      s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' },
    );
  };

  return (
    <Page>
      <PageHeader>
        <div>
          <Eyebrow>Holdings</Eyebrow>
          <Title>{holdings.length} positions</Title>
          <Subtitle>Sample positions · {formatMoney(totalValue, { currency })} total market value · {closing ? `Tiingo closing prices as of ${closing.asOf}` : 'simulated prices'}</Subtitle>
        </div>
      </PageHeader>

      <SummaryGrid>
        <SummaryCard><SummaryLabel>Portfolio value</SummaryLabel><SummaryValue>{formatMoney(totalValue, { currency })}</SummaryValue></SummaryCard>
        <SummaryCard><SummaryLabel>Active positions</SummaryLabel><SummaryValue>{holdings.length}</SummaryValue></SummaryCard>
        <SummaryCard><SummaryLabel>Asset classes</SummaryLabel><SummaryValue>{new Set(holdings.map((h) => h.assetClass)).size}</SummaryValue></SummaryCard>
      </SummaryGrid>
      <SearchBar>
        <SearchLabel htmlFor="holding-search" className="sr-only">Find an asset</SearchLabel>
        <SearchInput id="holding-search" type="search" placeholder="Search holdings" value={query} onChange={(e) => setQuery(e.target.value)} />
        <ResultCount aria-live="polite">{sorted.length} of {holdings.length} positions</ResultCount>
      </SearchBar>
      <MobileSort>
        <label htmlFor="holdings-sort">Sort by</label>
        <select id="holdings-sort" value={sort.key} onChange={e => setSort(s => ({...s, key: e.target.value as SortKey}))}>
          <option value="value">Market value</option><option value="name">Name</option><option value="assetClass">Asset class</option><option value="quantity">Quantity</option><option value="price">Price</option><option value="gain">Total gain</option><option value="dayChangePct">Day change</option>
        </select>
        <button type="button" onClick={() => setSort(s => ({...s, dir: s.dir === 'asc' ? 'desc' : 'asc'}))}>{sort.dir === 'asc' ? 'Ascending' : 'Descending'}</button>
      </MobileSort>
      <MobileList aria-label="Holdings">
        {sorted.length === 0 && <EmptyNote>No holdings match your search.</EmptyNote>}
        {sorted.map((h) => {
          const value = h.quantity * h.price;
          const gain = (h.price - h.costBasis) * h.quantity;
          const gainPct = h.costBasis > 0 ? (h.price - h.costBasis) / h.costBasis : 0;
          return (
            <MobileItem key={h.id}>
              <NameCell>
                <TickerBadge symbol={h.symbol} />
                <NameStack>
                  <NameMain>{h.name}</NameMain>
                  <NameSub>
                    {h.symbol} · {formatNumber(h.quantity, h.assetClass === 'cash' ? 0 : 2)} @ {formatMoney(h.price, { currency })}
                  </NameSub>
                </NameStack>
              </NameCell>
              <MobileFigures>
                <strong>{formatMoney(value, { currency })}</strong>
                <Pct $positive={gain >= 0}>
                  {formatMoney(gain, { currency, signed: true, compact: true })} ({formatPercent(gainPct)})
                </Pct>
                <Pct $positive={h.dayChangePct >= 0}>Day: {formatPercent(h.dayChangePct)}</Pct>
              </MobileFigures>
            </MobileItem>
          );
        })}
      </MobileList>

      <DesktopCard padded={false}>
        <TableScroll>
          <Table role="table" aria-label="Holdings">
            <thead>
              <tr>
                <ThSortable scope="col" $align="left" sort={sort} k="name" onClick={() => toggleSort('name')}>
                  Name
                </ThSortable>
                <ThSortable scope="col" $align="left" sort={sort} k="assetClass" onClick={() => toggleSort('assetClass')}>
                  Class
                </ThSortable>
                <ThSortable scope="col" $align="right" sort={sort} k="quantity" onClick={() => toggleSort('quantity')}>
                  Qty
                </ThSortable>
                <ThSortable scope="col" $align="right" sort={sort} k="price" onClick={() => toggleSort('price')}>
                  Price
                </ThSortable>
                <ThSortable scope="col" $align="right" sort={sort} k="dayChangePct" onClick={() => toggleSort('dayChangePct')}>
                  Day
                </ThSortable>
                <ThSortable scope="col" $align="right" sort={sort} k="value" onClick={() => toggleSort('value')}>
                  Value
                </ThSortable>
                <ThSortable scope="col" $align="right" sort={sort} k="gain" onClick={() => toggleSort('gain')}>
                  Total return
                </ThSortable>
                <Th scope="col" $align="right" aria-label="Trend">
                  Trend
                </Th>
              </tr>
            </thead>
            <tbody>
              {sorted.length === 0 && <tr><Td $align="left" colSpan={8}>No holdings match your search.</Td></tr>}
              {sorted.map((h) => (
                <HoldingRow key={h.id} holding={h} currency={currency} />
              ))}
            </tbody>
          </Table>
        </TableScroll>
      </DesktopCard>
    </Page>
  );
}

function readSortValue(h: Holding, k: SortKey): number | string {
  switch (k) {
    case 'name':
      return h.name.toLowerCase();
    case 'assetClass':
      return h.assetClass;
    case 'quantity':
      return h.quantity;
    case 'price':
      return h.price;
    case 'value':
      return h.quantity * h.price;
    case 'gain':
      return (h.price - h.costBasis) * h.quantity;
    case 'dayChangePct':
      return h.dayChangePct;
  }
}

function HoldingRow({ holding, currency }: { holding: Holding; currency: string }) {
  // Per-row memoised selector, so each row only re-renders when its own ticks change.
  const sparkSelector = useMemo(() => makeSelectSparkline(holding.symbol), [holding.symbol]);
  const ticks = useAppStore(sparkSelector);

  const value = holding.quantity * holding.price;
  const gain = (holding.price - holding.costBasis) * holding.quantity;
  const gainPct = holding.costBasis > 0 ? (holding.price - holding.costBasis) / holding.costBasis : 0;

  return (
    <Tr>
      <Td $align="left">
        <NameCell>
          <TickerBadge symbol={holding.symbol} size={32} />
          <NameStack>
            <NameMain>{holding.name}</NameMain>
            <NameSub>{holding.symbol}</NameSub>
          </NameStack>
        </NameCell>
      </Td>
      <Td $align="left">
        <Badge tone={toneForAssetClass(holding.assetClass)}>
          {ASSET_CLASS_LABEL[holding.assetClass] ?? holding.assetClass}
        </Badge>
      </Td>
      <Td $align="right">{formatNumber(holding.quantity, holding.assetClass === 'cash' ? 0 : 2)}</Td>
      <Td $align="right">{formatMoney(holding.price, { currency })}</Td>
      <Td $align="right">
        <Pct $positive={holding.dayChangePct >= 0}>
          {formatPercent(holding.dayChangePct)}
        </Pct>
      </Td>
      <Td $align="right">
        <strong>{formatMoney(value, { currency })}</strong>
      </Td>
      <Td $align="right">
        <ReturnStack>
          <span>{formatMoney(gain, { currency, signed: true })}</span>
          <Pct $positive={gain >= 0}>{formatPercent(gainPct)}</Pct>
        </ReturnStack>
      </Td>
      <Td $align="right">
        <Sparkline ticks={ticks} />
      </Td>
    </Tr>
  );
}

function toneForAssetClass(c: Holding['assetClass']) {
  switch (c) {
    case 'equity':
      return 'brand';
    case 'fixed_income':
      return 'info';
    case 'cash':
      return 'neutral';
    case 'alternative':
      return 'warn';
    case 'crypto':
      return 'success';
  }
}

interface ThSortableProps {
  k: SortKey;
  sort: { key: SortKey; dir: SortDir };
  onClick: () => void;
  scope: 'col';
  $align: 'left' | 'right';
  children: React.ReactNode;
}

function ThSortable({ k, sort, onClick, $align, children, scope }: ThSortableProps) {
  const active = sort.key === k;
  const ariaSort: 'ascending' | 'descending' | 'none' = active
    ? sort.dir === 'asc'
      ? 'ascending'
      : 'descending'
    : 'none';
  return (
    <Th scope={scope} $align={$align} aria-sort={ariaSort}>
      <SortBtn type="button" onClick={onClick} $active={active}>
        {children}
        <SortIcon aria-hidden="true">
          {active ? (sort.dir === 'asc' ? '↑' : '↓') : '↕'}
        </SortIcon>
      </SortBtn>
    </Th>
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

const TableScroll = styled.div`
  overflow-x: auto;
`;

const DesktopCard = styled(Card)`
  display: none;
  ${media.md`display: flex;`}
`;

const MobileList = styled.ul`
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ theme }) => theme.color.surface};
  overflow: hidden;
  ${media.md`display: none;`}
`;

const MobileItem = styled.li`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space[3]};
  padding: ${({ theme }) => `${theme.space[3]} ${theme.space[4]}`};
  & + & { border-top: 1px solid ${({ theme }) => theme.color.border}; }

  ${'' /* let the name shrink instead of pushing the figures off-screen */}
  & > div:first-child { min-width: 0; }
`;

const MobileFigures = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  flex-shrink: 0;
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-variant-numeric: tabular-nums;
  span { font-size: ${({ theme }) => theme.fontSize.xs}; }
`;

const EmptyNote = styled.li`
  padding: ${({ theme }) => theme.space[5]};
  color: ${({ theme }) => theme.color.textMuted};
  text-align: center;
`;

const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: ${({ theme }) => theme.fontSize.sm};

  thead tr {
    background: ${({ theme }) => theme.color.surfaceAlt};
    border-bottom: 1px solid ${({ theme }) => theme.color.border};
  }

  /* Quantity and trend are the least important columns; drop them before anything gets cut off. */
  @media (max-width: 1500px) {
    th:nth-child(8), td:nth-child(8) { display: none; }
  }
  @media (max-width: 1220px) {
    th:nth-child(3), td:nth-child(3) { display: none; }
  }
`;

const cellCss = css<{ $align: 'left' | 'right' }>`
  padding: ${({ theme }) => `${theme.space[3]} ${theme.space[4]}`};
  text-align: ${({ $align }) => $align};
  vertical-align: middle;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
`;

const Th = styled.th<{ $align: 'left' | 'right' }>`
  ${cellCss}
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
  text-transform: uppercase;
  letter-spacing: 0.04em;
`;

const SortBtn = styled.button<{ $active: boolean }>`
  appearance: none;
  background: transparent;
  border: none;
  padding: 0;
  font: inherit;
  text-transform: inherit;
  letter-spacing: inherit;
  color: ${({ $active, theme }) => ($active ? theme.color.text : 'inherit')};
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.color.text};
  }
`;

const SortIcon = styled.span`
  font-size: 11px;
  opacity: 0.7;
`;

const Tr = styled.tr`
  border-bottom: 1px solid ${({ theme }) => theme.color.border};

  &:last-child {
    border-bottom: none;
  }

  &:hover {
    background: ${({ theme }) => theme.color.surfaceAlt};
  }
`;

const Td = styled.td<{ $align: 'left' | 'right' }>`
  ${cellCss}
`;

const NameCell = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  min-width: 0;
`;


const NameStack = styled.div`
  display: flex;
  flex-direction: column;
  min-width: 0;
`;

const NameMain = styled.div`
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  color: ${({ theme }) => theme.color.text};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 220px;
`;

const NameSub = styled.div`
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
`;

const Pct = styled.span<{ $positive: boolean }>`
  color: ${({ $positive, theme }) =>
    $positive ? theme.color.success : theme.color.danger};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
`;

const ReturnStack = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
`;

const SummaryGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  & > :first-child { grid-column: 1 / -1; }
  ${media.sm`grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; & > :first-child { grid-column: auto; }`}
`;
const SummaryCard = styled.div`
  padding: 18px 20px;
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ theme }) => theme.color.surface};
`;
const SummaryLabel = styled.div`
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.xs};
  text-transform: uppercase;
  letter-spacing: .08em;
`;
const SummaryValue = styled.div`
  color: ${({ theme }) => theme.color.text};
  font-size: clamp(1.25rem, 1rem + 1.2vw, ${({ theme }) => theme.fontSize['2xl']});
  font-weight: 700;
  letter-spacing: -.035em;
  margin-top: 8px;
  font-variant-numeric: tabular-nums;
`;
const SearchBar = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
`;
const SearchLabel = styled.label`
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: 600;
`;
const SearchInput = styled.input`
  flex: 1;
  min-width: 0;
  max-width: 460px;
  padding: 12px 16px;
  border-radius: ${({ theme }) => theme.radius.md};
  border: 1px solid ${({ theme }) => theme.color.borderStrong};
  background: ${({ theme }) => theme.color.surface};
  color: ${({ theme }) => theme.color.text};
  font: inherit;
  &:focus-visible { outline: 2px solid ${({ theme }) => theme.color.primary}; outline-offset: 2px; }
`;
const ResultCount = styled.span`
  margin-left: auto;
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.sm};
`;

const MobileSort = styled.div`
  display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 13px;
  select, button { min-height: 44px; min-width: 0; background: ${({ theme }) => theme.color.surface}; color: ${({ theme }) => theme.color.text}; border: 1px solid ${({ theme }) => theme.color.border}; border-radius: 4px; padding: 6px; }
  ${media.md`display: none;`}
`;
