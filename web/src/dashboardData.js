let snapshotRequest;

async function loadSnapshot() {
  const response = await fetch(import.meta.env.BASE_URL + 'solar-demo.json');
  if (!response.ok) throw new Error('Could not load the bundled solar data.');
  return response.json();
}

export async function fetchDashboardData(endpoint, query, signal) {
  if (import.meta.env.MODE === 'static') {
    snapshotRequest ??= loadSnapshot().catch((error) => {
      snapshotRequest = undefined;
      throw error;
    });
    const [snapshot, { staticDashboard, staticInverterDiagnostics }] = await Promise.all([
      snapshotRequest,
      import('./staticDashboard.js'),
    ]);
    signal.throwIfAborted();
    const read = endpoint === 'dashboard' ? staticDashboard : staticInverterDiagnostics;
    return read(snapshot, new URLSearchParams(query));
  }

  const response = await fetch('/api/' + endpoint + '?' + query, { signal });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail :
      endpoint === 'dashboard' ? 'Could not load dashboard data.' : 'Could not load inverter diagnostics.');
  }
  return response.json();
}
