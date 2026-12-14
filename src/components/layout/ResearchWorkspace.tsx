import styled from 'styled-components';
import { Button } from '@/components/primitives';

export const Workspace = styled.div`
  display: grid; gap: 18px; min-width: 0;
  h1 { font-size: 22px; }
  h2 { font-size: 15px; }
  h3 { font-size: 14px; }
  p { overflow-wrap: anywhere; }
`;
/** Same scale as the dashboard page headers (Overview, Holdings, Market Explorer). */
export const WorkspaceHeader = styled.header`
  display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px;
  && h1 { font-size: ${({ theme }) => theme.fontSize['2xl']}; letter-spacing: -0.02em; margin-top: 4px; }
  @media (min-width: 768px) { && h1 { font-size: ${({ theme }) => theme.fontSize['3xl']}; } }
  p { color: ${({ theme }) => theme.color.textMuted}; font-size: ${({ theme }) => theme.fontSize.sm}; margin-top: 4px; }
`;
export const Eyebrow = styled.div`
  color: ${({ theme }) => theme.color.textMuted}; font-size: 11px; font-weight: 600; text-transform: uppercase; margin-bottom: 7px;
`;
export const TwoColumns = styled.div`
  display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; align-items: start;
  @media (min-width: 1100px) { grid-template-columns: minmax(0, 1.85fr) minmax(0, 1fr); }
`;
export const Controls = styled.div`display: flex; flex-wrap: wrap; gap: 8px; align-items: center;`;
export const Action = styled(Button)`
  box-shadow: none; background: ${({ theme }) => theme.color.surfaceAlt}; color: ${({ theme }) => theme.color.text};
  border-color: ${({ theme }) => theme.color.borderStrong}; min-height: 36px; white-space: normal;
`;
export const Field = styled.input`
  width: 100%; min-width: 0; min-height: 36px; padding: 7px 9px; border-radius: 4px;
  border: 1px solid ${({ theme }) => theme.color.borderStrong}; background: ${({ theme }) => theme.color.bg}; color: ${({ theme }) => theme.color.text};
`;
export const Select = styled.select`
  width: 100%; min-width: 0; min-height: 36px; padding: 7px 9px; border-radius: 4px;
  border: 1px solid ${({ theme }) => theme.color.borderStrong}; background: ${({ theme }) => theme.color.bg}; color: ${({ theme }) => theme.color.text};
`;
export const Form = styled.div`
  display: grid; gap: 14px;
  label { display: grid; gap: 5px; color: ${({ theme }) => theme.color.textMuted}; font-size: 12px; }
`;
export const TableScroll = styled.div<{ $minWidth?: number }>`
  overflow-x: auto; max-width: 100%; min-width: 0;
  table { width: 100%; min-width: ${({$minWidth}) => $minWidth ? $minWidth + 'px' : '0'}; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 12px 8px; border-bottom: 1px solid ${({ theme }) => theme.color.border}; }
  th { color: ${({ theme }) => theme.color.textMuted}; text-transform: uppercase; font-size: 10px; font-weight: 600; }
`;
export const Muted = styled.p`color: ${({ theme }) => theme.color.textMuted}; font-size: 12px;`;
export const Warning = styled.p`color: ${({ theme }) => theme.color.warn}; font-size: 12px;`;
