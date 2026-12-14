import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import styled from 'styled-components';
import { useAppStore } from '@/app/hooks';
import {
  makeSelectTopHoldings,
  selectAllocationByAssetClass,
  selectCurve,
  selectDayChange,
  selectDayChangePct,
  selectHoldingsCount,
  selectTotalCostBasis,
  selectTotalGain,
  selectTotalGainPct,
  selectTotalValue,
} from '@/features/portfolio/portfolioSlice';
import { Badge, Card, KpiTile, SegmentedControl, TickerBadge } from '@/components/primitives';
import { makeSelectRecentTransactions } from '@/features/transactions/transactionsSlice';
import { PortfolioCurveChart } from '@/components/charts/PortfolioCurveChart';
import { AllocationDonut } from '@/components/charts/AllocationDonut';
import { ASSET_CLASS_LABEL, formatDate, formatMoney, formatPercent } from '@/utils/format';
import { media } from '@/utils/responsive';

type Range = '1W' | '1M' | '3M' | '6M' | '1Y';
const RANGE_DAYS: Record<Range, number> = {
  '1W': 7,
  '1M': 30,
  '3M': 90,
  '6M': 180,
  '1Y': 365,
};

const RANGE_OPTIONS = [
  { value: '1W', label: '1W', ariaLabel: '1 week' },
  { value: '1M', label: '1M', ariaLabel: '1 month' },
  { value: '3M', label: '3M', ariaLabel: '3 months' },
  { value: '6M', label: '6M', ariaLabel: '6 months' },
  { value: '1Y', label: '1Y', ariaLabel: '1 year' },
] as const;

