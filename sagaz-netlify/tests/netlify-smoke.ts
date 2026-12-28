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
const { handler } = await import('../netlify/functions/api');
const event = (path: string) => ({
  httpMethod: 'GET',
  path,
  headers: { host: 'localhost' },
  requestContext: { identity: { sourceIp: '127.0.0.1' } },
  body: '',
});
for (const path of ['/api/public/site', '/.netlify/functions/api/public/site']) {
  const response = await handler(event(path), {}) as { statusCode: number; body: string };
  assert.equal(response.statusCode, 200);
  const payload = JSON.parse(response.body);
  assert.ok(Array.isArray(payload.courses));
  assert.ok(state);
}
console.log('Rotas Netlify e persistência simulada verificadas.');
