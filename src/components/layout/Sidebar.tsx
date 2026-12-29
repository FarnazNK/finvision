import { useEffect, type RefObject } from 'react';
import { NavLink } from 'react-router-dom';
import styled, { css } from 'styled-components';
import { useAppStore } from '@/app/hooks';
import { selectSidebarCollapsed, } from '@/features/ui/uiSlice';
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
    label: 'Menu',
    items: [
      { to: '/', label: 'Calculator', icon: iconShield() },
      { to: '/currency-risk', label: 'Currency risk', icon: iconWaves() },
      { to: '/portfolio-lab', label: 'Quant Lab', icon: iconBriefcase() },
      { to: '/markets', label: 'Market Explorer', icon: iconChart() },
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
                <NavItemLink to={item.to} aria-label={item.label} end={item.to === '/'}>
                  <span aria-hidden="true">{item.icon}</span>
                  {!collapsed && <span>{item.label}</span>}
                </NavItemLink>
              </li>
            ))}
          </ul>
        ))}
      </Nav>
      <SecondaryLinks collapsed={collapsed} />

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
              <NavItemLink to={item.to} aria-label={item.label} end={item.to === '/'} onClick={close}>
                <span aria-hidden="true">{item.icon}</span><span>{item.label}</span>
              </NavItemLink>
            </li>)}
          </ul>)}
        </Nav>
        <SecondaryLinks close={close} />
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
    color: ${({ theme }) => theme.color.primaryText};
    background: ${({ theme }) => theme.color.primary};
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
function iconBriefcase() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
    </svg>
  );
}
function iconShield() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
      <path d="M9 12l2 2 4-4" />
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
function iconWaves() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 8c3-4 6 4 9 0s6 4 9 0" /><path d="M3 16c3-4 6 4 9 0s6 4 9 0" />
    </svg>
  );
}
function iconInfo() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" />
    </svg>
  );
}
function iconPulse() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12h4l3-7 4 14 3-7h4" />
    </svg>
  );
}

const GroupLabel = styled.li`list-style: none; color: ${({ theme }) => theme.color.textMuted}; text-transform: uppercase; font-size: 11px; font-weight: 600; padding: 0 8px 8px;`;
function SecondaryLinks({ collapsed, close }: { collapsed?: boolean; close?: () => void }) {
  return (
    <Footer aria-label="More">
      {!collapsed && <GroupLabel aria-hidden="true">More</GroupLabel>}
      <NavItemLink to="/how-it-works" aria-label="How it works" onClick={close}>
        {iconInfo()}{!collapsed && 'How it works'}
      </NavItemLink>
      <NavItemLink to="/system-health" aria-label="System Health" onClick={close}>
        {iconPulse()}{!collapsed && 'System Health'}
      </NavItemLink>
    </Footer>
  );
}

const Footer = styled.nav`
  border-top: 1px solid ${({ theme }) => theme.color.border};
  padding-top: 12px;
  a { font-size: 12px; color: ${({ theme }) => theme.color.textMuted}; }
`;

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
