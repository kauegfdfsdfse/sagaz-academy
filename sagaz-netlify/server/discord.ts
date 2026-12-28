import crypto from 'node:crypto';
import {
  buildDiscordEventMessage,
  buildNotificationDedupeKey,
} from '../src/shared/rules';
import type {
  DiscordNotificationEventType,
  DiscordNotificationLog,
  Order,
} from '../src/shared/types';
import { store } from './store';

async function sendDiscordDmViaApi(botToken: string, ownerUserId: string, content: string): Promise<void> {
  const headers = {
    Authorization: `Bot ${botToken}`,
    'Content-Type': 'application/json',
  };

  const dmChannelRes = await fetch('https://discord.com/api/v10/users/@me/channels', {
    method: 'POST',
    headers,
    body: JSON.stringify({ recipient_id: ownerUserId }),
  });

  if (!dmChannelRes.ok) {
    const errText = await dmChannelRes.text().catch(() => '');
    throw new Error(`Discord DM channel error (${dmChannelRes.status}): ${errText.slice(0, 180)}`);
  }

  const dmChannel = (await dmChannelRes.json()) as { id?: string };
  if (!dmChannel.id) {
    throw new Error('Discord API retornou canal DM sem identificador.');
  }

  const msgRes = await fetch(`https://discord.com/api/v10/channels/${encodeURIComponent(dmChannel.id)}/messages`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ content }),
  });

  if (!msgRes.ok) {
    const errText = await msgRes.text().catch(() => '');
    throw new Error(`Discord DM message error (${msgRes.status}): ${errText.slice(0, 180)}`);
  }
}

async function sendDiscordWebhookViaApi(
  webhookUrl: string,
  content: string,
  ownerUserId?: string,
): Promise<void> {
  const body = {
    username: 'SAGAZ • Pagamentos Pix',
    content: ownerUserId ? `<@${ownerUserId}>\n${content}` : content,
    allowed_mentions: ownerUserId ? { users: [ownerUserId] } : { parse: [] },
  };

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Discord Webhook error (${res.status}): ${errText.slice(0, 180)}`);
  }
}

async function attemptWithRetry(fn: () => Promise<void>): Promise<{ ok: true; attempts: number } | { ok: false; attempts: number; error: string }> {
  let lastError = '';
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      await fn();
      return { ok: true, attempts: attempt };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Falha desconhecida ao enviar para o Discord.';
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 500));
      }
    }
  }
  return { ok: false, attempts: 2, error: lastError };
}

/**
 * Sends notification to SAGAZ (qyvoryn) across every payment stage via:
 * - Private DM (Bot Token + Owner User ID) and/or
 * - Discord Webhook URL (channel alert with optional @owner mention).
 * Deduplicated per event; failures are logged cleanly without blocking checkout.
 */
export async function dispatchOrderEventNotification(
  order: Order,
  eventType: DiscordNotificationEventType,
  options: {
    receiptUrl?: string;
    dedupeSuffix?: string;
    forceResend?: boolean;
    existingLogId?: string;
  } = {},
): Promise<DiscordNotificationLog | null> {
  const baseKey = buildNotificationDedupeKey(order.id, eventType);
  const dedupeKey = options.dedupeSuffix ? `${baseKey}:${options.dedupeSuffix}` : baseKey;
  if (!options.forceResend && store.hasNotificationForDedupeKey(dedupeKey)) {
    return null;
  }

  const delivery = store.getDiscordDeliveryConfig();
  const canSendDm = Boolean(delivery.botToken && delivery.ownerUserId);
  const canSendWebhook = Boolean(delivery.webhookUrl);

  const messagePreview = buildDiscordEventMessage(order, eventType, {
    receiptUrl: options.receiptUrl,
  });
  const nowIso = new Date().toISOString();

  const existingLog = options.existingLogId ? store.getNotificationById(options.existingLogId) : undefined;
  const log: DiscordNotificationLog = {
    id: existingLog?.id ?? `NTF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    orderId: order.id,
    recipientUsername: delivery.username || 'qyvoryn',
    recipientUserId: delivery.ownerUserId,
    messagePreview,
    status: 'retrying',
    attemptCount: (existingLog?.attemptCount ?? 0) + 1,
    lastAttemptAtIso: nowIso,
    dedupeKey,
    eventType,
  };

  if (!canSendDm && !canSendWebhook) {
    log.status = 'demo_simulated';
    log.errorMessage = delivery.botToken && !delivery.ownerUserId
      ? 'Token do bot ativo, mas falta o ID do usuário Discord (qyvoryn) para DM ou um Webhook.'
      : 'Configure um Webhook do Discord ou Token do Bot + ID do usuário qyvoryn na aba Discord do painel para entregar mensagens reais.';
    await store.recordNotificationLog(log);
    return log;
  }

  const errors: string[] = [];
  let deliveredCount = 0;
  let maxAttempts = 1;

  if (canSendWebhook) {
    const wh = await attemptWithRetry(() =>
      sendDiscordWebhookViaApi(delivery.webhookUrl, messagePreview, delivery.ownerUserId || undefined),
    );
    maxAttempts = Math.max(maxAttempts, wh.attempts);
    if (wh.ok) {
      deliveredCount += 1;
    } else {
      errors.push(wh.error);
    }
  }

  if (canSendDm) {
    const dm = await attemptWithRetry(() =>
      sendDiscordDmViaApi(delivery.botToken, delivery.ownerUserId, messagePreview),
    );
    maxAttempts = Math.max(maxAttempts, dm.attempts);
    if (dm.ok) {
      deliveredCount += 1;
    } else {
      errors.push(dm.error);
    }
  }

  log.attemptCount = (existingLog?.attemptCount ?? 0) + maxAttempts;
  log.lastAttemptAtIso = new Date().toISOString();

  if (deliveredCount > 0) {
    log.status = 'sent';
    log.errorMessage = errors.length > 0 ? `Entregue em 1 canal; outro falhou: ${errors.join(' | ')}` : undefined;
  } else {
    log.status = 'failed';
    log.errorMessage = errors.join(' | ') || 'Falha ao entregar notificação no Discord.';
  }

  await store.recordNotificationLog(log);
  return log;
}

