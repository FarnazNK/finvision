import type { ThemeMode } from '@/types/domain';
import type { Mutate, RootState } from '@/app/store';

export interface UIState {
  themeMode: ThemeMode;
  sidebarCollapsed: boolean;
}

export function initialUIState(): UIState {
  return {
    themeMode: 'dark',
    sidebarCollapsed: false,
  };
}

export interface UIActions {
  themeModeChanged: (mode: ThemeMode) => void;
  themeHydrated: (mode: ThemeMode) => void;
  sidebarToggled: () => void;
}

export function createUIActions(mutate: Mutate): UIActions {
  return {
    themeModeChanged: (mode) =>
      mutate(({ ui }) => {
        ui.themeMode = mode;
      }),
    themeHydrated: (mode) =>
      mutate(({ ui }) => {
        ui.themeMode = mode;
      }),
    sidebarToggled: () =>
      mutate(({ ui }) => {
        ui.sidebarCollapsed = !ui.sidebarCollapsed;
      }),
  };
}

export const selectThemeMode = (s: RootState) => s.ui.themeMode;
export const selectSidebarCollapsed = (s: RootState) => s.ui.sidebarCollapsed;
