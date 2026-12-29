/**
 * Interface settings, held in a Zustand store and saved in the browser.
 * Bills and papers live in WorkbookContext, not here.
 */
import { createStore, type StoreApi } from 'zustand/vanilla';
import { produce } from 'immer';
import { createUIActions, initialUIState, type UIActions, type UIState } from '@/features/ui/uiSlice';
import { validatePersisted } from '@/app/persistedSchema';

export interface AppData {
  ui: UIState;
}

export type RootState = AppData & UIActions;
export type AppStore = StoreApi<RootState>;

/** Applies an immer recipe to the store's data. */
export type Mutate = (recipe: (draft: AppData) => void) => void;

export const STORAGE_KEY = 'finvision-state-v2';
const LEGACY_STORAGE_KEYS = ['finvision-state-v1'];

/** Build a store; tests call this for an isolated instance. */
export function makeStore(preloaded?: Partial<AppData>): AppStore {
  return createStore<RootState>()((set) => {
    const mutate: Mutate = (recipe) =>
      set((state) =>
        produce(state, (draft) => {
          recipe(draft as AppData);
        }),
      );
    return { ui: preloaded?.ui ?? initialUIState(), ...createUIActions(mutate) };
  });
}

/** Larger saved state is ignored rather than parsed (corrupt or tampered). */
const MAX_SAVED_BYTES = 1_000_000;

export function loadPersistedData(storage: Storage = localStorage): Partial<AppData> | undefined {
  try {
    let saved = storage.getItem(STORAGE_KEY);
    for (const key of LEGACY_STORAGE_KEYS) {
      saved = saved ?? storage.getItem(key);
      storage.removeItem(key);
    }
    if (!saved || saved.length > MAX_SAVED_BYTES) return undefined;
    return validatePersisted(JSON.parse(saved));
  } catch {
    return undefined;
  }
}

/** The app's store, restored from and saved to localStorage. */
export const store = makeStore(loadPersistedData());

store.subscribe((state) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ui: state.ui }));
  } catch {
    // Storage can be disabled or full; the in-memory store remains usable.
  }
});
