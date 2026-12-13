import { lazy, Suspense, useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import styled, { css, keyframes, useTheme } from 'styled-components';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { demoHeadline } from '@/services/seed';
import { formatMoney } from '@/utils/format';

// three.js is ~150 kB gzipped, so the scene loads after the page text is on screen.
const PortfolioScene = lazy(() => import('@/components/three/PortfolioScene'));

const MCP_DOCS_URL =
  'https://github.com/FarnazNK/finvision#use-finvision-from-a-coding-agent-mcp';

export function LandingPage() {
  const theme = useTheme();
  // Same seeded model as the dashboard, so the two pages show the same portfolio.
  const headline = useMemo(() => demoHeadline(), []);
  const largestPct = Math.round(headline.largestWeight * 100);
  const sceneColors = useMemo(
    () => ({
      primary: theme.color.primary,
      success: theme.color.success,
      info: theme.color.info,
      grid: theme.color.borderStrong,
      text: theme.color.text,
    }),
    [theme],
  );

  return (
    <Page>
      <SkipLink href="#main">Skip to content</SkipLink>

      <Nav aria-label="Main">
        <BrandLogo />
        <NavActions>
          <TextLink to="/auth">Sign in</TextLink>
          <TextLink to="/auth?mode=register">Create account</TextLink>
        </NavActions>
      </Nav>

      <main id="main">
        <Hero>
          <HeroText>
            <Title>
              Investment research.<br /><Gradient>Portfolio intelligence.</Gradient>
            </Title>
            <Subtitle>
              Analyze market data, model portfolio allocations, and investigate risk and performance with source-backed AI research.
            </Subtitle>
            <Actions>
              <ButtonLink to="/app" $size="lg">Explore demo <Arrow aria-hidden="true">→</Arrow></ButtonLink>
            </Actions>
            <DemoNote>No account required. Demo portfolios and simulated prices are illustrative.</DemoNote>
          </HeroText>

          <SceneWrap>
            <Glow aria-hidden="true" />
            <Suspense fallback={<SceneSkeleton aria-hidden="true" />}>
              <PortfolioScene colors={sceneColors} />
            </Suspense>
            <FloatCard $pos="top" aria-hidden="true">
              <FloatLabel>Demo portfolio</FloatLabel>
              <FloatValue>{formatMoney(Math.round(headline.value)).replace(/\.00$/, '')}</FloatValue>
              <FloatDelta>
                {headline.pastYearPct >= 0 ? '▲' : '▼'} {Math.abs(headline.pastYearPct * 100).toFixed(1)}% past year
              </FloatDelta>
            </FloatCard>
            <FloatCard $pos="bottom" aria-hidden="true">
              <FloatLabel>Largest holding</FloatLabel>
              <AllocRow>
                <AllocBar><span style={{ width: `${largestPct}%` }} /></AllocBar>
                <strong>{largestPct}%</strong>
              </AllocRow>
              <FloatHint>Concentration check</FloatHint>
            </FloatCard>
          </SceneWrap>
        </Hero>

        <Section id="features" aria-labelledby="features-heading">
          <SectionHead><SectionTitle id="features-heading">Research workspaces</SectionTitle></SectionHead>
          <FeatureGrid>
            <Feature icon={<path d="M3 17l5-5 4 4 8-9M15 7h5v5" />} title="Market Explorer" text="Research instruments, manage watchlists and inspect published financial datasets." />
            <Feature icon={<><circle cx="12" cy="12" r="8" /><path d="M12 4v8l6 4" /></>} title="Portfolio Lab" text="Construct hypothetical allocations, compare backtests and investigate portfolio risk." />
            <Feature icon={<><path d="M4 5h16v11H8l-4 4z" /><path d="M8 9h8M8 12h5" /></>} title="AI Research Analyst" text="Ask portfolio research questions and inspect the calculation sources behind responses." />
            <Feature icon={<path d="M3 12h4l3-7 4 14 3-7h4" />} title="System Health" text="Inspect recorded data-ingestion status, API checks and documented evaluation evidence." />
          </FeatureGrid>
        </Section>
      </main>

      <Footer>
        <span>© {new Date().getFullYear()} FinVision</span>
        <FooterLinks><a href="https://github.com/FarnazNK/finvision" target="_blank" rel="noreferrer">GitHub</a><a href={MCP_DOCS_URL} target="_blank" rel="noreferrer">MCP documentation</a></FooterLinks>
        <Disclaimer>
          FinVision is informational software and does not provide investment advice.
          Market data may be delayed. Demo figures are illustrative.
        </Disclaimer>
      </Footer>
    </Page>
  );
}

type FeatureProps = {
  icon: ReactNode;
  title: string;
  text: string;
};

function Feature({ icon, title, text }: FeatureProps) {
  return (
    <FeatureCard>
      <FeatureIcon aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          {icon}
        </svg>
      </FeatureIcon>
      <FeatureTitle>{title}</FeatureTitle>
      <FeatureText>{text}</FeatureText>
    </FeatureCard>
  );
}

/* ---------- motion ---------- */

const rise = keyframes`
  from { opacity: 0; transform: translateY(14px); }
  to { opacity: 1; transform: none; }
`;

const float = keyframes`
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-8px); }
`;

const shimmer = keyframes`
  from { background-position: -200% 0; }
  to { background-position: 200% 0; }
`;

const enter = (delay: number) => css`
  animation: ${rise} 600ms ${delay}ms cubic-bezier(0.2, 0, 0, 1) both;
  @media (prefers-reduced-motion: reduce) { animation: none; }
`;

/* ---------- layout ---------- */

const Page = styled.div`
  max-width: 1200px;
  margin: 0 auto;
  padding: 0 ${({ theme }) => theme.space[5]};

  @media (max-width: 520px) {
    padding: 0 ${({ theme }) => theme.space[4]};
  }
`;

const SkipLink = styled.a`
  position: absolute;
  left: -9999px;
  &:focus { left: 16px; top: 16px; z-index: 10; padding: 8px 12px; background: ${({ theme }) => theme.color.surface}; }
`;

const Nav = styled.nav`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 72px;
  flex-wrap: wrap;
  padding: 10px 0;
`;

const NavActions = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
`;

const TextLink = styled(Link)`
  color: ${({ theme }) => theme.color.text};
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
`;

const ButtonLink = styled(Link)<{ $size?: 'sm' | 'lg' }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.space[2]};
  height: ${({ $size }) => ($size === 'sm' ? '36px' : '50px')};
  padding: 0 ${({ $size }) => ($size === 'sm' ? '14px' : '22px')};
  border-radius: ${({ theme }) => theme.radius.md};
  border: 1px solid transparent;
  font-size: ${({ $size, theme }) => ($size === 'sm' ? theme.fontSize.sm : theme.fontSize.base)};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  white-space: nowrap;
  transition: transform ${({ theme }) => theme.motion.fast}, background ${({ theme }) => theme.motion.fast},
    box-shadow ${({ theme }) => theme.motion.fast};

  &:hover { text-decoration: none; transform: translateY(-1px); }
  &:active { transform: none; }
  background: ${({ theme }) => theme.color.primary};
  color: ${({ theme }) => theme.color.primaryText};
  &:hover { background: ${({ theme }) => theme.color.primaryHover}; }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
    &:hover { transform: none; }
  }
`;

const Arrow = styled.span`
  transition: transform ${({ theme }) => theme.motion.fast};
  ${ButtonLink}:hover & { transform: translateX(3px); }
`;

/* ---------- hero ---------- */

const Hero = styled.section`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
  align-items: center;
  gap: ${({ theme }) => theme.space[8]};
  padding: ${({ theme }) => `${theme.space[8]} 0 ${theme.space[8]}`};

  @media (max-width: 900px) {
    grid-template-columns: 1fr;
    padding-top: ${({ theme }) => theme.space[6]};
    gap: ${({ theme }) => theme.space[4]};
  }
`;

const HeroText = styled.div`
  & > * { ${enter(0)} }
  & > *:nth-child(2) { animation-delay: 80ms; }
  & > *:nth-child(3) { animation-delay: 160ms; }
  & > *:nth-child(4) { animation-delay: 240ms; }
  & > *:nth-child(5) { animation-delay: 320ms; }
`;

const Title = styled.h1`
  margin: ${({ theme }) => `${theme.space[5]} 0 ${theme.space[4]}`};
  font-size: clamp(2.4rem, 5.6vw, 4.25rem);
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  line-height: 1.03;
  letter-spacing: -0.045em;
`;

const Gradient = styled.span`
  background: linear-gradient(100deg, ${({ theme }) => theme.color.primary} 10%, ${({ theme }) => theme.color.success} 90%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
`;

const Subtitle = styled.p`
  max-width: 540px;
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.md};
  line-height: 1.65;
`;

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space[3]};
  margin-top: ${({ theme }) => theme.space[8]};

  @media (max-width: 420px) {
    a { width: 100%; }
  }
