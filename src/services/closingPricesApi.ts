import { API_BASE_URL } from './apiConfig';
import { closingPricesSchema, type ClosingPrices } from './closingPrices';

export async function fetchClosingPrices(signal?: AbortSignal): Promise<ClosingPrices> {
  const response = await fetch(API_BASE_URL + '/api/markets/closing-prices', { signal });
  if (!response.ok) throw new Error('Closing prices unavailable');
  return closingPricesSchema.parse(await response.json());
}
