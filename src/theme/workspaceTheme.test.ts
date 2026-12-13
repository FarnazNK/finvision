import { darkTheme, lightTheme } from './tokens';
import { workspaceTheme } from './workspaceTheme';

describe('workspace theme', () => {
  it('accepts the optional parent theme supplied by ThemeProvider', () => {
    expect(workspaceTheme().color.bg).toBe('#10151c');
    expect(workspaceTheme(undefined).layout.sidebarWidth).toBe('220px');
  });
  it('does not mutate the public theme or override light mode', () => {
    const original = darkTheme.color.bg;
    expect(workspaceTheme(darkTheme).color.bg).toBe('#10151c');
    expect(darkTheme.color.bg).toBe(original);
    expect(workspaceTheme(lightTheme)).toBe(lightTheme);
  });
});
