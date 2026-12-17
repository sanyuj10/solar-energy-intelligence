import React, { useEffect, useLayoutEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ResponsiveContainer, ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Legend, Tooltip } from 'recharts';
import MonthlyCharts from './MonthlyCharts';
import GenerationDiagnostics from './GenerationDiagnostics';
import InverterDiagnostics from './InverterDiagnostics';
import { chartTick, chartTooltip } from './chartTheme';
import './style.css';

const format = (value) => value == null ? '—' : Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
const formatDate = (value) => new Date(value + 'T00:00:00Z').toLocaleDateString('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});
const dashboardViews = [
  ['overview', 'Overview'],
  ['analysis', 'Analysis'],
  ['forecast', 'Forecast'],
  ['inverters', 'Inverters'],
  ['alerts', 'Alerts'],
];
const initialFilters = { plant: '', inverter: '', start: '', end: '' };

const themeKey = 'solar-dashboard-theme';

function getInitialTheme() {
  try {
    const saved = window.localStorage.getItem(themeKey);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // A browser can block storage for local previews.
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function Dashboard() {
  const [theme, setTheme] = useState(getInitialTheme);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem(themeKey, theme);
    } catch {
      // The selected theme still applies for this session.
    }
  }, [theme]);
  const [filters, setFilters] = useState(initialFilters);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState('overview');

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
    setLoading(true);
    setError('');
    fetch('/api/dashboard?' + query, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(typeof body.detail === 'string' ? body.detail : 'Could not load dashboard data.');
        }
        return response.json();
      })
      .then((result) => {
        setData(result);
        setLoading(false);
      })
      .catch((failure) => {
        if (failure.name !== 'AbortError') {
          setError(failure.message);
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [filters]);

  const setFilter = (key, value) => setFilters((previous) => ({
    ...previous, [key]: value, ...(key === 'plant' ? { inverter: '' } : {}),
  }));
  const metrics = data?.metrics;
  const forecast = view === 'forecast';
  const [firstDate, lastDate] = data?.range ?? [];
  const selectMonth = (month) => {
    const start = month + '-01';
    const [year, monthNumber] = month.split('-').map(Number);
    const end = new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
    setFilters((previous) => ({
      ...previous,
      start: start < firstDate ? firstDate : start,
      end: end > lastDate ? lastDate : end,
    }));
  };
  const activeFilters = Object.values(filters).some(Boolean);

  return <main>
    <header className="dashboard-bar">
      <div className="dashboard-brand">
        <span className="solar-mark" aria-hidden="true">☀</span>
        <div>
          <h1>Solar Performance Intelligence</h1>
          <p>Synthetic historical data</p>
        </div>
      </div>
      <button type="button" className="theme-toggle" aria-pressed={theme === 'dark'}
        onClick={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')}>
        <span className="theme-track" aria-hidden="true"><span /></span>
        Dark mode
      </button>
    </header>
    <div className="dashboard-layout">
    <aside className="filter-panel" aria-labelledby="filters-heading">
      <h2 id="filters-heading">Filters</h2>
      <section className="filters" aria-label="Dashboard filters">
        <label>Plant<select value={filters.plant} onChange={(e) => setFilter('plant', e.target.value)}>
          <option value="">All plants</option>{data?.plants.map((plant) => <option key={plant}>{plant}</option>)}
        </select></label>
        <label>Inverter<select value={filters.inverter} onChange={(e) => setFilter('inverter', e.target.value)}>
          <option value="">All inverters</option>{data?.inverters.filter((item) => !filters.plant || item.plant_name === filters.plant)
            .map((item) => <option key={item.inverter_id}>{item.inverter_id}</option>)}
        </select></label>
        {['start', 'end'].map((key) => <label key={key}>{key === 'start' ? 'From' : 'To'}
          <input aria-label={key === 'start' ? 'From' : 'To'} type="date" value={filters[key]}
            min={data?.range[0]} max={data?.range[1]} onChange={(e) => setFilter(key, e.target.value)} />
        </label>)}
        <button type="button" disabled={!activeFilters} onClick={() => setFilters(initialFilters)}>Reset</button>
      </section>
      {firstDate && lastDate && <dl className="dataset-details">
        <div><dt>Data coverage</dt><dd>{formatDate(firstDate)} – {formatDate(lastDate)}</dd></div>
        <div><dt>Sites monitored</dt><dd>{data.plants.length} plants · {data.inverters.length} inverters</dd></div>
      </dl>}
    </aside>
    <div className="dashboard-content">
    <nav className="dashboard-views" aria-label="Dashboard views">
      {dashboardViews.map(([key, label]) => <button type="button" key={key}
        aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}
    </nav>
    <div className="feedback" aria-live="polite">
      {loading && <p role="status">Loading readings…</p>}
      {error && <p role="alert">{error}</p>}
    </div>
    {!error && metrics && <div aria-busy={loading}>
      {view === 'overview' && <section className="cards" aria-label="Performance metrics">
        {[
          ['AC generation', metrics.ac_mwh, 'MWh'],
          ['Performance index', metrics.performance_pct, '%'],
          ['Gross shortfall', metrics.shortfall_mwh, 'MWh'],
          ['Flagged intervals', metrics.flagged_intervals, ''],
        ].map(([label, value, unit], index) => <article className={index > 1 ? 'metric metric--amber' : 'metric'} key={label}>
          <span>{label}</span>
          <strong>{format(value)}{value != null && unit && <small>{unit}</small>}</strong>
        </article>)}
      </section>}
      {(view === 'overview' || forecast) && <div className={forecast ? 'forecast-view' : 'overview-charts'}>
      <section className="panel primary-chart">
        <h2>{forecast ? 'Daily generation forecast' : 'Daily AC generation'}</h2>
        <p className="chart-caption">{forecast
          ? 'Forecast uses the previous day’s generation.'
          : 'Actual and expected generation use weather-matched readings.'}</p>
        {forecast && <dl className="forecast-metrics">
          <div><dt>MAE</dt><dd>{format(metrics.mae_kwh)} kWh</dd></div>
          <div><dt>RMSE</dt><dd>{format(metrics.rmse_kwh)} kWh</dd></div>
          <div><dt>Scored days</dt><dd>{format(metrics.forecast_days)}</dd></div>
        </dl>}
        {data.daily.length ? <div className="chart"><ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data.daily} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
            <defs><linearGradient id="generation-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-primary)" stopOpacity={0.38} />
              <stop offset="100%" stopColor="var(--chart-primary)" stopOpacity={0.02} />
            </linearGradient></defs>
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
            <XAxis dataKey="date" minTickGap={32} tickFormatter={(date) => date.slice(2)} tick={chartTick} tickLine={false} axisLine={false} />
            <YAxis width={66} tick={chartTick} tickLine={false} axisLine={false} tickFormatter={format} />
            <Tooltip {...chartTooltip} labelFormatter={formatDate} formatter={(value) => format(value) + ' kWh'} /><Legend />
            <Area type="linear" fill="url(#generation-fill)" dataKey={forecast ? 'ac_energy_kwh' : 'matched_ac_kwh'} name="Actual" stroke="var(--chart-primary)" strokeWidth={2} dot={data.daily.length === 1} isAnimationActive={false} />
            <Line type="linear" dataKey={forecast ? 'forecast_kwh' : 'expected_ac_kwh'} name={forecast ? 'Forecast' : 'Expected'} stroke="var(--chart-secondary)" strokeWidth={2} strokeDasharray="5 3" dot={data.daily.length === 1} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer></div> : <p className="empty">No readings match these filters.</p>}
      </section>
      {!forecast && <MonthlyCharts daily={data.daily} format={format}
        onMonthSelect={selectMonth} metric="generation" />}
      </div>}
      {view === 'analysis' && <section className="generation-analysis" aria-labelledby="analysis-heading">
        <h2 id="analysis-heading">Generation analysis</h2>
        {data.daily.length > 0 ? <>
          <MonthlyCharts daily={data.daily} format={format} metric="performance" />
          <GenerationDiagnostics daily={data.daily} format={format} />
        </> : <p className="empty">No readings match these filters.</p>}
      </section>}
      {view === 'inverters' && <InverterDiagnostics filters={filters} format={format} formatDate={formatDate} />}
      {view === 'alerts' && <section className="panel alerts-view">
        <h2>Recent underperformance alerts</h2>
        {data.alerts.length ? <div className="table-scroll"><table><thead><tr>
          {['Time', 'Plant', 'Inverter', 'Actual (kWh)', 'Expected (kWh)', 'Suggested review'].map((heading) => <th key={heading}>{heading}</th>)}
        </tr></thead><tbody>{data.alerts.map((alert) => <tr key={alert.timestamp + alert.inverter}>
          <td>{alert.timestamp}</td><td>{alert.plant}</td><td><span className="inverter-id">{alert.inverter}</span></td>
          <td>{format(alert.actual_kwh)}</td><td>{format(alert.expected_kwh)}</td><td>{alert.summary}</td>
        </tr>)}</tbody></table></div> : <p className="empty">No flagged intervals match these filters.</p>}
      </section>}
    </div>}
    </div>
    </div>
  </main>;
}

createRoot(document.getElementById('root')).render(<Dashboard />);
