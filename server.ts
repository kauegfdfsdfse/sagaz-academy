import crypto from 'node:crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import { createServer as createViteServer } from 'vite';
import {
  dispatchOrderConfirmedNotification,
  dispatchOrderEventNotification,
  sendDiscordTestNotification,
} from './server/discord';
import { store } from './server/store';
import { getActiveAttempt } from './src/shared/rules';
import type { UserRole } from './src/shared/types';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET =
  (process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

// In-memory rate limiter for admin auth attempts
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function signSessionToken(params: { username: string; role: UserRole; userId: string }): string {
  const payload = Buffer.from(
    JSON.stringify({
      u: params.username,
      r: params.role,
      uid: params.userId,
      exp: Date.now() + SESSION_TTL_MS,
    }),
    'utf-8',
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): {
  valid: boolean;
  username?: string;
  role?: UserRole;
  userId?: string;
} {
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf-8');
  const expBuf = Buffer.from(expectedSig, 'utf-8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false };
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      u?: string;
      r?: UserRole;
      uid?: string;
      exp?: number;
    };
    if (!decoded.u || !decoded.uid || !decoded.exp || Date.now() > decoded.exp) {
      return { valid: false };
    }
    const role: UserRole = decoded.r === 'admin' ? 'admin' : 'customer';
    return { valid: true, username: decoded.u, role, userId: decoded.uid };
  } catch {
    return { valid: false };
  }
}

function extractSession(req: Request): {
  valid: boolean;
  username?: string;
  role?: UserRole;
  userId?: string;
} {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return { valid: false };
  const token = authHeader.slice(7).trim();
  if (!token) return { valid: false };
  return verifySessionToken(token);
}

function requireUser(req: Request, res: Response, next: NextFunction): void {
  const check = extractSession(req);
  if (!check.valid || !check.userId) {
    res.status(401).json({ error: 'Faça login para acessar sua conta.' });
    return;
  }
  (req as Request & { authUserId?: string; authRole?: UserRole; authUsername?: string }).authUserId =
    check.userId;
  (req as Request & { authUserId?: string; authRole?: UserRole; authUsername?: string }).authRole =
    check.role;
  (req as Request & { authUserId?: string; authRole?: UserRole; authUsername?: string }).authUsername =
    check.username;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const check = extractSession(req);
  if (!check.valid) {
    res.status(401).json({ error: 'Sessão administrativa necessária.' });
    return;
  }
  const expectedAdmin = store.getExpectedAdminUsername();
  if (
    check.role !== 'admin' ||
    !check.username ||
    check.username.toLowerCase() !== expectedAdmin.toLowerCase()
  ) {
    res.status(403).json({
      error: 'Acesso negado. Apenas a conta administrativa autorizada pode acessar este painel.',
    });
    return;
  }
  (req as Request & { adminUser?: string }).adminUser = check.username;
  next();
}

function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 12) {
    return false;
  }
  entry.count += 1;
  return true;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Background expiration sweeper runs every 5 seconds so slots free automatically
  // and notifies SAGAZ on Discord when a pending Pix expires
  setInterval(() => {
    try {
      const expired = store.sweepExpiredOrdersAndGet(Date.now());
      for (const order of expired) {
        void dispatchOrderEventNotification(order, 'order_expired');
      }
    } catch (err) {
      console.error('Expiration sweep error:', err);
    }
  }, 5000).unref();

  // --- Healthcheck ---
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      service: 'sagaz-esports-platform',
      env: process.env.NODE_ENV || 'development',
      timestamp: new Date().toISOString(),
    });
  });

  // --- Public API ---
  app.get('/api/public/site', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(store.getPublicPayload());
  });

  app.post('/api/orders', async (req, res) => {
    try {
      const body = req.body ?? {};
      const itemType = body.itemType === 'tournament' ? 'tournament' : 'course';
      const itemId = typeof body.itemId === 'string' ? body.itemId : '';
      const buyerName = typeof body.buyerName === 'string' ? body.buyerName : '';
      const buyerDiscord = typeof body.buyerDiscord === 'string' ? body.buyerDiscord : '';
      const buyerEmail = typeof body.buyerEmail === 'string' ? body.buyerEmail : undefined;
      const clientRequestId =
        typeof body.clientRequestId === 'string' ? body.clientRequestId : undefined;

      const session = extractSession(req);
      const result = await store.createOrder({
        itemType,
        itemId,
        buyerUserId: session.valid ? session.userId : undefined,
        buyerName,
        buyerDiscord,
        buyerEmail,
        clientRequestId,
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      if (result.order.status === 'confirmed' && result.order.amountCents === 0) {
        await dispatchOrderConfirmedNotification(result.order);
      } else if (result.order.status === 'pending') {
        void dispatchOrderEventNotification(result.order, 'order_created');
      }

      res.status(201).json({
        order: result.order,
        serverNowIso: result.serverNowIso,
      });
    } catch (err) {
      console.error('Create order error:', err);
      res.status(500).json({ error: 'Erro interno ao criar pedido. Tente novamente.' });
    }
  });

  app.get('/api/orders/:orderId', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const found = store.getOrderById(req.params.orderId);
    if (!found) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }

    const active = getActiveAttempt(found.order);
    let qrDataUrl = '';
    if (active && active.pixCode) {
      try {
        qrDataUrl = await QRCode.toDataURL(active.pixCode, {
          margin: 1,
          width: 260,
          color: { dark: '#09090B', light: '#FFFFFF' },
        });
      } catch (err) {
        console.error('QR generation failed:', err);
      }
    }

    res.json({
      order: found.order,
      serverNowIso: found.serverNowIso,
      qrDataUrl,
      pixMode: store.getEffectivePixMode(),
      pixInfo: store.getPublicPixDisplay(),
    });
  });

  app.post('/api/orders/:orderId/new-pix', async (req, res) => {
    const result = await store.regeneratePixAttempt(req.params.orderId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    const active = getActiveAttempt(result.order);
    let qrDataUrl = '';
    if (active && active.pixCode) {
      qrDataUrl = await QRCode.toDataURL(active.pixCode, {
        margin: 1,
        width: 260,
        color: { dark: '#09090B', light: '#FFFFFF' },
      });
    }
    if (active && active.status === 'pending') {
      void dispatchOrderEventNotification(result.order, 'order_new_pix', {
        dedupeSuffix: active.attemptId,
      });
    }
    res.json({ order: result.order, serverNowIso: result.serverNowIso, qrDataUrl });
  });

  app.post('/api/orders/:orderId/cancel', async (req, res) => {
    const result = await store.cancelOrder(
      req.params.orderId,
      'buyer',
      'Cancelado pelo comprador durante o checkout.',
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    void dispatchOrderEventNotification(result.order, 'order_cancelled');
    res.json({ order: result.order, serverNowIso: new Date().toISOString() });
  });

  // Buyer reports that they completed the Pix transfer — moves to in_review
  // and sends a priority Discord DM so SAGAZ verifies receipt and approves in /#/admin
  app.post('/api/orders/:orderId/report-paid', async (req, res) => {
    const result = await store.reportBuyerPaymentSent(req.params.orderId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    let notification = null;
    if (result.changed) {
      notification = await dispatchOrderEventNotification(result.order, 'order_payment_reported');
    }
    res.json({
      order: result.order,
      notification,
      serverNowIso: new Date().toISOString(),
    });
  });

  // Explicitly labeled demo-only confirmation endpoint (disabled when real Pix gateway is active)
  app.post('/api/orders/:orderId/demo-confirm', async (req, res) => {
    if (store.getEffectivePixMode() !== 'demo') {
      res.status(403).json({
        error: 'Confirmação demonstrativa desativada enquanto o gateway Pix real está ativo.',
      });
      return;
    }
    const result = await store.applyPaymentConfirmation({
      orderId: req.params.orderId,
      actor: 'provider',
      receiptReference: `DEMO-OK-${req.params.orderId}`,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    let notification = null;
    if (result.shouldNotifyDiscord) {
      notification = await dispatchOrderConfirmedNotification(result.order, {
        receiptUrl: result.receiptUrl,
      });
    } else if (result.order.status === 'in_review') {
      notification = await dispatchOrderEventNotification(result.order, 'order_in_review', {
        receiptUrl: result.receiptUrl,
      });
    }
    res.json({
      order: result.order,
      notification,
      serverNowIso: new Date().toISOString(),
    });
  });

  // Production Pix Webhook endpoint (verifies PIX_WEBHOOK_SECRET)
  app.post('/api/webhooks/pix', async (req, res) => {
    const webhookSecret = (process.env.PIX_WEBHOOK_SECRET || '').trim();
    if (!webhookSecret) {
      res.status(503).json({ error: 'PIX_WEBHOOK_SECRET não configurado no servidor.' });
      return;
    }
    const provided = String(req.headers['x-webhook-secret'] || '').trim();
    const expectedBuf = Buffer.from(webhookSecret, 'utf-8');
    const providedBuf = Buffer.from(provided, 'utf-8');
    if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
      res.status(401).json({ error: 'Assinatura de webhook inválida.' });
      return;
    }

    const body = req.body ?? {};
    const orderId = typeof body.orderId === 'string' ? body.orderId : '';
    if (!orderId) {
      res.status(400).json({ error: 'orderId ausente.' });
      return;
    }

    const result = await store.applyPaymentConfirmation({
      orderId,
      attemptId: typeof body.attemptId === 'string' ? body.attemptId : undefined,
      paidAtIso: typeof body.paidAtIso === 'string' ? body.paidAtIso : undefined,
      receiptReference: typeof body.receiptReference === 'string' ? body.receiptReference : undefined,
      receiptUrl: typeof body.receiptUrl === 'string' ? body.receiptUrl : undefined,
      actor: 'provider',
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    if (result.shouldNotifyDiscord) {
      await dispatchOrderConfirmedNotification(result.order, { receiptUrl: result.receiptUrl });
    } else if (result.order.status === 'in_review') {
      await dispatchOrderEventNotification(result.order, 'order_in_review', {
        receiptUrl: result.receiptUrl,
      });
    }

    res.json({ ok: true, status: result.order.status });
  });

  // --- Unified Customer & Owner Authentication ---
  app.post('/api/auth/register', async (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkLoginRateLimit(ip)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' });
      return;
    }
    const body = req.body ?? {};
    const result = await store.registerCustomerAccount({
      name: typeof body.name === 'string' ? body.name : '',
      username: typeof body.username === 'string' ? body.username : '',
      discord: typeof body.discord === 'string' ? body.discord : '',
      email: typeof body.email === 'string' ? body.email : undefined,
      password: typeof body.password === 'string' ? body.password : '',
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    const token = signSessionToken({
      username: result.user.username,
      role: 'customer',
      userId: result.user.id,
    });
    res.status(201).json({ token, user: result.user });
  });

  app.post('/api/auth/login', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkLoginRateLimit(ip)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' });
      return;
    }
    const body = req.body ?? {};
    const username = typeof body.username === 'string' ? body.username : '';
    const password = typeof body.password === 'string' ? body.password : '';

    const result = store.verifyUnifiedLogin(username, password);
    if (!result.ok) {
      res.status(result.needsBootstrap ? 409 : 401).json({
        error: result.error,
        needsBootstrap: Boolean(result.needsBootstrap),
      });
      return;
    }

    loginAttempts.delete(ip);
    const token = signSessionToken({
      username: result.user.username,
      role: result.user.role,
      userId: result.user.id,
    });
    res.json({ token, user: result.user });
  });

  app.get('/api/auth/me', requireUser, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const authReq = req as Request & { authUserId?: string };
    const user = authReq.authUserId ? store.getPublicUserById(authReq.authUserId) : null;
    if (!user) {
      res.status(401).json({ error: 'Sessão inválida.' });
      return;
    }
    const orders = user.role === 'customer' ? store.getOrdersForUser(user.id) : [];
    res.json({ user, orders });
  });

  // --- Admin Authentication ---
  app.get('/api/admin/auth-status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(store.getAuthStatus());
  });

  app.post('/api/admin/bootstrap', async (req, res) => {
    const body = req.body ?? {};
    const username = typeof body.username === 'string' ? body.username : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const result = await store.bootstrapAdmin(username, password);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const expectedAdmin = store.getExpectedAdminUsername();
    const token = signSessionToken({
      username: expectedAdmin,
      role: 'admin',
      userId: 'admin-owner',
    });
    res.json({
      token,
      username: expectedAdmin,
      user: store.getPublicUserById('admin-owner'),
    });
  });

  app.post('/api/admin/login', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkLoginRateLimit(ip)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' });
      return;
    }
    const status = store.getAuthStatus();
    if (status.needsBootstrap) {
      res.status(409).json({
        error: 'Defina a senha administrativa inicial antes de entrar.',
        needsBootstrap: true,
      });
      return;
    }
    const body = req.body ?? {};
    const username = typeof body.username === 'string' ? body.username : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!store.verifyAdminCredentials(username, password)) {
      res.status(401).json({ error: 'Usuário ou senha inválidos.' });
      return;
    }

    loginAttempts.delete(ip);
    const expectedAdmin = store.getExpectedAdminUsername();
    const token = signSessionToken({
      username: expectedAdmin,
      role: 'admin',
      userId: 'admin-owner',
    });
    res.json({
      token,
      username: expectedAdmin,
      user: store.getPublicUserById('admin-owner'),
    });
  });

  // --- Protected Admin Routes ---
  app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(store.getAdminDashboardPayload());
  });

  app.post('/api/admin/courses', requireAdmin, async (req, res) => {
    const body = req.body ?? {};
    if (!body.title || typeof body.title !== 'string') {
      res.status(400).json({ error: 'Título do curso é obrigatório.' });
      return;
    }
    const course = await store.upsertCourse(body);
    res.json({ course });
  });

  app.put('/api/admin/courses/:id', requireAdmin, async (req, res) => {
    const body = req.body ?? {};
    if (!body.title || typeof body.title !== 'string') {
      res.status(400).json({ error: 'Título do curso é obrigatório.' });
      return;
    }
    const course = await store.upsertCourse({ ...body, id: req.params.id });
    res.json({ course });
  });

  app.delete('/api/admin/courses/:id', requireAdmin, async (req, res) => {
    const deleted = await store.deleteCourse(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Curso não encontrado.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/admin/tournaments', requireAdmin, async (req, res) => {
    const body = req.body ?? {};
    if (!body.title || !body.startDateIso) {
      res.status(400).json({ error: 'Nome e data do torneio são obrigatórios.' });
      return;
    }
    const tournament = await store.upsertTournament(body);
    res.json({ tournament });
  });

  app.put('/api/admin/tournaments/:id', requireAdmin, async (req, res) => {
    const body = req.body ?? {};
    if (!body.title || !body.startDateIso) {
      res.status(400).json({ error: 'Nome e data do torneio são obrigatórios.' });
      return;
    }
    const tournament = await store.upsertTournament({ ...body, id: req.params.id });
    res.json({ tournament });
  });

  app.delete('/api/admin/tournaments/:id', requireAdmin, async (req, res) => {
    const deleted = await store.deleteTournament(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Torneio não encontrado.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/admin/orders/:orderId/confirm', requireAdmin, async (req, res) => {
    const result = await store.applyPaymentConfirmation({
      orderId: req.params.orderId,
      actor: 'admin',
      receiptReference: typeof req.body?.receiptReference === 'string' ? req.body.receiptReference : undefined,
      receiptUrl: typeof req.body?.receiptUrl === 'string' ? req.body.receiptUrl : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    let notification = null;
    if (result.shouldNotifyDiscord) {
      notification = await dispatchOrderConfirmedNotification(result.order, {
        receiptUrl: result.receiptUrl,
      });
    }
    res.json({ order: result.order, notification });
  });

  app.post('/api/admin/orders/:orderId/cancel', requireAdmin, async (req, res) => {
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 180)
        : 'Cancelado pelo administrador.';
    const result = await store.cancelOrder(req.params.orderId, 'admin', reason);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    void dispatchOrderEventNotification(result.order, 'order_cancelled');
    res.json({ order: result.order });
  });

  app.post('/api/admin/stats/reset', requireAdmin, async (_req, res) => {
    const result = await store.resetStatsAndOrders();
    res.json({ ok: true, ...result });
  });

  app.post('/api/admin/notifications/:id/resend', requireAdmin, async (req, res) => {
    const existing = store.getNotificationById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Notificação não encontrada.' });
      return;
    }
    const order = store.getOrderForNotification(existing.orderId);
    if (!order) {
      res.status(404).json({ error: 'Pedido vinculado não encontrado.' });
      return;
    }
    const updated = await dispatchOrderEventNotification(
      order,
      existing.eventType || 'order_confirmed',
      {
        forceResend: true,
        existingLogId: existing.id,
      },
    );
    res.json({ notification: updated });
  });

  app.put('/api/admin/settings/profile', requireAdmin, async (req, res) => {
    const profile = await store.updateProfileSettings(req.body ?? {});
    res.json({ profile });
  });

  app.put('/api/admin/settings/discord', requireAdmin, async (req, res) => {
    const result = await store.updateDiscordSettings(req.body ?? {});
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ discord: result.discord });
  });

  app.post('/api/admin/discord/test', requireAdmin, async (_req, res) => {
    const result = await sendDiscordTestNotification();
    if (!result.ok) {
      res.status(422).json({ error: result.error || 'Falha ao enviar teste ao Discord.', ...result });
      return;
    }
    res.json(result);
  });

  app.put('/api/admin/settings/pix', requireAdmin, async (req, res) => {
    const pix = await store.updatePixSettings(req.body ?? {});
    res.json({ pix });
  });

  // --- Frontend Serving (Vite dev middleware or built dist/) ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get(/.*/, (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SAGAZ server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
