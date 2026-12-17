import React, { useEffect, useState } from 'react';
import './inverterDiagnostics.css';

function Heatmap({ heatmap, format, formatDate, onMonthChange }) {
  const peak = Math.max(0, ...heatmap.rows.flatMap(({ values }) => values));
  return <section className="panel loss-heatmap">
    <div className="section-head">
      <h3>Hourly shortfall · {heatmap.inverter_id}</h3>
      <label>Month
        <input type="month" value={heatmap.month} min={heatmap.first_month} max={heatmap.last_month}
          onChange={(event) => onMonthChange(event.target.value)} />
      </label>
    </div>
    <p className="chart-caption">Hour of day (IST) · shortfall in kWh</p>
    <ul className="loss-legend" aria-label="Heatmap legend">
      <li><span className="loss-swatch loss-missing" /> No comparable reading</li>
      <li><span className="loss-swatch" /> Zero loss</li>
      {peak > 0 && <li><span className="loss-swatch loss-gradient" /> Up to {format(peak)} kWh</li>}
    </ul>
    <div className="table-scroll heatmap-scroll" tabIndex={0} role="region" aria-label="Hourly shortfall heatmap">
      <table className="loss-grid">
        <thead><tr><th scope="col">Date</th>{heatmap.hours.map((hour) =>
          <th key={hour} scope="col">{String(hour).padStart(2, '0')}:00</th>
        )}</tr></thead>
        <tbody>{heatmap.rows.map(({ date, values }) => <tr key={date}>
          <th scope="row">{formatDate(date)}</th>
          {values.map((value, index) => {
            const text = value == null ? 'No comparable reading' : format(value) + ' kWh';
            return <td key={heatmap.hours[index]} title={text}>
              <span className={value == null ? 'loss-cell loss-missing' : 'loss-cell'}
                style={value > 0 ? { '--loss-level': Math.round(18 + 82 * value / peak) + '%' } : undefined}>
                <span className="loss-sr-only">{text}</span>
              </span>
            </td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}

export default function InverterDiagnostics({ filters, format, formatDate }) {
  const scope = new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString();
  const [selection, setSelection] = useState(null);
  const [result, setResult] = useState(null);
  const inverter = selection?.scope === scope ? selection.inverter : '';
  const month = selection?.scope === scope ? selection.month : '';
  const query = new URLSearchParams(scope);
  if (inverter) query.set('selected', inverter);
  if (month) query.set('month', month + '-01');
  const request = query.toString();

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/inverter-diagnostics?' + request, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load inverter diagnostics.');
        return response.json();
      })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ request, scope, data });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ request, scope, error: error.message });
      });
    return () => controller.abort();
  }, [request, scope]);

  const loading = result?.request !== request;
  const data = result?.scope === scope ? result.data : null;
  const ranking = data?.ranking ?? [];
  const maximum = ranking[0]?.shortfall_mwh || 1;
  const update = (nextInverter, nextMonth) => setSelection({ scope, inverter: nextInverter, month: nextMonth });

  return <section className="inverter-diagnostics" aria-labelledby="inverter-heading">
    <h2 id="inverter-heading">Inverter diagnostics</h2>
    {loading && <p role="status">Loading inverter diagnostics…</p>}
    {!loading && result?.error && <p role="alert">{result.error}</p>}
    {!loading && data && !ranking.length && <p className="empty">No inverter readings match these filters.</p>}
    {ranking.length > 0 && <div className="loss-layout" aria-busy={loading}>
      <section className="panel">
        <h3>Energy shortfall ranking</h3>
        <p className="chart-caption">Gross shortfall in MWh. Select an inverter to inspect its hourly readings.</p>
        <ol className="loss-ranking">
          {ranking.map((row) => <li key={row.inverter_id}>
            <button type="button" aria-pressed={row.inverter_id === data.heatmap.inverter_id}
              onClick={() => update(row.inverter_id, data.heatmap.month)}>
              <span className="loss-identity"><strong>{row.inverter_id}</strong><small>{row.plant_name}</small></span>
              <span className="loss-amount">{row.shortfall_mwh == null ? 'No data' : format(row.shortfall_mwh) + ' MWh'}</span>
              {row.shortfall_mwh != null && <span className="loss-track" aria-hidden="true">
                <span style={{ width: 100 * row.shortfall_mwh / maximum + '%' }} />
              </span>}
            </button>
          </li>)}
        </ol>
      </section>
      <Heatmap heatmap={data.heatmap} format={format} formatDate={formatDate}
        onMonthChange={(nextMonth) => update(data.heatmap.inverter_id, nextMonth)} />
    </div>}
  </section>;
}
