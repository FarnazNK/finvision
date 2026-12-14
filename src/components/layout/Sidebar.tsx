import { useEffect, type RefObject } from 'react';
import { NavLink } from 'react-router-dom';
import styled, { css } from 'styled-components';
import { useAppStore } from '@/app/hooks';
import { selectSidebarCollapsed, } from '@/features/ui/uiSlice';
import { selectClosingPrices } from '@/features/portfolio/portfolioSlice';
import { media } from '@/utils/responsive';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { glass } from '@/theme/glass';

interface NavItem {
  to: string;
  label: string;
  /** Inline SVG keeps the bundle lean — no icon library needed. */
  icon: JSX.Element;
}

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'Portfolio',
    items: [
      { to: '/app', label: 'Overview', icon: iconHome() },
      { to: '/holdings', label: 'Holdings', icon: iconBriefcase() },
      { to: '/transactions', label: 'Transactions', icon: iconReceipt() },
      { to: '/watchlist', label: 'Watchlist', icon: iconStar() },
    ],
  },
  {
    label: 'Research',
    items: [
      { to: '/markets', label: 'Market Explorer', icon: iconChart() },
      { to: '/portfolio-lab', label: 'Portfolio Lab', icon: iconBriefcase() },
      { to: '/research', label: 'AI Research Analyst', icon: <span>◇</span> },
    ],
  },
];

export function Sidebar() {
  const collapsed = useAppStore(selectSidebarCollapsed);
  const sidebarToggled = useAppStore((s) => s.sidebarToggled);

  return (
    <Aside aria-label="Primary" $collapsed={collapsed}>
      <Brand>
        <BrandLogo compact={collapsed} size={30} />
      </Brand>

      <Nav id="primary-nav">
        {NAV_GROUPS.map((group) => (
          <ul key={group.label} aria-label={group.label}>
            {!collapsed && <GroupLabel aria-hidden="true">{group.label}</GroupLabel>}
            {group.items.map((item) => (
              <li key={item.to}>
                <NavItemLink to={item.to} aria-label={item.label} end={item.to === '/app'}>
                  <span aria-hidden="true">{item.icon}</span>
                  {!collapsed && <span>{item.label}</span>}
                </NavItemLink>
              </li>
            ))}
          </ul>
        ))}
      </Nav>
      {!collapsed && <Footer><SidebarNote /><FooterLinks><NavLink to="/system-health">System status</NavLink><NavLink to="/">Home / Help</NavLink></FooterLinks></Footer>}

      <CollapseBtn
        type="button"
        onClick={() => sidebarToggled()}
        aria-expanded={!collapsed}
        aria-controls="primary-nav"
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        <span aria-hidden="true">{collapsed ? '›' : '‹'}</span>
      </CollapseBtn>
    </Aside>
  );
}

/** Native modal dialog provides Escape, focus trapping and inert background. */
export function MobileSidebar({ dialogRef }: { dialogRef: RefObject<HTMLDialogElement> }) {
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const closeOnDesktop = () => {
      if (window.matchMedia('(min-width: 768px)').matches && dialog.open) dialog.close();
    };
    window.addEventListener('resize', closeOnDesktop);
    return () => window.removeEventListener('resize', closeOnDesktop);
  }, [dialogRef]);
  const close = () => dialogRef.current?.close();
  return (
    <Drawer ref={dialogRef} id="mobile-sidebar" aria-label="Navigation menu"
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <DrawerContent>
        <DrawerHeader>
          <BrandLogo size={28} />
          <DrawerClose type="button" aria-label="Close navigation" onClick={close}>×</DrawerClose>
        </DrawerHeader>
        <Nav aria-label="Mobile primary">
          {NAV_GROUPS.map(group => <ul key={group.label} aria-label={group.label}>
            <GroupLabel aria-hidden="true">{group.label}</GroupLabel>
            {group.items.map(item => <li key={item.to}>
              <NavItemLink to={item.to} aria-label={item.label} end={item.to === '/app'} onClick={close}>
                <span aria-hidden="true">{item.icon}</span><span>{item.label}</span>
              </NavItemLink>
            </li>)}
          </ul>)}
        </Nav>
        <Footer><SidebarNote /><FooterLinks><NavLink to="/system-health" onClick={close}>System status</NavLink><NavLink to="/" onClick={close}>Home / Help</NavLink></FooterLinks></Footer>
      </DrawerContent>
    </Drawer>
  );
}

const Aside = styled.aside<{ $collapsed: boolean }>`
  ${glass}
  position: sticky;
  top: 0;
  height: 100vh;
  margin: 0;
  border-radius: 0;
  border-top: 3px solid ${({ theme }) => theme.color.primary};
  overflow-y: auto;
  width: ${({ theme, $collapsed }) =>
    $collapsed ? '72px' : theme.layout.sidebarWidth};
  flex-shrink: 0;
  display: none;
  flex-direction: column;
  padding: ${({ theme }) => `${theme.space[5]} ${theme.space[3]}`};
  gap: ${({ theme }) => theme.space[5]};
  transition: width ${({ theme }) => theme.motion.base};

  ${media.md`display: flex;`}
`;

