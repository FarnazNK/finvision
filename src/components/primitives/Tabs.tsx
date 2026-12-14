import { useId, type KeyboardEvent, type ReactNode } from 'react';
import styled from 'styled-components';
import { motion, MotionConfig } from 'motion/react';

export interface TabOption<T extends string> {
  value: T;
  label: ReactNode;
}

interface TabsProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<TabOption<T>>;
  label: string;
  /** Prefix for tab and panel ids; pair with <TabPanel idBase>. */
  idBase: string;
}

/** ARIA tablist with an animated indicator; motion is skipped for reduced-motion users. */
export function Tabs<T extends string>({ value, onChange, options, label, idBase }: TabsProps<T>) {
  const indicator = useId();
  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const keys: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, Home: -idx, End: options.length - 1 - idx };
    if (!(e.key in keys)) return;
    e.preventDefault();
    const next = (idx + keys[e.key] + options.length) % options.length;
    onChange(options[next].value);
    e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };
  return (
    <MotionConfig reducedMotion="user">
      <List role="tablist" aria-label={label}>
        {options.map((opt, idx) => {
          const selected = opt.value === value;
          return (
            <Tab
              key={opt.value}
              type="button"
              role="tab"
              id={`${idBase}-tab-${opt.value}`}
              aria-selected={selected}
              aria-controls={`${idBase}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(opt.value)}
              onKeyDown={(e: KeyboardEvent<HTMLButtonElement>) => handleKeyDown(e, idx)}
            >
              {selected && <Indicator layoutId={indicator} transition={{ type: 'spring', stiffness: 520, damping: 42 }} />}
              <span>{opt.label}</span>
            </Tab>
          );
        })}
      </List>
    </MotionConfig>
  );
}

export function TabPanel({ idBase, value, children }: { idBase: string; value: string; children: ReactNode }) {
  return <Panel role="tabpanel" id={`${idBase}-panel`} aria-labelledby={`${idBase}-tab-${value}`}>{children}</Panel>;
}

const List = styled.div`
  display: flex;
  gap: 4px;
  overflow-x: auto;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  border-bottom: 1px solid ${({ theme }) => theme.color.border};
  scrollbar-width: none;
`;

const Tab = styled.button`
  position: relative;
  flex: 0 0 auto;
  min-height: 44px;
  padding: 10px 14px;
  border: 0;
  background: transparent;
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  cursor: pointer;
  transition: color ${({ theme }) => theme.motion.fast};
  span { position: relative; }
  &:hover, &[aria-selected='true'] { color: ${({ theme }) => theme.color.text}; }
  &[aria-selected='true'] { font-weight: ${({ theme }) => theme.fontWeight.semibold}; }
`;

const Indicator = styled(motion.span)`
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: -1px;
  height: 2px;
  border-radius: 2px;
  background: ${({ theme }) => theme.color.primary};
`;

const Panel = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  min-width: 0;
  padding-top: 16px;
`;
