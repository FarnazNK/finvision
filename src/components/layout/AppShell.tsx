import type { ReactNode } from 'react';
import { useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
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
  // A link closes the drawer immediately. React Router may commit the new
  // location later; do not close a drawer already reopened on that URL.
  const openedAt = useRef<string>();
  useLayoutEffect(() => {
    if (drawer.current?.open && openedAt.current !== window.location.pathname) drawer.current.close();
  }, [pathname]);
  const openMenu = () => {
    const dialog = drawer.current;
    if (!dialog || dialog.open) return;
    openedAt.current = window.location.pathname;
    dialog.showModal();
  };
  return (
    <ThemeProvider theme={workspaceTheme}>
    <Root>
      <SkipLink href="#main-content">Skip to main content</SkipLink>
      <Sidebar />
      <Stack>
        <Topbar onOpenMenu={openMenu} />
        <Main id="main-content" tabIndex={-1}>
          {children}
        </Main>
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
