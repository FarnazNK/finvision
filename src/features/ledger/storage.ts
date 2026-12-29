/**
 * Where the workbook is kept. Today that is this browser. A signed-in store can
 * implement the same three calls against a database without changing any page.
 */
import { workbookSchema, type Workbook } from './workbook';

export interface WorkbookStore {
  load(): Promise<Workbook | undefined>;
  save(book: Workbook): Promise<void>;
  clear(): Promise<void>;
}

const KEY = 'finvision.workbook.v1';

export const browserStore: WorkbookStore = {
  async load() {
    try {
      const found = workbookSchema.safeParse(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
      return found.success ? found.data : undefined;
    } catch { return undefined; }
  },
  async save(book) { localStorage.setItem(KEY, JSON.stringify(book)); },
  async clear() { localStorage.removeItem(KEY); },
};
