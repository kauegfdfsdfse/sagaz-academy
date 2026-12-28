import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPixBrCode,
  computePixCrc16,
  formatCountdownMs,
  sanitizeSafeUrl,
} from './pix';
import {
  buildDiscordEventMessage,
  buildDiscordSaleMessage,
  buildNotificationDedupeKey,
  canAcceptTournamentReservation,
  computeExpirationIso,
  computeTournamentAvailability,
  evaluateOrderExpiration,
  evaluatePaymentConfirmation,
  getRemainingAttemptMs,
  shouldTriggerNotification,
} from './rules';
import type { Order, PaymentAttempt, Tournament } from './types';

function makeAttempt(overrides: Partial<PaymentAttempt> = {}): PaymentAttempt {
  return {
    attemptId: 'ATT-1',
    createdAtIso: '2026-12-28T12:00:00.000Z',
    expiresAtIso: '2026-12-28T12:10:00.000Z',
    status: 'pending',
    pixCode: '000201...',
    providerReference: 'REF-1',
    mode: 'demo',
    ...overrides,
  };
}

function makeOrder(overrides: Partial<Order> = {}): Order {
  const attempt = overrides.attempts?.[0] ?? makeAttempt();
  return {
    id: 'SAG-1001',
    itemType: 'course',
    itemId: 'course-1',
    itemTitle: 'Curso Avançado',
    buyerName: 'João',
    buyerDiscord: 'exemplo123',
    amountCents: 9700,
    status: 'pending',
    activeAttemptId: attempt.attemptId,
    attempts: [attempt],
    history: [],
    accessGranted: false,
    createdAtIso: '2026-12-28T12:00:00.000Z',
    updatedAtIso: '2026-12-28T12:00:00.000Z',
    slotReleased: false,
    ...overrides,
  };
}

