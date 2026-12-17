import React, { useMemo } from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { chartTick, chartTooltip } from './chartTheme';

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const gapBands = [
  { label: '<−20%', color: 'var(--gap-low)' },
  { label: '−20% to −10%', color: 'var(--gap-mid)' },
  { label: '−10% to 0%', color: 'var(--gap-near)' },
  { label: '0% to 10%', color: 'var(--gap-positive)' },
  { label: '≥10%', color: 'var(--gap-high)' },
];

export default function GenerationDiagnostics({ daily, format }) {
  const { weekdaySeries, gapSeries, matchedDays } = useMemo(() => {
    const totals = weekdays.map((day) => ({ day, energy: 0, count: 0 }));
    const bands = gapBands.map((band) => ({ ...band, days: 0 }));
    let matchedDays = 0;

    for (const reading of daily) {
      const weekday = (new Date(reading.date + 'T00:00:00Z').getUTCDay() + 6) % 7;
      const total = totals[weekday];
      total.energy += reading.ac_energy_kwh;
      total.count += 1;

      if (reading.matched_ac_kwh != null && reading.expected_ac_kwh > 0) {
        const gap = 100 * (reading.matched_ac_kwh - reading.expected_ac_kwh) / reading.expected_ac_kwh;
        const index = gap < -20 ? 0 : gap < -10 ? 1 : gap < 0 ? 2 : gap < 10 ? 3 : 4;
        bands[index].days += 1;
        matchedDays += 1;
      }
    }

    return {
      weekdaySeries: totals.map(({ day, energy, count }) => ({
        day, generation: count ? energy / (count * 1000) : null,
      })),
      gapSeries: bands,
      matchedDays,
    };
  }, [daily]);

  if (!daily.length) return null;

  return <div className="analysis-grid">
    <section className="panel diagnostics-panel">
      <h2>Generation by weekday</h2>
      <p className="chart-caption">Average AC generation per day, in MWh.</p>
      <div className="secondary-chart">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={weekdaySeries} margin={{ top: 8, right: 8, bottom: 6, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey="day" tick={chartTick} axisLine={false} tickLine={false} />
            <YAxis width={44} tick={chartTick} tickFormatter={format} axisLine={false} tickLine={false} />
            <Tooltip {...chartTooltip} formatter={(value) => format(value) + ' MWh'} />
            <Bar dataKey="generation" name="Daily average" fill="var(--chart-primary)" radius={[5, 5, 0, 0]} maxBarSize={42} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
    <section className="panel diagnostics-panel">
      <h2>Daily output gap distribution</h2>
      <p className="chart-caption">Weather-matched days grouped by percentage above or below expected output.</p>
      {matchedDays > 0 ? <div className="secondary-chart">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={gapSeries} layout="vertical" margin={{ top: 8, right: 16, bottom: 6, left: 0 }}>
            <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
            <XAxis type="number" allowDecimals={false} tick={chartTick} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="label" width={92} tick={chartTick} axisLine={false} tickLine={false} />
            <Tooltip {...chartTooltip} formatter={(value) => format(value) + (value === 1 ? ' day' : ' days')} />
            <Bar dataKey="days" name="Days" radius={[0, 5, 5, 0]} maxBarSize={24}>
              {gapSeries.map(({ label, color }) => <Cell key={label} fill={color} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div> : <p className="empty">No days with expected generation for these filters.</p>}
    </section>
  </div>;
}
