import { tradingViewWidgetUrl } from './tradingViewWidget';

it('puts the symbol in the query string, where single-symbol widgets read it', () => {
  const url = new URL(tradingViewWidgetUrl('symbol-info', { symbol: 'NASDAQ:MSFT', colorTheme: 'dark' }));
  expect(url.searchParams.get('symbol')).toBe('NASDAQ:MSFT');
  expect(url.searchParams.get('locale')).toBe('en');
  expect(JSON.parse(decodeURIComponent(url.hash.slice(1)))).toEqual({ symbol: 'NASDAQ:MSFT', colorTheme: 'dark' });
});

it('adds no symbol parameter for multi-symbol widgets', () => {
  const url = new URL(tradingViewWidgetUrl('market-overview', { colorTheme: 'light' }));
  expect(url.searchParams.has('symbol')).toBe(false);
});
