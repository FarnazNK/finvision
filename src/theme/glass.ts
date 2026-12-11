import { css } from 'styled-components';

// Compatibility names retained for existing components; surfaces are opaque.
export const glass = css`
  position: relative;
  background: ${({ theme }) => theme.color.surface};
  border: 1px solid ${({ theme }) => theme.color.border};
`;
export const glassInteractive = css`
  ${glass}
  &:hover { border-color: ${({ theme }) => theme.color.borderStrong}; }
`;
