import { Link, useSearchParams } from 'react-router-dom';
import styled from 'styled-components';
import { TabPanel, Tabs } from '@/components/primitives';
import { media } from '@/utils/responsive';
import { LiveStockResearch, MarketDatasetPanel, PublishedFxExplorer } from '@/features/markets/MarketDatasetPanel';

const tabs = [
  { value: 'stocks', label: 'Stocks & ETFs' },
  { value: 'fx', label: 'Exchange rates' },
  { value: 'datasets', label: 'Yields & filings' },
] as const;
type MarketTab = typeof tabs[number]['value'];
const isMarketTab = (v: string | null): v is MarketTab => tabs.some(t => t.value === v);

export function MarketsPage() {
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const tab: MarketTab = isMarketTab(requested) ? requested : 'stocks';
  const selectTab = (value: MarketTab) => setParams(value === 'stocks' ? {} : { tab: value }, { replace: true });

  return (
    <Page>
      <PageHeader>
        <div>
          <Eyebrow>Applied AI &amp; Quantitative Research Workbench</Eyebrow>
          <Title>Market Explorer</Title>
          <Subtitle>Published exchange rates, government bond yields, SEC filings, and opt-in live stock quotes.</Subtitle>
        </div>
      </PageHeader>

      <Tabs label="Market data" idBase="markets" value={tab} onChange={selectTab} options={tabs} />
      <TabPanel idBase="markets" value={tab}>
        {tab === 'stocks' && <LiveStockResearch />}
        {tab === 'fx' && <PublishedFxExplorer />}
        {tab === 'datasets' && <>
          <MarketDatasetPanel initialSeries="V39055" />
          <Subtitle>Ingestion status for every dataset is on <Link to="/system-health">System status</Link>.</Subtitle>
        </>}
      </TabPanel>
    </Page>
  );
}

const Page = styled.div`
  min-width: 0;
  width: 100%;
  > * { min-width: 0; max-width: 100%; }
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

