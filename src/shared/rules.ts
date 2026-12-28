import {
  DEFAULT_PIX_EXPIRATION_MS,
  formatBrl,
  formatDateTimePtBr,
} from './pix';
import type {
  DiscordNotificationEventType,
  Order,
  OrderStatus,
  PaymentAttempt,
  Tournament,
  TournamentDisplayStatus,
} from './types';

export const DISCORD_EVENT_LABELS: Record<DiscordNotificationEventType, string> = {
  order_created: 'Pagamento iniciado',
  order_new_pix: 'Novo Pix gerado',
  order_payment_reported: 'Cliente informou pagamento',
  order_confirmed: 'Compra concluída',
  order_in_review: 'Pagamento em análise',
  order_cancelled: 'Pedido cancelado',
  order_expired: 'Pix expirado',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Aguardando pagamento',
  confirmed: 'Pagamento confirmado',
  expired: 'Pagamento expirado',
  cancelled: 'Pagamento cancelado',
  in_review: 'Em análise',
};

export const TOURNAMENT_STATUS_LABELS: Record<TournamentDisplayStatus, string> = {
  em_breve: 'Em breve',
  abertas: 'Inscrições abertas',
  ultimas_vagas: 'Últimas vagas',
  esgotadas: 'Vagas esgotadas',
  encerradas: 'Inscrições encerradas',
};

export function getActiveAttempt(order: Order): PaymentAttempt | undefined {
  return order.attempts.find((a) => a.attemptId === order.activeAttemptId) ?? order.attempts[order.attempts.length - 1];
}

export function getRemainingAttemptMs(attempt: PaymentAttempt | undefined, nowMs: number): number {
  if (!attempt || attempt.status !== 'pending') return 0;
  const expiresMs = new Date(attempt.expiresAtIso).getTime();
  if (Number.isNaN(expiresMs)) return 0;
  return Math.max(0, expiresMs - nowMs);
}

export function isAttemptExpired(attempt: PaymentAttempt, nowMs: number): boolean {
  if (attempt.status === 'expired') return true;
  if (attempt.status !== 'pending') return false;
  const expiresMs = new Date(attempt.expiresAtIso).getTime();
  return Number.isNaN(expiresMs) || nowMs >= expiresMs;
}

export function computeExpirationIso(createdAtIso: string, expirationMinutes = 10): string {
  const baseMs = new Date(createdAtIso).getTime();
  const durationMs = Math.max(1, expirationMinutes) * 60 * 1000 || DEFAULT_PIX_EXPIRATION_MS;
  return new Date(baseMs + durationMs).toISOString();
}

export function computeTournamentAvailability(
  tournament: Tournament,
  orders: Order[],
  nowMs: number,
): {
  confirmedSlots: number;
  reservedSlots: number;
  availableSlots: number;
  displayStatus: TournamentDisplayStatus;
} {
  let confirmedSlots = 0;
  let reservedSlots = 0;

  for (const order of orders) {
    if (order.itemType !== 'tournament' || order.itemId !== tournament.id) continue;
    if (order.status === 'confirmed') {
      confirmedSlots += 1;
    } else if (order.status === 'in_review' && !order.slotReleased) {
      reservedSlots += 1;
    } else if (order.status === 'pending' && !order.slotReleased) {
      const attempt = getActiveAttempt(order);
      if (attempt && !isAttemptExpired(attempt, nowMs)) {
        reservedSlots += 1;
      }
    }
  }

  const availableSlots = Math.max(0, tournament.totalSlots - confirmedSlots - reservedSlots);
  const startMs = new Date(tournament.startDateIso).getTime();

  let displayStatus: TournamentDisplayStatus;
  if (tournament.statusOverride === 'encerradas' || (!Number.isNaN(startMs) && nowMs >= startMs)) {
    displayStatus = 'encerradas';
  } else if (tournament.statusOverride === 'em_breve') {
    displayStatus = 'em_breve';
  } else if (availableSlots === 0) {
    displayStatus = 'esgotadas';
  } else if (availableSlots <= Math.max(2, Math.ceil(tournament.totalSlots * 0.2))) {
    displayStatus = 'ultimas_vagas';
  } else {
    displayStatus = 'abertas';
  }

  return { confirmedSlots, reservedSlots, availableSlots, displayStatus };
}

export function canAcceptTournamentReservation(
  tournament: Tournament,
  orders: Order[],
  nowMs: number,
): { ok: boolean; reason?: string; availableSlots: number } {
  const availability = computeTournamentAvailability(tournament, orders, nowMs);
  if (!tournament.published) {
    return { ok: false, reason: 'Torneio indisponível no momento.', availableSlots: availability.availableSlots };
  }
  if (availability.displayStatus === 'encerradas') {
    return { ok: false, reason: 'As inscrições deste torneio foram encerradas.', availableSlots: 0 };
  }
  if (availability.displayStatus === 'em_breve') {
    return { ok: false, reason: 'As inscrições deste torneio ainda não abriram.', availableSlots: availability.availableSlots };
  }
  if (availability.availableSlots <= 0) {
    return { ok: false, reason: 'Todas as vagas já estão preenchidas ou reservadas.', availableSlots: 0 };
  }
  return { ok: true, availableSlots: availability.availableSlots };
}

export interface PaymentEventOutcome {
  orderStatus: OrderStatus;
  attemptStatus: OrderStatus;
  slotReleased: boolean;
  accessGranted: boolean;
  reason: string;
  shouldNotifyDiscord: boolean;
}

