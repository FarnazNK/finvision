import { makeStore } from '@/app/store';
import {
  selectSidebarCollapsed,
  selectThemeMode,
  } from '@/features/ui/uiSlice';

describe('ui slice', () => {
  test('defaults to the dark glass theme', () => {
    expect(selectThemeMode(makeStore().getState())).toBe('dark');
  });

  test('themeModeChanged updates the mode', () => {
    const store = makeStore();
    store.getState().themeModeChanged('light');
    expect(selectThemeMode(store.getState())).toBe('light');
  });

  test('sidebarToggled flips the collapsed flag', () => {
    const store = makeStore();
    const before = selectSidebarCollapsed(store.getState());
    store.getState().sidebarToggled();
    expect(selectSidebarCollapsed(store.getState())).toBe(!before);
  });
});
