import { Button } from '@/components/primitives';

/** Shown when a page's own file cannot be downloaded. */
export function PageLoadError() {
  return <div role="alert">
    <h1>This page did not load</h1>
    <p>FinVision may have been updated, or you may be offline.</p>
    <Button variant="primary" onClick={() => window.location.reload()}>Reload</Button>
  </div>;
}
