import type { ReactNode } from 'react';
import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import styled, { ThemeProvider } from 'styled-components';
import { workspaceTheme } from '@/theme/workspaceTheme';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { media } from '@/utils/responsive';

interface Props {
  children: ReactNode;
}

export function AppShell({ children }: Props) {
  const { pathname } = useLocation();
  return (
    <ThemeProvider theme={workspaceTheme}>
    <Root>
      <SkipLink href="#main-content">Skip to main content</SkipLink>
      <Sidebar />
      <Stack>
        <Topbar />
        <Main id="main-content" tabIndex={-1}>
          {children}
        </Main>
        <MobileNavigation key={pathname} />
      </Stack>
    </Root>
    </ThemeProvider>
  );
}

const destinations = [
  {to:'/app', label:'Overview', icon:'M3 11 12 3l9 8v10h-6v-7H9v7H3z'},
  {to:'/markets', label:'Markets', icon:'M3 18 9 11l4 4 8-10M15 5h6v6'},
  {to:'/portfolio-lab', label:'Portfolio', icon:'M3 7h18v14H3zM8 7V3h8v4M3 13h18'},
  {to:'/research', label:'Research', icon:'M3 4h18v13H9l-6 4zM7 8h10M7 12h6'},
] as const;
const extra = [
  {to:'/holdings', label:'Holdings'},
  {to:'/transactions', label:'Activity'},
  {to:'/watchlist', label:'Watchlist'},
  {to:'/system-health', label:'System Health'},
] as const;

function MobileNavigation() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const extraActive = extra.some(item => item.to === pathname);
  return <MobileNav aria-label="Primary" onKeyDown={event => {
    if (event.key === 'Escape' && open) {
      setOpen(false);
      event.currentTarget.querySelector<HTMLButtonElement>('button')?.focus();
    }
  }}>
    {open && <MorePanel id="mobile-more-links">
      {extra.map(item => <MoreLink key={item.to} to={item.to} onClick={() => setOpen(false)}>{item.label}</MoreLink>)}
    </MorePanel>}
    {destinations.map(item => <MobileNavLink key={item.to} to={item.to} end onClick={() => setOpen(false)}>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={item.icon}/></svg>
      {item.label}
    </MobileNavLink>)}
    <MoreButton type="button" aria-expanded={open} aria-controls={open ? 'mobile-more-links' : undefined} data-active={extraActive} onClick={() => setOpen(value => !value)}>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>
      More
    </MoreButton>
  </MobileNav>;
}

const Root = styled.div`
  display: flex;
  min-height: 100vh;
  min-height: 100dvh;
  background: ${({ theme }) => theme.color.bg};
  color: ${({ theme }) => theme.color.text};
  color-scheme: ${({ theme }) => theme.name};
`;

const Stack = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0; /* prevents grid blowouts inside flex */
`;

const Main = styled.main`
  flex: 1;
  min-width: 0;
  padding: 14px 12px calc(76px + env(safe-area-inset-bottom, 0px));
  scroll-margin-top: 12px;
  max-width: ${({ theme }) => theme.layout.contentMaxWidth};
  width: 100%;
  margin: 0 auto;
  &:focus {
    outline: none;
  }

  ${media.md`padding: 22px 28px 32px;`}
`;

const MobileNav = styled.nav`
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  position: fixed;
  inset-inline: 0;
  bottom: 0;
  z-index: ${({ theme }) => theme.z.sticky};
  padding: 4px max(4px, env(safe-area-inset-right, 0px)) calc(4px + env(safe-area-inset-bottom, 0px)) max(4px, env(safe-area-inset-left, 0px));
  border-top: 1px solid ${({ theme }) => theme.color.border};
  background: ${({ theme }) => theme.color.surfaceSolid};
  ${media.md`display: none;`}
`;

const MobileNavLink = styled(NavLink)`
  min-width: 0;
  min-height: 52px;
  padding: 5px 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  border-radius: 8px;
  font-size: 11px;
  line-height: 1.3;
  text-decoration: none;
  color: ${({ theme }) => theme.color.textMuted};
  &.active { color: ${({ theme }) => theme.color.primary}; background: ${({ theme }) => theme.color.surfaceAlt}; font-weight: 600; }
  &:hover { text-decoration: none; }
  &:focus-visible { outline-offset: -2px; }
`;

const MoreButton = styled.button`
  min-height: 52px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: ${({ theme }) => theme.color.textMuted};
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  font-size: 11px;
  line-height: 1.3;
  &[aria-expanded="true"], &[data-active="true"] { color: ${({ theme }) => theme.color.primary}; background: ${({ theme }) => theme.color.surfaceAlt}; }
`;

const MorePanel = styled.div`
  position: absolute;
  bottom: 100%;
  inset-inline: 8px;
  margin-bottom: 8px;
  padding: 8px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
  background: ${({ theme }) => theme.color.surfaceSolid};
  border: 1px solid ${({ theme }) => theme.color.borderStrong};
  border-radius: 12px;
  box-shadow: ${({ theme }) => theme.glass.shadow};
`;

const MoreLink = styled(NavLink)`
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 48px;
  padding: 8px;
  color: ${({ theme }) => theme.color.text};
  font-size: 13px;
  text-align: center;
  &.active { background: ${({ theme }) => theme.color.surfaceAlt}; color: ${({ theme }) => theme.color.primary}; }
`;

const SkipLink = styled.a`
  position: absolute;
  left: ${({ theme }) => theme.space[4]};
  top: ${({ theme }) => theme.space[4]};
  padding: ${({ theme }) => `${theme.space[2]} ${theme.space[3]}`};
  background: ${({ theme }) => theme.color.primary};
  color: ${({ theme }) => theme.color.primaryText};
  border-radius: ${({ theme }) => theme.radius.md};
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  text-decoration: none;
  z-index: ${({ theme }) => theme.z.toast};
  transform: translateY(-200%);
  transition: transform ${({ theme }) => theme.motion.fast};

  &:focus {
    transform: translateY(0);
  }
`;
