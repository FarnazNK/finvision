import styled, { css } from 'styled-components';

export const panel = css`
  background: ${({ theme }) => theme.color.surface};
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.lg};
`;
export const Panel = styled.section`
  ${panel}
  display: grid; gap: 16px; align-content: start; min-width: 0; padding: 20px;
  h2 { font-size: 18px; }
  @media (max-width: 520px) { padding: 14px; }
`;
export const PanelHead = styled.header`display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;`;
export const Page = styled.div`
  display: grid; gap: 24px; min-width: 0; max-width: 1240px; margin: 0 auto;
  h1 { font-size: clamp(28px, 4vw, 38px); letter-spacing: -0.01em; }
`;
export const Intro = styled.p`margin-top: 8px; max-width: 47rem; color: ${({ theme }) => theme.color.textMuted};`;
export const Label = styled.p`
  font-family: ${({ theme }) => theme.font.mono}; font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase;
  color: ${({ theme }) => theme.color.textMuted};
`;
export const Small = styled.p`font-size: 13px; color: ${({ theme }) => theme.color.textMuted};`;
export const Problem = styled.p`font-size: 13px; color: ${({ theme }) => theme.color.warn};`;
export const Mono = styled.span`font-family: ${({ theme }) => theme.font.mono}; font-variant-numeric: tabular-nums;`;
const control = css`
  width: 100%; min-width: 0; height: 38px; padding: 0 10px; border-radius: ${({ theme }) => theme.radius.md};
  border: 1px solid ${({ theme }) => theme.color.borderStrong}; background: ${({ theme }) => theme.color.surface};
  color: ${({ theme }) => theme.color.text}; font-size: 14px;
`;
export const TextInput = styled.input`${control}`;
export const NumberInput = styled(TextInput)`font-family: ${({ theme }) => theme.font.mono}; text-align: right;`;
export const Picker = styled.select`${control}`;
export const FieldLabel = styled.label`display: grid; gap: 5px; min-width: 0; align-content: start; font-size: 14px; font-weight: 500;`;
export const Row = styled.div`display: flex; flex-wrap: wrap; align-items: center; gap: 8px;`;
export const Two = styled.div`display: grid; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 140px), 1fr)); > * { min-width: 0; }`;
export const Scroll = styled.div`
  overflow-x: auto; min-width: 0;
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  th { font-family: ${({ theme }) => theme.font.mono}; font-size: 11px; font-weight: 400; letter-spacing: 0.08em; text-transform: uppercase;
    color: ${({ theme }) => theme.color.textMuted}; border-bottom: 2px solid ${({ theme }) => theme.color.text}; }
  th, td { padding: 9px 10px; text-align: right; white-space: nowrap; }
  td { border-bottom: 1px solid ${({ theme }) => theme.color.border}; font-family: ${({ theme }) => theme.font.mono}; font-variant-numeric: tabular-nums; }
  .text { text-align: left; font-family: ${({ theme }) => theme.font.sans}; white-space: normal; }
  th:first-child, td:first-child { text-align: left; padding-left: 0; }
`;