`;

const SceneWrap = styled.div`
  position: relative;
  height: clamp(340px, 46vw, 520px);
  ${enter(200)}
`;

const Glow = styled.div`
  position: absolute;
  inset: 10% 8%;
  border-radius: 50%;
  background: radial-gradient(closest-side, ${({ theme }) => theme.color.primary}38, transparent);
  filter: blur(30px);
  pointer-events: none;
`;

const SceneSkeleton = styled.div`
  width: 100%;
  height: 100%;
  border-radius: ${({ theme }) => theme.radius.xl};
  background: linear-gradient(90deg, transparent, ${({ theme }) => theme.color.surfaceAlt}, transparent);
  background-size: 200% 100%;
  animation: ${shimmer} 1.6s linear infinite;
  opacity: 0.6;
`;

const FloatCard = styled.div<{ $pos: 'top' | 'bottom' }>`
  position: absolute;
  min-width: 170px;
  padding: ${({ theme }) => `${theme.space[3]} ${theme.space[4]}`};
  border-radius: ${({ theme }) => theme.radius.lg};
  border: 1px solid ${({ theme }) => theme.color.border};
  background: ${({ theme }) => (theme.name === 'dark' ? 'rgba(11, 18, 32, 0.72)' : 'rgba(255, 255, 255, 0.8)')};
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: ${({ theme }) => theme.shadow.lg};
  pointer-events: none;
  animation: ${float} 6s ease-in-out infinite;

  ${({ $pos }) =>
    $pos === 'top'
      ? css`top: 6%; left: 0;`
      : css`bottom: 8%; right: 0; animation-delay: -3s;`}

  @media (prefers-reduced-motion: reduce) { animation: none; }
  @media (max-width: 520px) {
    min-width: 0;
    padding: ${({ theme }) => `${theme.space[2]} ${theme.space[3]}`};
  }
