import { useMemo } from 'react';
import styled, { useTheme } from 'styled-components';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { ASSET_CLASS_LABEL, formatMoney, formatPercent } from '@/utils/format';

interface Slice {
  assetClass: string;
  value: number;
  weight: number;
}

interface Props {
  data: Slice[];
  totalValue: number;
  height?: number;
  currency?: string;
}

export function AllocationDonut({ data, totalValue, height = 200, currency = 'USD' }: Props) {
  const theme = useTheme();

  const palette = useMemo(() => ({ equity: theme.color.primary, fixed_income: theme.color.accent, cash: theme.color.info, alternative: theme.color.warn, crypto: theme.color.textMuted } as Record<string, string>), [theme]);
  const colorFor = (assetClass: string) => palette[assetClass] ?? theme.color.textMuted;
  if (!data.length || totalValue <= 0) return <p>No allocation data available.</p>;

  return (
    <Wrap>
      <Plot>
      <ResponsiveContainer width="100%" height={height}>
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="assetClass"
            innerRadius="66%"
            outerRadius="94%"
            paddingAngle={2}
            stroke={theme.color.surfaceSolid}
            strokeWidth={2}
            isAnimationActive={false}
          >
            {data.map((s) => (
              <Cell key={s.assetClass} fill={colorFor(s.assetClass)} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{
              background: theme.color.surfaceSolid,
              backdropFilter: theme.glass.blur,
              border: `1px solid ${theme.color.borderStrong}`,
              borderRadius: theme.radius.md,
              boxShadow: theme.shadow.md,
              fontSize: theme.fontSize.sm,
              color: theme.color.text,
            }}
            formatter={(v: number) => formatMoney(v, { currency })}
            labelFormatter={(l: string) => ASSET_CLASS_LABEL[l] ?? l}
          />
        </PieChart>
      </ResponsiveContainer>
      <Center aria-hidden="true">
        <CenterValue>{formatMoney(totalValue, { compact: true, currency })}</CenterValue>
        <CenterLabel>Total</CenterLabel>
      </Center>
      </Plot>
      <Legend>
        {data.map((s) => (
          <LegendItem key={s.assetClass}>
            <Swatch style={{ background: colorFor(s.assetClass) }} />
            <span>{ASSET_CLASS_LABEL[s.assetClass] ?? s.assetClass}</span>
            <Weight>{formatMoney(s.value, { currency })} · {formatPercent(s.weight, { signed: false, digits: 1 })}</Weight>
          </LegendItem>
        ))}
      </Legend>
    </Wrap>
  );
}

const Wrap = styled.div`
  position: relative;
`;

const Plot = styled.div`position: relative;`;

const Center = styled.div`
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  pointer-events: none;
`;

const CenterValue = styled.div`
  font-size: ${({ theme }) => theme.fontSize.xl};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  color: ${({ theme }) => theme.color.text};
  font-variant-numeric: tabular-nums;
`;

const CenterLabel = styled.div`
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
  text-transform: uppercase;
  letter-spacing: 0.05em;
`;

const Legend = styled.ul`
  list-style: none;
  margin: ${({ theme }) => theme.space[4]} 0 0;
  padding: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: ${({ theme }) => theme.space[2]};
`;

const LegendItem = styled.li`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space[2]};
  font-size: ${({ theme }) => theme.fontSize.sm};
  color: ${({ theme }) => theme.color.textMuted};
  min-width: 0;
`;

const Swatch = styled.span`
  width: 10px;
  height: 10px;
  border-radius: 3px;
  flex-shrink: 0;
`;

const Weight = styled.span`
  margin-left: auto;
  color: ${({ theme }) => theme.color.text};
  font-variant-numeric: tabular-nums;
  font-weight: ${({ theme }) => theme.fontWeight.medium};
`;