export async function dispatchOrderConfirmedNotification(
  order: Order,
  options: { receiptUrl?: string; forceResend?: boolean; existingLogId?: string } = {},
): Promise<DiscordNotificationLog | null> {
  return dispatchOrderEventNotification(order, 'order_confirmed', options);
}

export async function sendDiscordTestNotification(): Promise<{
  ok: boolean;
  channels: string[];
  error?: string;
}> {
  const delivery = store.getDiscordDeliveryConfig();
  const canSendDm = Boolean(delivery.botToken && delivery.ownerUserId);
  const canSendWebhook = Boolean(delivery.webhookUrl);

  if (!canSendDm && !canSendWebhook) {
    return {
      ok: false,
      channels: [],
      error: 'Nenhum canal configurado ainda. Cole a URL de um Webhook do Discord ou configure Token do Bot + ID do usuário.',
    };
  }

  const testMessage = [
    '✅ **TESTE DE NOTIFICAÇÃO — SAGAZ**',
    '',
    'A integração com o Discord está conectada e funcionando.',
    'A partir de agora, todo pagamento Pix criado, informado pelo cliente, aprovado, cancelado ou expirado chegará aqui automaticamente.',
  ].join('\n');

  const channels: string[] = [];
  const errors: string[] = [];

  if (canSendWebhook) {
    try {
      await sendDiscordWebhookViaApi(delivery.webhookUrl, testMessage, delivery.ownerUserId || undefined);
      channels.push('Webhook do Discord');
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'Erro no Webhook');
    }
  }

  if (canSendDm) {
    try {
      await sendDiscordDmViaApi(delivery.botToken, delivery.ownerUserId, testMessage);
      channels.push(`DM Privada (${delivery.username || 'qyvoryn'})`);
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'Erro na DM do Bot');
    }
  }

  if (channels.length === 0) {
    return {
      ok: false,
      channels: [],
      error: errors.join(' | '),
    };
  }

  return {
    ok: true,
    channels,
    error: errors.length > 0 ? errors.join(' | ') : undefined,
  };
}
