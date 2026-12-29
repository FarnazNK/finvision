import { AppThemeProvider, STORAGE_KEY } from './AppThemeProvider';
import { initialData } from '@/app/store';
import { selectThemeMode } from '@/features/ui/uiSlice';
import { renderWithProviders } from '@/test/utils';

const staleDark = { ui: { ...initialData().ui, themeMode: 'dark' as const } };

describe('<AppThemeProvider />', () => {
  beforeEach(() => window.localStorage.clear());

  test('applies the light default over a stale theme restored from before the redesign', () => {
    const { store } = renderWithProviders(<AppThemeProvider>app</AppThemeProvider>, {
      preloadedState: staleDark,
    });
    expect(selectThemeMode(store.getState())).toBe('light');
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('light');
  });

  test('keeps a choice the visitor made after the redesign', () => {
    window.localStorage.setItem(STORAGE_KEY, 'dark');
    const { store } = renderWithProviders(<AppThemeProvider>app</AppThemeProvider>, {
      preloadedState: staleDark,
    });
    expect(selectThemeMode(store.getState())).toBe('dark');
  });
});
