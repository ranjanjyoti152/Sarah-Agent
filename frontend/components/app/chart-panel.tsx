'use client';

import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PanelShell } from '@/components/app/panel-shell';
import type { ChartPayload } from '@/hooks/use-sarah-ui-commands';

const PIE_COLORS = ['#d97757', '#8b5cf6', '#60a5fa', '#22c55e', '#eab308', '#ec4899', '#14b8a6'];

const AXIS_PROPS = {
  stroke: 'var(--text-tertiary)',
  tick: { fill: 'var(--text-tertiary)', fontSize: 12 },
} as const;

const TOOLTIP_STYLE = {
  background: 'var(--bg-secondary)',
  border: '1px solid var(--border)',
  borderRadius: 10,
  color: 'var(--text-primary)',
  fontSize: 13,
} as const;

interface ChartPanelProps {
  chart: ChartPayload | null;
  onClose: () => void;
}

/** Renders the chart Sarah requested via her show_chart tool, using Recharts. */
export function ChartPanel({ chart, onClose }: ChartPanelProps) {
  const data = useMemo(
    () => (chart?.data ?? []).filter((point) => Number.isFinite(point.value)),
    [chart]
  );

  return (
    <PanelShell isOpen={chart !== null} title={chart?.title || 'Chart'} onClose={onClose}>
      {data.length === 0 ? (
        <p className="px-2 py-8 text-center text-sm text-[var(--text-tertiary)]">
          No data to chart yet.
        </p>
      ) : (
        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            {renderChart(chart!.chartType, data)}
          </ResponsiveContainer>
        </div>
      )}
    </PanelShell>
  );
}

function renderChart(type: ChartPayload['chartType'], data: ChartPayload['data']) {
  switch (type) {
    case 'line':
      return (
        <LineChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="label" {...AXIS_PROPS} />
          <YAxis {...AXIS_PROPS} />
          <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ stroke: 'var(--border-hover)' }} />
          <Line type="monotone" dataKey="value" stroke="var(--accent)" strokeWidth={2} dot />
        </LineChart>
      );
    case 'area':
      return (
        <AreaChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="label" {...AXIS_PROPS} />
          <YAxis {...AXIS_PROPS} />
          <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ stroke: 'var(--border-hover)' }} />
          <Area
            type="monotone"
            dataKey="value"
            stroke="var(--accent)"
            fill="var(--accent)"
            fillOpacity={0.2}
          />
        </AreaChart>
      );
    case 'pie':
      return (
        <PieChart>
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Pie data={data} dataKey="value" nameKey="label" outerRadius={110} label>
            {data.map((_, index) => (
              <Cell key={index} fill={PIE_COLORS[index % PIE_COLORS.length]} />
            ))}
          </Pie>
        </PieChart>
      );
    case 'bar':
    default:
      return (
        <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="label" {...AXIS_PROPS} />
          <YAxis {...AXIS_PROPS} />
          <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'var(--bg-tertiary)' }} />
          <Bar dataKey="value" fill="var(--accent)" radius={[6, 6, 0, 0]} />
        </BarChart>
      );
  }
}
