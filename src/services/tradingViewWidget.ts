// TradingView widgets run in a frame on TradingView's own origin. allow-same-origin
// applies to that cross-origin frame only; it cannot reach FinVision's origin.
// An opaque-origin srcdoc frame breaks the widgets, so they rendered blank.
export const TRADINGVIEW_SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox';

export type TradingViewWidget = 'ticker-tape' | 'advanced-chart' | 'symbol-info' | 'financials' | 'market-overview';

// Some widgets (symbol-info) read the symbol only from the query string and ignore it in the hash.
export function tradingViewWidgetUrl(kind: TradingViewWidget, settings: Record<string, unknown>): string {
  const symbol = typeof settings.symbol === 'string' ? '&symbol=' + encodeURIComponent(settings.symbol) : '';
  return 'https://www.tradingview-widget.com/embed-widget/' + kind + '/?locale=en' + symbol + '#' +
    encodeURIComponent(JSON.stringify(settings));
}
