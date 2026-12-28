import serverless from 'serverless-http';

let application: Promise<{
  run: ReturnType<typeof serverless>;
  store: typeof import('../../server/store').store;
  notify: typeof import('../../server/discord').dispatchOrderEventNotification;
}> | undefined;

async function initialize() {
  process.env.SAGAZ_SERVERLESS = 'true';
  const [{ createApp }, { store }, { dispatchOrderEventNotification }] = await Promise.all([
    import('../../app-server'),
    import('../../server/store'),
    import('../../server/discord'),
  ]);
  const app = await createApp({ serverless: true });
  return { run: serverless(app), store, notify: dispatchOrderEventNotification };
}

export const handler: ReturnType<typeof serverless> = async (event, context) => {
  application ??= initialize().catch((error) => {
    application = undefined;
    throw error;
  });
  try {
    const { run, store, notify } = await application;
    const prefix = '/.netlify/functions/api';
    const incoming = event as { path?: string; rawPath?: string };
    const originalPath = incoming.path || incoming.rawPath || '/';
    const path = originalPath.startsWith(prefix)
      ? '/api' + originalPath.slice(prefix.length)
      : originalPath;
    return await store.withDatabaseRequest(async () => {
      const expired = store.sweepExpiredOrdersAndGet();
      for (const order of expired) await notify(order, 'order_expired');
      return await run({ ...event, path, rawPath: path, requestPath: path }, context);
    });
  } catch (error) {
    console.error('SAGAZ API request failed:', error instanceof Error ? error.message : 'unknown error');
    return {
      statusCode: 503,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
      body: JSON.stringify({ error: 'Serviço temporariamente indisponível.' }),
    };
  }
};
