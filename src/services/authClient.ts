import { z } from 'zod';
import { API_BASE_URL } from './apiConfig';
import {
  apiErrorSchema,
  authResponseSchema,
  credentialsSchema,
  parseResponse,
  type AuthResponse,
} from './schemas';

export type { AuthResponse };

const TOKEN_KEY = 'finvision-access-token';
const HOLDINGS_PATH = '/api/portfolio/holdings';

export function getAccessToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function clearAccessToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
}

export async function authenticate(
  path: 'register' | 'login',
  email: string,
  password: string,
): Promise<void> {
  // Same rules the form enforces, re-checked here so no caller can skip them.
  const credentials = credentialsSchema.parse({ email, password });

  const response = await fetch(`${API_BASE_URL}/api/auth/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(credentials),
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const parsed = apiErrorSchema.safeParse(body);
    throw new Error(
      parsed.success ? parsed.data.detail : `Authentication failed: ${response.status}`,
    );
  }
  const data = parseResponse(authResponseSchema, await response.json(), `/api/auth/${path}`);
  sessionStorage.setItem(TOKEN_KEY, data.accessToken);
}

const userSchema = z.object({id:z.number().int().positive(),email:z.string().email()});
const holdingInputSchema = z.object({
  symbol:z.string().trim().min(1).max(20).transform(s=>s.toUpperCase()),
  name:z.string().trim().min(1).max(200),
  assetClass:z.enum(['equity','fixed_income','cash','alternative','crypto']),
  quantity:z.number().finite().positive(),costBasis:z.number().finite().nonnegative(),
  currency:z.literal('USD'),
});
const savedHoldingSchema = holdingInputSchema.omit({currency:true}).extend({id:z.number().int().positive(),currency:z.string().length(3)});
export type SavedHolding = z.infer<typeof savedHoldingSchema>;
export type HoldingInput = z.input<typeof holdingInputSchema>;
async function accountRequest(
  path: string,
  signal: AbortSignal,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  body?: HoldingInput,
): Promise<Response> {
  const token = getAccessToken();
  if (!token) throw new Error('Sign in required.');
  const response = await fetch(API_BASE_URL + path, {
    signal,
    method,
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(holdingInputSchema.parse(body)) } : {}),
  });
  if (response.status === 401) throw new Error('Session expired. Sign out and sign in again.');
  if (response.status === 404) throw new Error('This holding no longer exists. Reload the page.');
  if (!response.ok) throw new Error('Account request failed (' + response.status + ').');
  return response;
}
export async function fetchAccount(signal: AbortSignal) {
  const response = await accountRequest('/api/auth/me', signal);
  return parseResponse(userSchema, await response.json(), '/api/auth/me');
}
export async function fetchSavedHoldings(signal: AbortSignal) {
  const response = await accountRequest(HOLDINGS_PATH, signal);
  return parseResponse(z.array(savedHoldingSchema), await response.json(), HOLDINGS_PATH);
}
export async function saveHolding(input: HoldingInput, signal: AbortSignal) {
  const response = await accountRequest(HOLDINGS_PATH, signal, 'POST', input);
  return parseResponse(savedHoldingSchema, await response.json(), HOLDINGS_PATH);
}
export async function updateHolding(id: number, input: HoldingInput, signal: AbortSignal) {
  const response = await accountRequest(`${HOLDINGS_PATH}/${id}`, signal, 'PUT', input);
  return parseResponse(savedHoldingSchema, await response.json(), HOLDINGS_PATH);
}
export async function deleteHolding(id: number, signal: AbortSignal): Promise<void> {
  await accountRequest(`${HOLDINGS_PATH}/${id}`, signal, 'DELETE');
}
