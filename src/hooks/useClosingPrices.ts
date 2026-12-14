import { useEffect } from 'react';
import { useAppStore } from '@/app/hooks';
import { fetchClosingPrices } from '@/services/closingPricesApi';

/** Loads archived provider closes once; holdings stay on simulated prices if unavailable. */
export function useClosingPrices(enabled: boolean): void {
  const loaded = useAppStore((s) => s.closingPricesLoaded);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    fetchClosingPrices(controller.signal).then(loaded).catch(() => undefined).finally(() => clearTimeout(timer));
    return () => { clearTimeout(timer); controller.abort(); };
  }, [enabled, loaded]);
}
