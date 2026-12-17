const asDate = (day) => new Date(day + 'T00:00:00Z');
const isoDay = (date) => date.toISOString().slice(0, 10);
const shiftDay = (day, offset) => {
  const date = asDate(day);
  date.setUTCDate(date.getUTCDate() + offset);
  return isoDay(date);
};
const sumNullable = (total, value) => value == null ? total : (total ?? 0) + value;
const rounded = (value, decimals = 2) => Number(value.toFixed(decimals));
const withinDates = (date, start, end) => (!start || date >= start) && (!end || date <= end);

function scope(snapshot, query) {
  const plant = query.get('plant');
  const inverter = query.get('inverter');
  const start = query.get('start');
  const end = query.get('end');
  if (start && end && start > end) throw new Error('Start date must precede end date.');
  const ids = new Set(snapshot.inverters.filter((row) =>
    (!plant || row.plant_name === plant) && (!inverter || row.inverter_id === inverter)
  ).map((row) => row.inverter_id));
  return { ids, start, end };
}

export function staticDashboard(snapshot, query) {
  const { ids, start, end } = scope(snapshot, query);
  const byDate = new Map();
  let grossShortfall = 0;
  for (const row of snapshot.days) {
    if (!ids.has(row.inverter)) continue;
    const day = byDate.get(row.date) ?? {
      date: row.date, ac_energy_kwh: 0, matched_ac_kwh: null, expected_ac_kwh: null,
    };
    day.ac_energy_kwh += row.ac;
    day.matched_ac_kwh = sumNullable(day.matched_ac_kwh, row.matched);
    day.expected_ac_kwh = sumNullable(day.expected_ac_kwh, row.expected);
    byDate.set(row.date, day);
    if (withinDates(row.date, start, end)) {
      for (const loss of row.loss) grossShortfall += loss ?? 0;
    }
  }

  const daily = [...byDate.values()].filter((day) => withinDates(day.date, start, end)).map((day) => ({
    ...day, forecast_kwh: byDate.get(shiftDay(day.date, -1))?.ac_energy_kwh ?? null,
  }));
  const totals = daily.reduce((total, day) => {
    total.ac += day.ac_energy_kwh;
    total.matched += day.matched_ac_kwh ?? 0;
    total.expected += day.expected_ac_kwh ?? 0;
    if (day.forecast_kwh != null) {
      const error = day.ac_energy_kwh - day.forecast_kwh;
      total.scored += 1;
      total.absoluteError += Math.abs(error);
      total.squaredError += error ** 2;
    }
    return total;
  }, { ac: 0, matched: 0, expected: 0, scored: 0, absoluteError: 0, squaredError: 0 });
  const alerts = snapshot.alerts
    .filter((alert) => ids.has(alert.inverter) && withinDates(alert.timestamp.slice(0, 10), start, end))
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp) || a.inverter.localeCompare(b.inverter));

  return {
    provenance: 'Synthetic historical demonstration',
    plants: [...new Set(snapshot.inverters.map((row) => row.plant_name))].sort(),
    inverters: snapshot.inverters,
    range: [snapshot.days[0].date, snapshot.days.at(-1).date],
    metrics: {
      ac_mwh: rounded(totals.ac / 1000),
      performance_pct: totals.expected ? rounded(100 * totals.matched / totals.expected) : null,
      shortfall_mwh: rounded(grossShortfall / 1000),
      flagged_intervals: alerts.length,
      forecast_days: totals.scored,
      mae_kwh: totals.scored ? rounded(totals.absoluteError / totals.scored) : null,
      rmse_kwh: totals.scored ? rounded(Math.sqrt(totals.squaredError / totals.scored)) : null,
    },
    daily,
    alerts: alerts.slice(0, 20).map((alert) => ({
      ...alert, summary: 'Compare nearby inverters under the same conditions and review the inverter logs.',
    })),
  };
}

export function staticInverterDiagnostics(snapshot, query) {
  const { ids, start, end } = scope(snapshot, query);
  const days = snapshot.days.filter((day) => ids.has(day.inverter) && withinDates(day.date, start, end));
  if (!days.length) return { ranking: [], heatmap: null };

  const totals = new Map();
  for (const day of days) {
    const total = totals.get(day.inverter) ?? { loss: null, hours: 0 };
    for (const loss of day.loss) {
      if (loss == null) continue;
      total.loss = (total.loss ?? 0) + loss;
      total.hours += 1;
    }
    totals.set(day.inverter, total);
  }
  const ranking = snapshot.inverters.filter((row) => totals.has(row.inverter_id)).map((row) => {
    const { loss, hours } = totals.get(row.inverter_id);
    return { ...row, shortfall_mwh: loss == null ? null : loss / 1000, matched_hours: hours };
  }).sort((a, b) => (b.shortfall_mwh ?? -1) - (a.shortfall_mwh ?? -1) || a.inverter_id.localeCompare(b.inverter_id));

  const selected = query.get('selected');
  const inverter = totals.has(selected) ? selected : ranking[0].inverter_id;
  const first = days[0].date;
  const last = days.at(-1).date;
  const firstMonth = first.slice(0, 7);
  const lastMonth = last.slice(0, 7);
  const requestedMonth = query.get('month')?.slice(0, 7) || lastMonth;
  const month = requestedMonth < firstMonth ? firstMonth : requestedMonth > lastMonth ? lastMonth : requestedMonth;
  const byDate = new Map(days.filter((day) => day.inverter === inverter).map((day) => [day.date, day.loss]));
  const rows = [];
  for (let date = month + '-01'; date.startsWith(month) && date <= last; date = shiftDay(date, 1)) {
    if (date < first) continue;
    rows.push({ date, values: byDate.get(date)?.map((loss) => loss == null ? null : rounded(loss, 3))
      ?? snapshot.hours.map(() => null) });
  }
  return {
    ranking,
    heatmap: { inverter_id: inverter, month, first_month: firstMonth, last_month: lastMonth, hours: snapshot.hours, rows },
  };
}
