import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { localToday } from '@/services/useRates';
import { browserStore, type WorkbookStore } from './storage';
import { EMPTY, example, type Workbook } from './workbook';

interface Value {
  book: Workbook;
  /** True while only the made-up example is open. It is never saved. */
  sample: boolean;
  /** Set when the browser refuses to save. */
  unsaved: boolean;
  /** Pass keepSample for changes that add nothing of the visitor's own. Anything else leaves the example and starts empty. */
  update: (change: (book: Workbook) => Workbook, keepSample?: boolean) => void;
  loadExample: () => void;
  clear: () => void;
}
/** Something was entered. Otherwise the page opens on the example. */
const hasOwn = (book?: Workbook): book is Workbook => Boolean(book && (book.opening || book.minimum || book.entries.length || book.documents.length || book.paid.length || book.decisions.length));
const Context = createContext<Value | null>(null);

export function WorkbookProvider({ children, store = browserStore }: { children: ReactNode; store?: WorkbookStore }) {
  const [state, setState] = useState({ book: EMPTY, sample: false });
  const [ready, setReady] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  useEffect(() => {
    let open = true;
    store.load().then(book => { if (open) setState(now => now.book !== EMPTY ? now
      : hasOwn(book) ? { book, sample: false } : { book: example(localToday()), sample: true }); })
      .finally(() => { if (open) setReady(true); });
    return () => { open = false; };
  }, [store]);
  useEffect(() => {
    if (!ready || state.sample) return;
    (state.book === EMPTY ? store.clear() : store.save(state.book)).then(() => setUnsaved(false), () => setUnsaved(true));
  }, [ready, state, store]);
  const update = useCallback<Value['update']>((change, keepSample = false) =>
    setState(now => ({ book: change(now.sample && !keepSample ? EMPTY : now.book), sample: now.sample && keepSample })), []);
  const value = useMemo<Value>(() => ({
    ...state, unsaved, update,
    loadExample: () => setState({ book: example(localToday()), sample: true }),
    clear: () => setState({ book: EMPTY, sample: false }),
  }), [state, unsaved, update]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useWorkbook() {
  const value = useContext(Context);
  if (!value) throw new Error('useWorkbook needs WorkbookProvider');
  return value;
}