/**
 * Evaluates a provider payment confirmation against exact server time.
 * Ensures:
 * - Expired attempts are never reused silently as confirmed; late payments go to 'in_review'.
 * - Payments confirmed at or before expiration (including near the deadline) succeed.
 * - Already confirmed orders stay idempotent and never trigger duplicate notifications.
 */
export function evaluatePaymentConfirmation(
  order: Order,
  attempt: PaymentAttempt,
  paidAtMs: number,
): PaymentEventOutcome {
  if (order.status === 'confirmed') {
    return {
      orderStatus: 'confirmed',
      attemptStatus: attempt.status === 'confirmed' ? 'confirmed' : attempt.status,
      slotReleased: false,
      accessGranted: order.itemType === 'course',
      reason: 'Pagamento já confirmado anteriormente (idempotente).',
      shouldNotifyDiscord: false,
    };
  }

  const expiresMs = new Date(attempt.expiresAtIso).getTime();
  const isLate = attempt.status === 'expired' || attempt.status === 'cancelled' || paidAtMs > expiresMs;

  if (isLate) {
    return {
      orderStatus: 'in_review',
      attemptStatus: 'in_review',
      slotReleased: order.slotReleased,
      accessGranted: false,
      reason: 'Pagamento recebido após o vencimento ou cancelamento. Encaminhado para análise administrativa.',
      shouldNotifyDiscord: false,
    };
  }

  return {
    orderStatus: 'confirmed',
    attemptStatus: 'confirmed',
    slotReleased: false,
    accessGranted: order.itemType === 'course',
    reason: 'Pagamento confirmado dentro do prazo pelo provedor.',
    shouldNotifyDiscord: true,
  };
}

/**
 * Evaluates whether an expired pending order must release its reserved slot.
 */
export function evaluateOrderExpiration(order: Order, nowMs: number): {
  changed: boolean;
  attemptId?: string;
} {
  if (order.status !== 'pending') {
    return { changed: false };
  }
  const active = getActiveAttempt(order);
  if (!active) {
    return { changed: false };
  }
  if (isAttemptExpired(active, nowMs)) {
    return { changed: true, attemptId: active.attemptId };
  }
  return { changed: false };
}

/**
 * Builds the private Discord DM sent exclusively to SAGAZ (qyvoryn) across
 * every payment lifecycle step. Never includes bank details, Pix keys, CPF,
 * passwords, or personal documents.
 */
export function buildDiscordEventMessage(
  order: Order,
  eventType: DiscordNotificationEventType,
  options: { receiptUrl?: string } = {},
): string {
  const safeBuyerName = order.buyerName.replace(/[\r\n]/g, ' ').trim();
  const safeDiscord = order.buyerDiscord.replace(/[\r\n]/g, ' ').trim();
  const safeProduct = order.itemTitle.replace(/[\r\n]/g, ' ').trim();
  const dateIso =
    eventType === 'order_confirmed'
      ? order.confirmedAtIso ?? order.updatedAtIso
      : order.updatedAtIso ?? order.createdAtIso;
  const dateLabel = formatDateTimePtBr(dateIso);

  let header = '✅ COMPRA CONCLUÍDA';
  let statusLabel = 'Confirmado';

  if (eventType === 'order_created') {
    header = '⏳ PAGAMENTO INICIADO (PIX GERADO)';
    statusLabel = 'Aguardando pagamento (10 min)';
  } else if (eventType === 'order_new_pix') {
    header = '🔁 NOVO PIX GERADO';
    statusLabel = 'Nova tentativa aguardando pagamento (10 min)';
  } else if (eventType === 'order_payment_reported') {
    header = '🔔 CLIENTE INFORMOU QUE FEZ O PIX';
    statusLabel = 'Em análise — confira no banco e aprove no painel';
  } else if (eventType === 'order_in_review') {
    header = '⚠️ PAGAMENTO EM ANÁLISE';
    statusLabel = 'Recebido após vencimento — verificar no painel';
  } else if (eventType === 'order_cancelled') {
    header = '❌ PEDIDO CANCELADO';
    statusLabel = 'Cancelado';
  } else if (eventType === 'order_expired') {
    header = '⌛ PIX EXPIRADO';
    statusLabel = 'Expirado (vaga liberada automaticamente)';
  } else if (order.status !== 'confirmed') {
    statusLabel = ORDER_STATUS_LABELS[order.status];
  }

  const lines = [
    header,
    '',
    `👤 Cliente — ${safeBuyerName}`,
    `💬 Discord — ${safeDiscord}`,
    `📚 Produto — ${safeProduct}`,
    `💰 Valor — ${formatBrl(order.amountCents)}`,
    `📅 Data — ${dateLabel}`,
    `🧾 Pedido — ${order.id}`,
    `📌 Status — ${statusLabel}`,
  ];

  if (eventType === 'order_confirmed') {
    if (options.receiptUrl && options.receiptUrl.startsWith('https://')) {
      lines.push(`🔗 Comprovante — ${options.receiptUrl}`);
    } else if (order.receiptReference) {
      lines.push(`📎 Referência — ${order.receiptReference}`);
    }
  }

  return lines.join('\n');
}

export function buildDiscordSaleMessage(order: Order, receiptUrl?: string): string {
  return buildDiscordEventMessage(order, 'order_confirmed', { receiptUrl });
}

export function buildNotificationDedupeKey(orderId: string, eventType = 'order_confirmed'): string {
  return `${eventType}:${orderId}`;
}

export function shouldTriggerNotification(
  existingDedupeKeys: Set<string>,
  dedupeKey: string,
): boolean {
  return !existingDedupeKeys.has(dedupeKey);
}
