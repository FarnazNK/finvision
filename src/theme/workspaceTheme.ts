import { darkTheme, type AppTheme } from './tokens';

// Figma workspace tokens, scoped to AppShell so the marketing page is unchanged.
export function workspaceTheme(outer: AppTheme = darkTheme): AppTheme {
  if (outer.name !== 'dark') return outer;
  return {
    ...outer,
    color: { ...outer.color, bg: '#10151c', surface: '#181f29', surfaceSolid: '#151b23',
      surfaceAlt: '#273444', border: '#313d4b', borderStrong: '#536d85', text: '#eef2f5',
      textMuted: '#aab7c4', textSubtle: '#aab7c4', primary: '#9ab8ff', primaryHover: '#7ea6ec',
      primaryText: '#10151c', accent: '#344e6a', success: '#62d6b1', warn: '#e7b76b',
      danger: '#f58a84', chartGrid: '#303c48', focusRing: '#9ab8ff' },
    radius: { ...outer.radius, md: '4px', lg: '4px', xl: '4px' },
    layout: { ...outer.layout, sidebarWidth: '220px' },
  };
}