export function OverviewPage() {
  const [range, setRange] = useState<Range>('1M');
  const totalValue = useAppStore(selectTotalValue);
  const costBasis = useAppStore(selectTotalCostBasis);
  const totalGain = useAppStore(selectTotalGain);
  const totalGainPct = useAppStore(selectTotalGainPct);
  const dayChange = useAppStore(selectDayChange);
  const dayChangePct = useAppStore(selectDayChangePct);
  const curve = useAppStore(selectCurve);
  const allocation = useAppStore(selectAllocationByAssetClass);
  const holdingsCount = useAppStore(selectHoldingsCount);
  const topHoldingsSelector = useMemo(() => makeSelectTopHoldings(5), []);
  const topHoldings = useAppStore(topHoldingsSelector);
  const currency = 'USD'; // Demo values are denominated in USD, not converted.
  const recentSelector = useMemo(() => makeSelectRecentTransactions(5), []);
  const recent = useAppStore(recentSelector);

  return (
    <Page>
      <PageHeader>
        <div>
          <Eyebrow>
            Simulated market data · USD · {formatDate(Date.now(), 'medium')}
          </Eyebrow>
          <Title>
            Portfolio overview
          </Title>
          <Subtitle>Simulated demo portfolio only. Saved account holdings are not displayed here.</Subtitle>
        </div>
        <QuickNav aria-label="Quick links">
          <QuickLink to="/holdings">Holdings</QuickLink>
          <QuickLink to="/markets">Market Explorer</QuickLink>
          <QuickLink to="/portfolio-lab">Portfolio Lab</QuickLink>
          <QuickLink to="/watchlist">Watchlist</QuickLink>
        </QuickNav>
      </PageHeader>

      <SectionLabel>Portfolio snapshot</SectionLabel>
      <KpiGrid aria-label="Portfolio metrics">
        <Card padded>
          <KpiTile
            label="Total value"
            value={formatMoney(totalValue, { currency })}
            secondary="USD · simulated"
          />
        </Card>
        <Card padded>
          <KpiTile
            label="Unrealized gain"
            value={formatMoney(totalGain, { currency, signed: true })}
            changePct={totalGainPct}
            secondary={`Cost basis ${formatMoney(costBasis, { currency, compact: true })}`}
          />
        </Card>
        <Card padded>
          <KpiTile
            label="Day's change"
            value={formatMoney(dayChange, { currency, signed: true })}
            changePct={dayChangePct}
            secondary="Across all positions"
          />
        </Card>
        <Card padded>
          <KpiTile
            label="Positions"
            value={String(holdingsCount)}
            secondary={`${allocation.length} asset classes`}
            tone="neutral"
          />
        </Card>
      </KpiGrid>

      <SectionLabel>Performance &amp; allocation</SectionLabel>
      <Grid>
        <Card
          title="Portfolio value (USD)"
          description={`Performance over the last ${rangeLabel(range)}`}
          actions={
            <SegmentedControl
              label="Time range"
              size="sm"
              value={range}
              onChange={setRange}
              options={RANGE_OPTIONS}
            />
          }
          className="wide-dashboard-card"
        >
          <PortfolioCurveChart points={curve} range={RANGE_DAYS[range]} currency={currency} />
        </Card>

        <Card title="Allocation" description="By asset class">
          <AllocationDonut data={allocation} totalValue={totalValue} currency={currency} />
        </Card>

        <Card
          title="Top holdings"
          description="Your five largest positions"
          actions={<CardLink to="/holdings">View all</CardLink>}
          className="wide-dashboard-card"
        >
          <HoldingList>
            {topHoldings.map((h) => {
              const value = h.quantity * h.price;
              return (
                <HoldingRow key={h.id}>
                  <TickerBadge symbol={h.symbol} />
                  <RowText>
                    <RowName>{h.name}</RowName>
                    <RowSub>
                      {h.symbol} · {ASSET_CLASS_LABEL[h.assetClass] ?? h.assetClass}
                    </RowSub>
                  </RowText>
                  <RowValue>
                    <strong>{formatMoney(value, { currency, compact: true })}</strong>
                    <RowPct $positive={h.dayChangePct >= 0}>
                      {formatPercent(h.dayChangePct)}
                    </RowPct>
                  </RowValue>
                </HoldingRow>
              );
            })}
          </HoldingList>
        </Card>

        <Card
          title="Recent activity"
          description="Latest transactions"
          actions={<CardLink to="/transactions">View all</CardLink>}
        >
          <HoldingList>
            {recent.map((tx) => (
              <ActivityRow key={tx.id}>
                <RowText>
                  <RowName>{tx.description}</RowName>
                  <RowSub>
                    {formatDate(tx.date, 'medium')}
                    {tx.status !== 'settled' && (
                      <>
                        {' · '}
                        <Badge tone={tx.status === 'pending' ? 'warn' : 'danger'}>{tx.status}</Badge>
                      </>
                    )}
                  </RowSub>
                </RowText>
                <RowValue>
                  <RowAmount $positive={tx.amount >= 0}>
                    {formatMoney(tx.amount, { currency, signed: true })}
                  </RowAmount>
                </RowValue>
              </ActivityRow>
            ))}
          </HoldingList>
        </Card>
      </Grid>
      <SectionLabel>Keep exploring</SectionLabel>
      <ExploreGrid aria-label="Keep exploring">
        {EXPLORE.map(item => (
          <ExploreTile key={item.to} to={item.to}>
            <strong>{item.title}</strong>
            <span>{item.body}</span>
            <ExploreCta aria-hidden="true">{item.cta} →</ExploreCta>
          </ExploreTile>
        ))}
      </ExploreGrid>
    </Page>
  );
}

const EXPLORE = [
  { to: '/markets', title: 'Live stock and ETF prices', body: 'TradingView quotes, charts and fundamentals, plus published exchange rates and yields.', cta: 'Market Explorer' },
  { to: '/research', title: 'Ask about this portfolio', body: 'Plain-language answers whose figures come from deterministic tools and are cited.', cta: 'AI Research Analyst' },
  { to: '/portfolio-lab', title: 'Test a different allocation', body: 'Change target weights, run an out-of-sample backtest and compare with equal weight.', cta: 'Portfolio Lab' },
];

function rangeLabel(r: Range): string {
  return { '1W': 'week', '1M': 'month', '3M': '3 months', '6M': '6 months', '1Y': 'year' }[r];
}

const Page = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  ${media.md`gap: ${({ theme }) => theme.space[6]};`}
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
  margin-top: ${({ theme }) => theme.space[2]};
  letter-spacing: -0.035em;
  font-weight: ${({ theme }) => theme.fontWeight.bold};

  ${media.md`font-size: ${({ theme }) => theme.fontSize['3xl']};`}
`;

const Subtitle = styled.p`
  margin-top: ${({ theme }) => theme.space[1]};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.sm};
