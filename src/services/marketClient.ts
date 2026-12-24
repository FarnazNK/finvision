import { API_BASE_URL } from './apiConfig';
import { publicFxSchema, parseResponse, type PublicFxHistory, type PublicFxSeries } from './schemas';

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
