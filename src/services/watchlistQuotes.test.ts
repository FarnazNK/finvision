import { quoteDocument, quoteLink } from './watchlistQuotes';
it.each([['NVDA','NASDAQ:NVDA'],['TSLA','NASDAQ:TSLA'],['GOOGL','NASDAQ:GOOGL'],['BRK.B','NYSE:BRK.B']])('renders a fixed provider widget for %s',(symbol,exchange)=>{
  const url = quoteDocument(symbol,'dark')!;
  expect(url.startsWith('https://www.tradingview-widget.com/embed-widget/ticker-tape/?locale=en#')).toBe(true);
  const settings = JSON.parse(decodeURIComponent(url.split('#')[1]));
  expect(settings.symbols).toEqual([{proName:exchange}]);
  expect(settings.colorTheme).toBe('dark');
});
it.each(['unknown','__proto__','constructor','<script>alert(1)</script>'])('does not embed arbitrary input %s',symbol=>{
  expect(quoteDocument(symbol,'light')).toBeUndefined();
});
it('links the default instruments to their exchange pages',()=>{
  expect(quoteLink('NVDA')).toContain('NASDAQ-NVDA');
  expect(quoteLink('TSLA')).toContain('NASDAQ-TSLA');
  expect(quoteLink('GOOGL')).toContain('NASDAQ-GOOGL');
  expect(quoteLink('BRK.B')).toContain('NYSE-BRK.B');
  expect(quoteLink('https://evil.example')).toMatch(/^https:\/\/www\.tradingview\.com\//);
});
