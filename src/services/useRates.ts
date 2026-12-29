import { useEffect, useState } from 'react';
import type { Dataset } from './marketDatasets';
import { fetchRates } from './fxRates';

/** The visitor's own calendar day, not UTC, so "today" is right in the evening too. */
export const localToday = () => new Intl.DateTimeFormat('sv-SE').format(new Date());

let cached: { day: string; rates: Record<string, Dataset> } | undefined;

export function useRates() {
  const today = localToday();
  const [rates, setRates] = useState(cached?.day === today ? cached.rates : undefined);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (cached?.day === today) return;
    const controller = new AbortController();
    setFailed(false);
    fetchRates(today, controller.signal).then(found => {
      cached = { day: today, rates: found };
      setRates(found);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [today, attempt]);
  return { today, rates, failed, retry: () => setAttempt(n => n + 1) };
}