const Brand = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[2]};
  padding: 0 ${({ theme }) => theme.space[2]};
  height: 32px;
`;

const Nav = styled.nav`
  flex: 1;
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
`;

const linkBase = css`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  padding: ${({ theme }) => `${theme.space[2]} ${theme.space[3]}`};
  border-radius: ${({ theme }) => theme.radius.md};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  text-decoration: none;
  transition: background ${({ theme }) => theme.motion.fast},
    color ${({ theme }) => theme.motion.fast};

  &:hover {
    background: ${({ theme }) => theme.color.surfaceAlt};
    color: ${({ theme }) => theme.color.text};
    text-decoration: none;
  }

  svg {
    flex-shrink: 0;
  }
`;

const NavItemLink = styled(NavLink)`
  ${linkBase}
  position: relative;
  padding-top: 10px;
  padding-bottom: 10px;

  &.active {
    color: ${({ theme }) => theme.color.text};
    background: ${({ theme }) => theme.color.surfaceAlt};
    box-shadow: inset 3px 0 0 ${({ theme }) => theme.color.primary};
  }

  &.active svg {
    color: ${({ theme }) => theme.color.primary};
    filter: drop-shadow(0 0 6px color-mix(in srgb, ${({ theme }) => theme.color.primary} 70%, transparent));
  }
`;

const CollapseBtn = styled.button`
  align-self: flex-end;
  width: 28px;
  height: 28px;
  border: 1px solid ${({ theme }) => theme.color.border};
  background: ${({ theme }) => theme.color.surfaceAlt};
  color: ${({ theme }) => theme.color.textMuted};
  border-radius: ${({ theme }) => theme.radius.md};
  display: grid;
  place-items: center;
  cursor: pointer;
  font-size: 14px;

  &:hover {
    color: ${({ theme }) => theme.color.text};
    background: ${({ theme }) => theme.color.surfaceAlt};
  }
`;

// ----- Inline SVG icons -----
function iconHome() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 11.5 12 4l9 7.5" />
      <path d="M5 10v10h14V10" />
    </svg>
  );
}
function iconBriefcase() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
    </svg>
  );
}
function iconChart() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 3v18h18" />
      <path d="M7 14l4-4 3 3 5-6" />
    </svg>
  );
}
function iconReceipt() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 3h14v18l-3-2-3 2-3-2-3 2-2-1.4Z" />
      <path d="M9 8h6M9 12h6M9 16h4" />
    </svg>
  );
}
function iconStar() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3l2.7 5.5 6 .9-4.4 4.3 1 6L12 17l-5.4 2.7 1-6L3.3 9.4l6-.9z" />
    </svg>
  );
}

const GroupLabel = styled.li`list-style: none; color: ${({ theme }) => theme.color.textMuted}; text-transform: uppercase; font-size: 11px; font-weight: 600; padding: 0 8px 8px;`;
function SidebarNote() {
  const closing = useAppStore(selectClosingPrices);
  return <p>{closing ? `Sample positions at Tiingo closing prices (${closing.asOf}).` : 'Sample portfolio with simulated prices. Real quotes are in Market Explorer.'}</p>;
}

const FooterLinks = styled.div`display: flex; flex-wrap: wrap; gap: 12px;`;
const Footer = styled.div`border-top: 1px solid ${({ theme }) => theme.color.border}; padding: 12px 4px; font-size: 12px; color: ${({ theme }) => theme.color.textMuted}; p { margin-bottom: 10px; }`;

const Drawer = styled.dialog`
  position: fixed;
  inset: 0 auto 0 0;
  margin: 0;
  padding: 0;
  border: 0;
  border-right: 1px solid ${({ theme }) => theme.color.border};
  width: min(290px, 86vw);
  max-width: none;
  height: 100%;
  max-height: none;
  height: 100dvh;
  color: ${({ theme }) => theme.color.text};
  background: ${({ theme }) => theme.color.surfaceSolid};
  overflow-y: auto;
  overscroll-behavior: contain;
  &::backdrop { background: rgba(0,0,0,.55); }
`;
const DrawerContent = styled.div`
  display: flex;
  flex-direction: column;
  min-height: 100%;
  gap: 18px;
  padding: max(12px, env(safe-area-inset-top, 0px)) 12px max(16px, env(safe-area-inset-bottom, 0px));
  nav a { min-height: 48px; }
`;
const DrawerHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
`;
const DrawerClose = styled.button`
  width: 44px;
  height: 44px;
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: 8px;
  font-size: 24px;
  background: transparent;
  color: inherit;
`;