function makeTournament(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: 'tourn-1',
    slug: 'copa-sagaz',
    title: 'Copa SAGAZ',
    description: 'Torneio competitivo',
    coverUrl: '/src/assets/images/tournament_arena_main_1798475822164.jpg',
    startDateIso: '2027-01-15T20:00:00.000Z',
    prizePool: 'R$ 2.500',
    rules: ['Regra 1'],
    totalSlots: 2,
    registrationFeeCents: 3500,
    statusOverride: 'auto',
    published: true,
    featured: true,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

test('Pix BR Code generates valid CRC16-CCITT checksum and DEMO txId prefix', () => {
  const code = buildPixBrCode({
    pixKey: '',
    merchantName: 'SAGAZ Esports',
    merchantCity: 'São Paulo',
    amountCents: 9700,
    txId: 'SAG1001',
    mode: 'demo',
  });
  const withoutCrc = code.slice(0, -4);
  const trailingCrc = code.slice(-4);
  assert.equal(trailingCrc, computePixCrc16(withoutCrc));
  assert.ok(code.includes('DEMOSAG1001'));
  assert.ok(code.includes('97.00'));
});

test('10-minute expiration window computes accurately and never resets with page reload clock', () => {
  const created = '2026-12-28T12:00:00.000Z';
  const expires = computeExpirationIso(created, 10);
  assert.equal(expires, '2026-12-28T12:10:00.000Z');

  const attempt = makeAttempt({ createdAtIso: created, expiresAtIso: expires });
  // Simulate reload 3 minutes and 15 seconds later
  const remaining = getRemainingAttemptMs(attempt, Date.parse('2026-12-28T12:03:15.000Z'));
  assert.equal(formatCountdownMs(remaining), '06:45');
});

test('Compra concluída dentro do prazo confirma pedido e dispara notificação', () => {
  const attempt = makeAttempt();
  const order = makeOrder({ attempts: [attempt] });
  const outcome = evaluatePaymentConfirmation(order, attempt, Date.parse('2026-12-28T12:04:00.000Z'));
  assert.equal(outcome.orderStatus, 'confirmed');
  assert.equal(outcome.accessGranted, true);
  assert.equal(outcome.shouldNotifyDiscord, true);
});

test('Pagamento confirmado próximo ao vencimento (exatamente no último segundo) é aceito', () => {
  const attempt = makeAttempt({ expiresAtIso: '2026-12-28T12:10:00.000Z' });
  const order = makeOrder({ attempts: [attempt] });
  const outcome = evaluatePaymentConfirmation(order, attempt, Date.parse('2026-12-28T12:09:59.500Z'));
  assert.equal(outcome.orderStatus, 'confirmed');
  assert.equal(outcome.shouldNotifyDiscord, true);
});

test('Pagamento expirado após 10 minutos muda estado para expirado', () => {
  const attempt = makeAttempt({ expiresAtIso: '2026-12-28T12:10:00.000Z' });
  const order = makeOrder({ attempts: [attempt] });
  const res = evaluateOrderExpiration(order, Date.parse('2026-12-28T12:10:01.000Z'));
  assert.equal(res.changed, true);
  assert.equal(res.attemptId, 'ATT-1');
});

test('Pagamento recebido após expiração é encaminhado para análise administrativa (in_review)', () => {
  const attempt = makeAttempt({ status: 'expired', expiresAtIso: '2026-12-28T12:10:00.000Z' });
  const order = makeOrder({ status: 'expired', attempts: [attempt], slotReleased: true });
  const outcome = evaluatePaymentConfirmation(order, attempt, Date.parse('2026-12-28T12:12:00.000Z'));
  assert.equal(outcome.orderStatus, 'in_review');
  assert.equal(outcome.accessGranted, false);
  assert.equal(outcome.shouldNotifyDiscord, false);
});

test('Pagamento cancelado que recebe confirmação tardia vai para análise (in_review)', () => {
  const attempt = makeAttempt({ status: 'cancelled' });
  const order = makeOrder({ status: 'cancelled', attempts: [attempt], slotReleased: true });
  const outcome = evaluatePaymentConfirmation(order, attempt, Date.parse('2026-12-28T12:05:00.000Z'));
  assert.equal(outcome.orderStatus, 'in_review');
  assert.equal(outcome.shouldNotifyDiscord, false);
});

test('Confirmação repetida do mesmo pedido é idempotente e evita notificação duplicada', () => {
  const attempt = makeAttempt({ status: 'confirmed' });
  const order = makeOrder({ status: 'confirmed', attempts: [attempt] });
  const outcome = evaluatePaymentConfirmation(order, attempt, Date.parse('2026-12-28T12:05:00.000Z'));
  assert.equal(outcome.orderStatus, 'confirmed');
  assert.equal(outcome.shouldNotifyDiscord, false);

  const dedupeSet = new Set([buildNotificationDedupeKey('SAG-1001')]);
  assert.equal(shouldTriggerNotification(dedupeSet, buildNotificationDedupeKey('SAG-1001')), false);
  assert.equal(shouldTriggerNotification(dedupeSet, buildNotificationDedupeKey('SAG-1002')), true);
});

test('Controle de vagas impede duas reservas simultâneas para a última vaga e libera após expiração', () => {
  const tournament = makeTournament({ totalSlots: 2 });
  const nowMs = Date.parse('2026-12-28T12:05:00.000Z');
  const confirmedOrder = makeOrder({
    id: 'SAG-1',
    itemType: 'tournament',
    itemId: tournament.id,
    status: 'confirmed',
  });
  const pendingOrder = makeOrder({
    id: 'SAG-2',
    itemType: 'tournament',
    itemId: tournament.id,
    status: 'pending',
    attempts: [makeAttempt({ expiresAtIso: '2026-12-28T12:10:00.000Z' })],
  });

  // Both slots occupied (1 confirmed + 1 pending reservation)
  const fullCheck = canAcceptTournamentReservation(tournament, [confirmedOrder, pendingOrder], nowMs);
  assert.equal(fullCheck.ok, false);
  assert.equal(fullCheck.availableSlots, 0);

  // After expiration (12:11), the reserved slot is freed automatically
  const afterExpiry = computeTournamentAvailability(
    tournament,
    [confirmedOrder, pendingOrder],
    Date.parse('2026-12-28T12:11:00.000Z'),
  );
  assert.equal(afterExpiry.availableSlots, 1);
  assert.equal(afterExpiry.displayStatus, 'ultimas_vagas');
});

test('Geração de novo Pix mantém tentativa antiga expirada e inicia novo prazo de 10 minutos', () => {
  const oldAttempt = makeAttempt({
    attemptId: 'ATT-1',
    status: 'expired',
    createdAtIso: '2026-12-28T12:00:00.000Z',
    expiresAtIso: '2026-12-28T12:10:00.000Z',
  });
  const newCreated = '2026-12-28T12:15:00.000Z';
  const newAttempt = makeAttempt({
    attemptId: 'ATT-2',
    status: 'pending',
    createdAtIso: newCreated,
    expiresAtIso: computeExpirationIso(newCreated, 10),
  });
  const order = makeOrder({
    status: 'pending',
    activeAttemptId: 'ATT-2',
    attempts: [oldAttempt, newAttempt],
  });
  assert.equal(order.attempts[0].status, 'expired');
  assert.equal(order.attempts[1].expiresAtIso, '2026-12-28T12:25:00.000Z');
  assert.equal(getRemainingAttemptMs(order.attempts[1], Date.parse('2026-12-28T12:15:00.000Z')), 600000);
});

test('Mensagem do bot do Discord segue formato solicitado e omite dados sensíveis', () => {
  const order = makeOrder({
    id: 'SAG-1042',
    buyerName: 'João',
    buyerDiscord: 'exemplo123',
    itemTitle: 'Curso Avançado',
    amountCents: 9700,
    status: 'confirmed',
    confirmedAtIso: '2026-12-28T15:30:00.000Z',
  });
  const msg = buildDiscordSaleMessage(order, 'https://comprovante.exemplo/rec/1042');
  assert.ok(msg.includes('✅ COMPRA CONCLUÍDA'));
  assert.ok(msg.includes('👤 Cliente — João'));
  assert.ok(msg.includes('💬 Discord — exemplo123'));
  assert.ok(msg.includes('📚 Produto — Curso Avançado'));
  assert.ok(msg.includes('R$'));
  assert.ok(msg.includes('97,00'));
  assert.ok(msg.includes('🧾 Pedido — SAG-1042'));
  assert.ok(msg.includes('Status — Confirmado'));
  assert.ok(msg.includes('https://comprovante.exemplo/rec/1042'));
  assert.ok(!msg.toLowerCase().includes('cpf'));
  assert.ok(!msg.toLowerCase().includes('banco'));
});

test('Discord DM messages cover payment started, cancelled, and expired events cleanly', () => {
  const order = makeOrder({ id: 'SAG-2001', amountCents: 5000, itemTitle: 'Plano Médio' });
  const createdMsg = buildDiscordEventMessage(order, 'order_created');
  const newPixMsg = buildDiscordEventMessage(order, 'order_new_pix');
  const cancelledMsg = buildDiscordEventMessage(order, 'order_cancelled');
  const expiredMsg = buildDiscordEventMessage(order, 'order_expired');

  assert.ok(createdMsg.includes('PAGAMENTO INICIADO'));
  assert.ok(newPixMsg.includes('NOVO PIX GERADO'));
  assert.ok(cancelledMsg.includes('PEDIDO CANCELADO'));
  assert.ok(expiredMsg.includes('PIX EXPIRADO'));
  assert.ok(!createdMsg.toLowerCase().includes('senha'));
  assert.ok(!createdMsg.toLowerCase().includes('cpf'));

  const reportedMsg = buildDiscordEventMessage(order, 'order_payment_reported');
  assert.ok(reportedMsg.includes('CLIENTE INFORMOU QUE FEZ O PIX'));
  assert.ok(!reportedMsg.toLowerCase().includes('cpf'));
});

test('Pix BR Code with real email key uses clean txId without DEMO prefix and valid CRC16', () => {
  const code = buildPixBrCode({
    pixKey: 'sagazthekng@gmail.com',
    merchantName: 'SAGAZ ESPORTS',
    merchantCity: 'SAO PAULO',
    amountCents: 5000,
    txId: 'SAG10071',
    mode: 'demo',
  });
  const withoutCrc = code.slice(0, -4);
  const trailingCrc = code.slice(-4);
  assert.equal(trailingCrc, computePixCrc16(withoutCrc));
  assert.ok(code.includes('sagazthekng@gmail.com'));
  assert.ok(code.includes('50.00'));
  assert.ok(code.includes('SAG10071'));
  assert.ok(!code.includes('DEMOSAG'));
});

test('sanitizeSafeUrl bloqueia esquemas javascript e data', () => {
  assert.equal(sanitizeSafeUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeSafeUrl('data:text/html,<script>'), '');
  assert.equal(sanitizeSafeUrl('//evil.com/x'), '');
  assert.equal(sanitizeSafeUrl('https://discord.gg/sagaz'), 'https://discord.gg/sagaz');
  assert.equal(sanitizeSafeUrl('/src/assets/images/test.jpg'), '/src/assets/images/test.jpg');
});
