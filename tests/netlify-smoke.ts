import assert from 'node:assert/strict';

process.env.SAGAZ_SERVERLESS = 'true';
process.env.DATABASE_URL = 'postgres://test/test';
const { store } = await import('../server/store');
let state: unknown;
const client = {
  async query(sql: string, params?: unknown[]) {
    if (sql.startsWith('SELECT state')) return { rows: state ? [{ state }] : [] };
    if (sql.startsWith('INSERT INTO')) state = JSON.parse(String(params?.[0]));
    return { rows: [] };
  },
  release() {},
};
(store as unknown as { pool: unknown }).pool = { connect: async () => client };
const { default: handler } = await import('../netlify/functions/api');
for (const path of ['/api/public/site', '/.netlify/functions/api/public/site']) {
  const response = await handler(new Request('https://example.test' + path));
  assert.equal(response.status, 200);
  const payload = await response.json() as { courses: unknown[] };
  assert.ok(Array.isArray(payload.courses));
  assert.ok(state);
}
console.log('Adaptador Web e persistência simulada verificados.');
