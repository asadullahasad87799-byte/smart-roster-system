import seed from './demo.json';

type Row = Record<string, unknown>;
const key = 'smart-roster:demo:v1';

// Implement just the PostgREST operations used by this app, isolated per browser.
export const demoFetch: typeof fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const table = url.pathname.split('/').pop()!;
  if (!Object.hasOwn(seed, table)) throw new Error('Unknown demo table');
  const saved = localStorage.getItem(key);
  const db: Record<string, Row[]> = saved ? JSON.parse(saved) : structuredClone(seed);
  const rows = db[table];
  const params = url.searchParams;
  const filters = [...params].filter(([, value]) => value.startsWith('eq.'));
  const matches = (row: Row) => filters.every(([name, value]) => String(row[name]) === value.slice(3));
  let result = rows.filter(matches);
  const method = init?.method ?? 'GET';
  const body = init?.body ? JSON.parse(String(init.body)) : null;

  if (method === 'POST') {
    const keys = params.get('on_conflict')?.split(',');
    result = (Array.isArray(body) ? body : [body]).map((item: Row) => {
      const existing = keys && rows.find(row => keys.every(k => row[k] === item[k]));
      if (existing) return Object.assign(existing, item);
      const defaults = table === 'employees' ? { max_working_days_per_week: 6 } : {};
      const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...defaults, ...item };
      rows.push(row);
      return row;
    });
  } else if (method === 'PATCH') {
    result.forEach(row => Object.assign(row, body));
  } else if (method === 'DELETE') {
    db[table] = rows.filter(row => !matches(row));
  } else if (method !== 'GET') {
    throw new Error('Unsupported demo operation');
  }
  if (method !== 'GET') localStorage.setItem(key, JSON.stringify(db));
  const order = params.get('order')?.split('.')[0];
  if (order) result.sort((a,b) => String(a[order]).localeCompare(String(b[order])));
  const single = new Headers(init?.headers).get('accept')?.includes('vnd.pgrst.object');
  return Response.json(single ? result[0] ?? null : result);
};