`;

const FloatLabel = styled.div`
  color: ${({ theme }) => theme.color.textSubtle};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  text-transform: uppercase;
  letter-spacing: 0.06em;
`;

const FloatValue = styled.div`
  margin-top: 2px;
  font-size: ${({ theme }) => theme.fontSize.xl};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
`;

const FloatDelta = styled.div`
  color: ${({ theme }) => theme.color.success};
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
`;

const FloatHint = styled.div`
  margin-top: 4px;
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.xs};
`;

const AllocRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[3]};
  margin-top: 6px;
  font-variant-numeric: tabular-nums;
`;

const AllocBar = styled.div`
  width: 110px;
  height: 8px;
  border-radius: 99px;
  background: ${({ theme }) => theme.color.surfaceAlt};
  overflow: hidden;
  span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: ${({ theme }) => theme.color.warn};
  }
`;

/* ---------- sections ---------- */

const Section = styled.section`
  padding: ${({ theme }) => `${theme.space[8]} 0 0`};
  scroll-margin-top: 24px;

  @media (max-width: 520px) { padding-top: ${({ theme }) => theme.space[16]}; }
`;

const SectionHead = styled.div`
  max-width: 640px;
  margin-bottom: ${({ theme }) => theme.space[5]};
`;

const SectionTitle = styled.h2`
  margin: ${({ theme }) => `${theme.space[3]} 0 0`};
  font-size: clamp(1.75rem, 3.6vw, 2.6rem);
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  letter-spacing: -0.035em;
`;

const FeatureGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: ${({ theme }) => theme.space[4]};

  @media (max-width: 900px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  @media (max-width: 560px) { grid-template-columns: 1fr; }
`;

const FeatureCard = styled.article`
  padding: ${({ theme }) => theme.space[6]};
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.xl};
  background: ${({ theme }) => theme.color.surface};
  transition: transform ${({ theme }) => theme.motion.base}, border-color ${({ theme }) => theme.motion.base},
    box-shadow ${({ theme }) => theme.motion.base};

  &:hover {
    transform: translateY(-3px);
    border-color: ${({ theme }) => theme.color.borderStrong};
    box-shadow: ${({ theme }) => theme.shadow.md};
  }
  @media (prefers-reduced-motion: reduce) {
    transition: none;
    &:hover { transform: none; }
  }
`;

const FeatureIcon = styled.div`
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  color: ${({ theme }) => theme.color.primary};
  background: ${({ theme }) => theme.color.primary}1a;
`;

const FeatureTitle = styled.h3`
  margin: ${({ theme }) => `${theme.space[4]} 0 ${theme.space[2]}`};
  font-size: ${({ theme }) => theme.fontSize.md};
`;

const FeatureText = styled.p`
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.sm};
  line-height: 1.6;
`;

const Footer = styled.footer`
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space[3]};
  margin-top: ${({ theme }) => theme.space[12]};
  padding: ${({ theme }) => `${theme.space[6]} 0 ${theme.space[8]}`};
  border-top: 1px solid ${({ theme }) => theme.color.border};
  color: ${({ theme }) => theme.color.textSubtle};
  font-size: ${({ theme }) => theme.fontSize.sm};
`;

const Disclaimer = styled.p`
  max-width: 620px;
  font-size: ${({ theme }) => theme.fontSize.xs};
  line-height: 1.6;
`;

const DemoNote = styled.p`margin-top: 16px; color: ${({theme})=>theme.color.textMuted}; font-size: 12px; line-height: 1.6;`;
const FooterLinks = styled.div`display:flex; flex-wrap:wrap; gap:16px; a{color: ${({theme})=>theme.color.textMuted};}`;
