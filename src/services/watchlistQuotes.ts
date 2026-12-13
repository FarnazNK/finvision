import type { MarketQuote } from './schemas';

// Reject error sentinels; never substitute simulation or assume currency.
export function validateWatchlistQuote(quote: MarketQuote, symbol: string, now = Date.now()): MarketQuote {
  if (quote.symbol !== symbol || !Number.isFinite(quote.current) || quote.current <= 0 ||
      !Number.isFinite(quote.changePercent) || !Number.isInteger(quote.timestamp) ||
      quote.timestamp <= 0 || quote.timestamp * 1000 > now + 60000) throw new Error('Invalid quote');
  return quote;
}
export function quoteLink(symbol: string): string {
  const fixed: Record<string,string> = {
    NVDA:'NASDAQ-NVDA', TSLA:'NASDAQ-TSLA', GOOGL:'NASDAQ-GOOGL', 'BRK.B':'NYSE-BRK.B',
    AAPL:'NASDAQ-AAPL', MSFT:'NASDAQ-MSFT', AMZN:'NASDAQ-AMZN', SPY:'AMEX-SPY', VTI:'AMEX-VTI',
  };
  return Object.prototype.hasOwnProperty.call(fixed,symbol)
    ? 'https://www.tradingview.com/symbols/'+fixed[symbol]+'/'
    : 'https://www.tradingview.com/search/?query='+encodeURIComponent(symbol);
}
