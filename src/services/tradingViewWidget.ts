// TradingView widgets run in a frame on TradingView's own origin. allow-same-origin
// applies to that cross-origin frame only; it cannot reach FinVision's origin.
// An opaque-origin srcdoc frame breaks the widgets, so they rendered blank.
export const TRADINGVIEW_SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox';

export type TradingViewWidget = 'ticker-tape' | 'advanced-chart' | 'symbol-info' | 'financials' | 'market-overview';

export function tradingViewWidgetUrl(kind: TradingViewWidget, settings: Record<string, unknown>): string {
  return 'https://www.tradingview-widget.com/embed-widget/' + kind + '/?locale=en#' +
    encodeURIComponent(JSON.stringify(settings));
}