`;


const KpiGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: ${({ theme }) => theme.space[3]};

  @media (max-width: 520px) {
    gap: 8px;
    & > section > div { padding: 10px; }
    & > section > div > div { gap: 5px; }
    & > section > div > div > div:nth-child(2) { font-size: clamp(15px, 4.4vw, 21px); }
    & > section > div > div > div:last-child { font-size: 11px; gap: 4px; }
    & > section > div > div > div:first-child > div { font-size: 12px; }
  }

  ${media.sm`gap: ${({ theme }) => theme.space[4]};`}
  ${media.lg`grid-template-columns: repeat(4, minmax(0, 1fr));`}
`;

const Grid = styled.div`
  display: grid;
  grid-template-columns: 1fr;
  gap: ${({ theme }) => theme.space[4]};

  ${media.lg`grid-template-columns: repeat(3, minmax(0, 1fr)); 
    .wide-dashboard-card { grid-column: span 2; }`}
`;

const HoldingList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
`;

const HoldingRow = styled.li`
  display: grid;
  grid-template-columns: 36px 1fr auto;
  gap: ${({ theme }) => theme.space[3]};
  align-items: center;
  padding: ${({ theme }) => `${theme.space[3]} 0`};
  border-bottom: 1px solid ${({ theme }) => theme.color.border};

  &:last-child {
    border-bottom: none;
  }
`;


const RowText = styled.div`
  min-width: 0;
`;

const RowName = styled.div`
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  color: ${({ theme }) => theme.color.text};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const RowSub = styled.div`
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
`;

const RowValue = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  font-variant-numeric: tabular-nums;
  font-size: ${({ theme }) => theme.fontSize.sm};
`;

const RowPct = styled.span<{ $positive: boolean }>`
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ $positive, theme }) =>
    $positive ? theme.color.success : theme.color.danger};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
`;

const SectionLabel = styled.h2`
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  letter-spacing: 0.12em;
  text-transform: uppercase;
`;

const QuickNav = styled.nav`
  display: none;
  ${media.md`display: flex;`}
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space[2]};
`;

const QuickLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  ${media.md`min-height: 36px;`}
  padding: 0 ${({ theme }) => theme.space[4]};
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.color.surface};
  -webkit-backdrop-filter: ${({ theme }) => theme.glass.blur};
  backdrop-filter: ${({ theme }) => theme.glass.blur};
  box-shadow: ${({ theme }) => theme.glass.highlight};
  color: ${({ theme }) => theme.color.text};
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  transition: border-color ${({ theme }) => theme.motion.fast}, color ${({ theme }) => theme.motion.fast};

  &:hover {
    text-decoration: none;
    border-color: ${({ theme }) => theme.color.primary};
    color: ${({ theme }) => theme.color.primary};
  }
`;

const CardLink = styled(Link)`
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  white-space: nowrap;
`;

const ActivityRow = styled.li`
  display: grid;
  grid-template-columns: 1fr auto;
  gap: ${({ theme }) => theme.space[3]};
  align-items: center;
  padding: ${({ theme }) => `${theme.space[3]} 0`};
  border-bottom: 1px solid ${({ theme }) => theme.color.border};

  &:last-child {
    border-bottom: none;
  }
`;

const RowAmount = styled.strong<{ $positive: boolean }>`
  color: ${({ $positive, theme }) => ($positive ? theme.color.success : theme.color.text)};
`;

const ExploreGrid = styled.nav`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: ${({ theme }) => theme.space[4]};
  ${media.md`grid-template-columns: repeat(3, minmax(0, 1fr));`}
`;

const ExploreTile = styled(Link)`
  display: grid;
  gap: ${({ theme }) => theme.space[2]};
  align-content: start;
  padding: ${({ theme }) => theme.space[5]};
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ theme }) => theme.color.surface};
  color: ${({ theme }) => theme.color.text};
  text-decoration: none;
  transition: border-color ${({ theme }) => theme.motion.fast}, transform ${({ theme }) => theme.motion.fast};
  strong { font-size: ${({ theme }) => theme.fontSize.md}; }
  span { color: ${({ theme }) => theme.color.textMuted}; font-size: ${({ theme }) => theme.fontSize.sm}; line-height: 1.5; }
  &:hover { border-color: ${({ theme }) => theme.color.primary}; transform: translateY(-1px); }
  @media (prefers-reduced-motion: reduce) { &:hover { transform: none; } }
`;

const ExploreCta = styled.span`
  && { color: ${({ theme }) => theme.color.primary}; font-weight: ${({ theme }) => theme.fontWeight.medium}; }
`;
