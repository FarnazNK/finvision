import styled from 'styled-components';
import { Intro, Label, Page, Panel, Small } from '@/features/shortfall/ui';

const PLANS = [
  { name: 'Free', status: 'Available now', items: ['Calculator with Bank of Canada rates', 'Photo and scan reader', 'Repeating bills and mark as paid, saved in your browser', '“Find a way out” on your own bills with fixed rules', 'A few AI agent questions a day on the example company'] },
  { name: 'Business', status: 'Planned, not for sale yet', items: ['Everything in Free', 'An account, so your bills are saved across devices', 'A daily check against new rates, with an email if you would fall short', 'Reports you can download', 'The AI agent on your own papers, with higher limits'] },
  { name: 'Bookkeeper', status: 'Planned, not for sale yet', items: ['Everything in Business', 'Several companies under one login'] },
];
const Grid = styled.div`display: grid; gap: 20px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); ul { margin: 0; padding-left: 18px; display: grid; gap: 8px; font-size: 14px; }`;

export function PricingPage() {
  return <Page>
    <header><h1>Pricing</h1><Intro>FinVision is free today. The paid plans below are ideas, not products you can buy. No card is asked for anywhere on this site.</Intro></header>
    <Grid>{PLANS.map(plan => <Panel key={plan.name}><Label>{plan.status}</Label><h2>{plan.name}</h2><ul>{plan.items.map(item => <li key={item}>{item}</li>)}</ul></Panel>)}</Grid>
    <Small>Prices will be shown here in full before anything goes on sale.</Small>
  </Page>;
}
