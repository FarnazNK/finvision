import { API_BASE_URL } from './apiConfig';
import { getAccessToken } from './authClient';
import { marketQuoteSchema, publicFxSchema, parseResponse, type MarketQuote, type PublicFxHistory, type PublicFxSeries } from './schemas';

export type { MarketQuote } from './schemas';

export async function fetchQuote(
  symbol: string,
  signal?: AbortSignal,
): Promise<MarketQuote> {
  const response = await fetch(
    `${API_BASE_URL}/api/markets/quote?symbol=${encodeURIComponent(symbol)}`,
    {
      signal,
      headers: getAuthHeaders(),
    },
  );
  if (!response.ok) {
    throw new Error(`Market quote request failed: ${response.status}`);
  }
  return parseResponse(marketQuoteSchema, await response.json(), '/api/markets/quote');
}

function getAuthHeaders(): Record<string, string> {
  const token = getAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}
export async function fetchPublicFx(
  series: PublicFxSeries,
  days: 30 | 90 | 365,
  signal?: AbortSignal,
): Promise<PublicFxHistory> {
  const response = await fetch(
    `${API_BASE_URL}/api/markets/public-fx?series=${series}&days=${days}`,
    { signal },
  );
  if (!response.ok) throw new Error('Published FX data unavailable');
  const result = parseResponse(publicFxSchema, await response.json(), '/api/markets/public-fx');
  if (result.series !== series) throw new Error('Unexpected FX series');
  return result;
}
