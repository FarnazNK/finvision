import { validateWatchlistQuote, quoteLink } from './watchlistQuotes';

const quote = {symbol:'NVDA',current:100,change:2,changePercent:2,high:101,low:98,open:99,previousClose:98,timestamp:1700000000};
it('accepts a dated provider quote without relabeling it as live',()=>{
  expect(validateWatchlistQuote(quote,'NVDA',1700000010000)).toEqual(quote);
});
it.each([{current:0},{timestamp:0},{timestamp:1800000000},{symbol:'TSLA'},{changePercent:Infinity}])('rejects invalid quotes %j',change=>{
  expect(()=>validateWatchlistQuote({...quote,...change},'NVDA',1700000010000)).toThrow();
});
it('links the four default instruments to their actual exchange pages',()=>{
  expect(quoteLink('NVDA')).toContain('NASDAQ-NVDA');
  expect(quoteLink('TSLA')).toContain('NASDAQ-TSLA');
  expect(quoteLink('GOOGL')).toContain('NASDAQ-GOOGL');
  expect(quoteLink('BRK.B')).toContain('NYSE-BRK.B');
  expect(quoteLink('https://evil.example')).toMatch(/^https:\/\/www\.tradingview\.com\//);
});
