import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import styled, { ThemeProvider } from 'styled-components';
import { workspaceTheme } from '@/theme/workspaceTheme';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { media } from '@/utils/responsive';
import { glass } from '@/theme/glass';

interface Props {
  children: ReactNode;
}

export function AppShell({ children }: Props) {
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
        <MobileNav aria-label="Primary">
          <MobileNavLink to="/app" end>Overview</MobileNavLink>
          <MobileNavLink to="/holdings">Holdings</MobileNavLink>
          <MobileNavLink to="/markets">Markets</MobileNavLink>
          <MobileNavLink to="/portfolio-lab">Portfolio Lab</MobileNavLink>
          <MobileNavLink to="/research">AI Research</MobileNavLink>
          <MobileNavLink to="/system-health">System Health</MobileNavLink>
          <MobileNavLink to="/transactions">Activity</MobileNavLink>
          <MobileNavLink to="/watchlist">Watchlist</MobileNavLink>
        </MobileNav>
      </Stack>
    </Root>
    </ThemeProvider>
  );
}

const Root = styled.div`
  display: flex;
  min-height: 100vh;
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
  padding: ${({ theme }) => `${theme.space[5]} ${theme.space[4]} ${theme.space[10]}`};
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
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: ${({ theme }) => theme.space[1]};
  ${glass}
  position: sticky;
  bottom: calc(10px + env(safe-area-inset-bottom));
  z-index: ${({ theme }) => theme.z.sticky};
  margin: 0 10px;
  padding: ${({ theme }) => theme.space[1]};
  border-radius: ${({ theme }) => theme.radius.xl};
  background: ${({ theme }) => theme.color.surfaceSolid};

  @media (max-width: 360px) { gap: 0; padding-left: 0; padding-right: 0; }
  ${media.md`display: none;`}
`;

const MobileNavLink = styled(NavLink)`
  min-width: 0;
  padding: ${({ theme }) => `${theme.space[2]} ${theme.space[1]}`};
  border-radius: ${({ theme }) => theme.radius.md};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  text-align: center;
  text-decoration: none;
  min-height: 44px;
  display: grid;
  place-items: center;
  &:focus-visible { outline: 2px solid ${({ theme }) => theme.color.primary}; outline-offset: -2px; }
  transition: background ${({ theme }) => theme.motion.base}, color ${({ theme }) => theme.motion.base};

  &.active {
    background: color-mix(in srgb, ${({ theme }) => theme.color.primary} 22%, transparent);
    color: ${({ theme }) => theme.color.text};
    box-shadow: inset 0 0 0 1px color-mix(in srgb, ${({ theme }) => theme.color.primary} 35%, transparent);
  }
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
