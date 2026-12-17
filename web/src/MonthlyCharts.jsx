import React, { useMemo } from 'react';
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { chartTick, chartTooltip } from './chartTheme';

const monthLabel = new Intl.DateTimeFormat('en-IN', {
  month: 'short', year: '2-digit', timeZone: 'UTC',
});
const labelMonth = (value) => monthLabel.format(new Date(value + '-01T00:00:00Z'));

export default function MonthlyCharts({ daily, format, onMonthSelect, metric }) {
  const monthly = useMemo(() => {
    const months = new Map();
    for (const day of daily) {
      const month = day.date.slice(0, 7);
      const totals = months.get(month) ?? { month, energy: 0, matched: 0, expected: 0 };
      totals.energy += day.ac_energy_kwh ?? 0;
      if (day.matched_ac_kwh != null && day.expected_ac_kwh != null) {
        totals.matched += day.matched_ac_kwh;
        totals.expected += day.expected_ac_kwh;
      }
      months.set(month, totals);
    }
    return [...months.values()].map(({ month, energy, matched, expected }) => ({
      month,
      generation: energy / 1000,
      performance: expected > 0 ? 100 * matched / expected : null,
    }));
  }, [daily]);

  if (metric === 'generation') return <section className="panel primary-chart">
      <h2>Monthly generation</h2>
      <p className="chart-caption">AC generation in MWh. Select a bar to explore that month.</p>
      {monthly.length ? <div className="chart">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={monthly} margin={{ top: 12, right: 10, left: 0, bottom: 4 }}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey="month" tickFormatter={labelMonth} minTickGap={14} tick={chartTick} axisLine={false} tickLine={false} />
            <YAxis width={46} tickFormatter={format} tick={chartTick} axisLine={false} tickLine={false} />
            <Tooltip {...chartTooltip} labelFormatter={labelMonth} formatter={(value) => format(value) + ' MWh'} />
            <Bar dataKey="generation" name="Generation" fill="var(--chart-primary)" radius={[5, 5, 0, 0]}
              cursor="pointer" onClick={({ payload }) => onMonthSelect(payload.month)} />
          </BarChart>
        </ResponsiveContainer>
      </div> : <p className="empty">No readings match these filters.</p>}
    </section>;

  return <section className="panel">
      <h2>Monthly performance index</h2>
      <p className="chart-caption">Weather-matched generation as a share of expected generation.</p>
      {monthly.some(({ performance }) => performance != null)
        ? <div className="secondary-chart">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={monthly} margin={{ top: 12, right: 14, left: 0, bottom: 4 }}>
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
              <XAxis dataKey="month" tickFormatter={labelMonth} minTickGap={14} tick={chartTick} axisLine={false} tickLine={false} />
              <YAxis width={48} domain={[(min) => Math.floor(Math.min(min, 100) / 5) * 5, (max) => Math.ceil(Math.max(max, 100) / 5) * 5 + 1]}
                tickFormatter={(value) => format(value) + '%'} tick={chartTick} axisLine={false} tickLine={false} />
              <ReferenceLine y={100} stroke="var(--chart-secondary)" strokeDasharray="5 4" label={{ value: '100% expected', position: 'insideTopRight', fill: 'var(--chart-secondary)', fontSize: 11 }} />
              <Tooltip {...chartTooltip} labelFormatter={labelMonth} formatter={(value) => format(value) + '%'} />
              <Line dataKey="performance" name="Performance index" stroke="var(--chart-primary)" strokeWidth={2.5}
                dot={{ r: 3, fill: 'var(--chart-primary)' }} activeDot={{ r: 5 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        : <p className="empty">No weather-matched readings for these filters.</p>}
    </section>;
}
