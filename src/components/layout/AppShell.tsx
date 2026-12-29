import type { ReactNode } from 'react';
import { useLayoutEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import styled, { ThemeProvider } from 'styled-components';
import { workspaceTheme } from '@/theme/workspaceTheme';
import { Sidebar, MobileSidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { media } from '@/utils/responsive';

interface Props {
  children: ReactNode;
}

export function AppShell({ children }: Props) {
  const { pathname } = useLocation();
  const drawer = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => { if (drawer.current?.open) drawer.current.close(); }, [pathname]);
  return (
    <ThemeProvider theme={workspaceTheme}>
    <Root>
      <SkipLink href="#main-content">Skip to main content</SkipLink>
      <Sidebar />
      <Stack>
        <Topbar onOpenMenu={() => drawer.current?.showModal()} />
        <Main id="main-content" tabIndex={-1}>
          {children}
        </Main>
        <Foot>
          <p>Not financial advice. FinVision shows estimates from published rates and what you enter. Check before you act.</p>
          <nav aria-label="More"><Link to="/how-it-works">How we check our numbers</Link><Link to="/pricing">Pricing</Link><Link to="/system-health">System Health</Link></nav>
        </Foot>
        <MobileSidebar dialogRef={drawer} />
      </Stack>
    </Root>
    </ThemeProvider>
  );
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
  padding: 14px 12px calc(24px + env(safe-area-inset-bottom, 0px));
  scroll-margin-top: 12px;
  max-width: ${({ theme }) => theme.layout.contentMaxWidth};
  width: 100%;
  margin: 0 auto;
  &:focus {
    outline: none;
  }

  ${media.md`padding: 22px 28px 32px;`}
`;

const Foot = styled.footer`
  display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10px 24px; padding: 16px 12px; font-size: 13px;
  color: ${({ theme }) => theme.color.textMuted}; border-top: 1px solid ${({ theme }) => theme.color.border};
  nav { display: flex; flex-wrap: wrap; gap: 6px 18px; }
  ${media.md`padding: 16px 28px;`}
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
