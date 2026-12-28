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

type ProxyResponse = {
  statusCode: number;
  headers?: Record<string, string | number | boolean | undefined>;
  multiValueHeaders?: Record<string, Array<string | number | boolean>>;
  body?: string;
  isBase64Encoded?: boolean;
};

// Netlify invokes the default export with a Web Request and Context.
// The internal adapter lets the existing Express routes continue to run.
export default async function handleRequest(request: Request, context: { ip?: string } = {}): Promise<Response> {
  application ??= initialize().catch((error) => {
    application = undefined;
    throw error;
  });
  try {
    const { run, store, notify } = await application;
    const url = new URL(request.url);
    const prefix = '/.netlify/functions/api';
    const path = url.pathname.startsWith(prefix)
      ? '/api' + url.pathname.slice(prefix.length)
      : url.pathname;
    const headers = Object.fromEntries(request.headers.entries());
    const query: Record<string, string[]> = {};
    for (const [key, value] of url.searchParams) (query[key] ??= []).push(value);
    const body = request.method === 'GET' || request.method === 'HEAD'
      ? ''
      : Buffer.from(await request.arrayBuffer()).toString('base64');
    const event = {
      httpMethod: request.method,
      path,
      headers,
      multiValueQueryStringParameters: query,
      requestContext: { identity: { sourceIp: context.ip || '127.0.0.1' } },
      body,
      isBase64Encoded: Boolean(body),
    };
    const result = await store.withDatabaseRequest(async () => {
      const expired = store.sweepExpiredOrdersAndGet();
      for (const order of expired) await notify(order, 'order_expired');
      return await run(event, {}) as unknown as ProxyResponse;
    });
    const responseHeaders = new Headers();
    for (const [name, value] of Object.entries(result.headers ?? {})) {
      if (value !== undefined) responseHeaders.set(name, String(value));
    }
    for (const [name, values] of Object.entries(result.multiValueHeaders ?? {})) {
      responseHeaders.delete(name);
      for (const value of values) responseHeaders.append(name, String(value));
    }
    const responseBody = [204, 205, 304].includes(result.statusCode) || request.method === 'HEAD'
      ? null
      : result.isBase64Encoded
        ? Uint8Array.from(Buffer.from(result.body ?? '', 'base64'))
        : result.body ?? '';
    return new Response(responseBody, { status: result.statusCode, headers: responseHeaders });
  } catch (error) {
    console.error('SAGAZ API request failed:', error instanceof Error ? error.message : 'unknown error');
    return Response.json(
      { error: 'Serviço temporariamente indisponível.' },
      { status: 503, headers: { 'cache-control': 'no-store' } },
    );
  }
}
