import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Loader2,
  RefreshCw,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { formatBrl, formatCountdownMs, formatDateTimePtBr } from '../shared/pix';
import {
  getActiveAttempt,
  getRemainingAttemptMs,
  ORDER_STATUS_LABELS,
} from '../shared/rules';
import type { Order } from '../shared/types';

interface PixCheckoutViewProps {
  orderId: string;
  onBack: () => void;
  onOrderUpdated?: () => void;
}

export function PixCheckoutView({ orderId, onBack, onOrderUpdated }: PixCheckoutViewProps) {
  const [order, setOrder] = useState<Order | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [pixMode, setPixMode] = useState<'demo' | 'live'>('demo');
  const [pixKey, setPixKey] = useState('');
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [actionBusy, setActionBusy] = useState<'none' | 'new-pix' | 'cancel' | 'report-paid' | 'demo-confirm'>('none');

  const fetchOrder = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Pedido não encontrado.');
        setLoading(false);
        return;
      }
      setOrder(data.order);
      if (data.qrDataUrl) setQrDataUrl(data.qrDataUrl);
      if (data.pixMode) setPixMode(data.pixMode);
      if (data.pixInfo?.pixKey) setPixKey(data.pixInfo.pixKey);
      if (data.serverNowIso) {
        const srvMs = new Date(data.serverNowIso).getTime();
        setServerOffsetMs(srvMs - Date.now());
        setNowMs(srvMs);
      }
      setError('');
    } catch {
      if (!silent) setError('Erro ao carregar informações do pedido.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    fetchOrder(false);
  }, [fetchOrder]);

  // Real-time countdown synchronized to authoritative server offset
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now() + serverOffsetMs);
    }, 1000);
    return () => window.clearInterval(id);
  }, [serverOffsetMs]);

  // Poll server while payment is pending so provider confirmations and expirations reflect automatically
  useEffect(() => {
    if (!order || order.status !== 'pending') return;
    const poll = window.setInterval(() => {
      fetchOrder(true);
    }, 4000);
    return () => window.clearInterval(poll);
  }, [order, fetchOrder]);

  const activeAttempt = order ? getActiveAttempt(order) : undefined;
  const remainingMs = getRemainingAttemptMs(activeAttempt, nowMs);
  const isUrgent = order?.status === 'pending' && remainingMs > 0 && remainingMs <= 60 * 1000;
  const isLocallyExpired = order?.status === 'pending' && remainingMs <= 0;

  // Trigger an immediate server sync when client countdown reaches 00:00
  useEffect(() => {
    if (isLocallyExpired) {
      fetchOrder(true);
    }
  }, [isLocallyExpired, fetchOrder]);

  const handleCopyPix = async () => {
    if (!activeAttempt?.pixCode) return;
    try {
      await navigator.clipboard.writeText(activeAttempt.pixCode);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = activeAttempt.pixCode;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2400);
  };

  const handleCopyKey = async () => {
    if (!pixKey) return;
    try {
      await navigator.clipboard.writeText(pixKey);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = pixKey;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedKey(true);
    window.setTimeout(() => setCopiedKey(false), 2400);
  };

  const handleGenerateNewPix = async () => {
    if (!order || actionBusy !== 'none') return;
    setActionBusy('new-pix');
    setError('');
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/new-pix`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Não foi possível gerar um novo Pix.');
        return;
      }
      setOrder(data.order);
      if (data.qrDataUrl) setQrDataUrl(data.qrDataUrl);
      if (data.serverNowIso) {
        const srvMs = new Date(data.serverNowIso).getTime();
        setServerOffsetMs(srvMs - Date.now());
        setNowMs(srvMs);
      }
      onOrderUpdated?.();
    } catch {
      setError('Falha de conexão ao gerar novo código Pix.');
    } finally {
      setActionBusy('none');
    }
  };

  const handleCancelOrder = async () => {
    if (!order || actionBusy !== 'none') return;
    setActionBusy('cancel');
    setError('');
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/cancel`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Não foi possível cancelar o pedido.');
        return;
      }
      setOrder(data.order);
      onOrderUpdated?.();
    } catch {
      setError('Falha de conexão ao cancelar o pedido.');
    } finally {
      setActionBusy('none');
    }
  };

  const handleReportPaid = async () => {
    if (!order || actionBusy !== 'none') return;
    setActionBusy('report-paid');
    setError('');
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/report-paid`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Não foi possível avisar o pagamento agora.');
        return;
      }
      setOrder(data.order);
      onOrderUpdated?.();
    } catch {
      setError('Falha de conexão ao avisar o pagamento.');
    } finally {
      setActionBusy('none');
    }
  };

  const handleDemoConfirm = async () => {
    if (!order || actionBusy !== 'none') return;
    setActionBusy('demo-confirm');
    setError('');
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/demo-confirm`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Não foi possível simular a confirmação.');
        return;
      }
      setOrder(data.order);
      onOrderUpdated?.();
    } catch {
      setError('Falha de conexão ao confirmar pagamento demonstrativo.');
    } finally {
      setActionBusy('none');
    }
  };

  if (loading) {
    return (
      <section className="mx-auto max-w-4xl px-4 py-28 text-center">
        <Loader2 className="mx-auto h-8 w-8 animate-spin text-violet-400" />
        <p className="mt-4 text-sm text-zinc-400">Carregando detalhes do pagamento...</p>
      </section>
    );
  }

  if (!order) {
    return (
      <section className="mx-auto max-w-xl px-4 py-28 text-center space-y-4">
        <XCircle className="mx-auto h-10 w-10 text-rose-400" />
        <h1 className="font-display-heading text-3xl font-bold text-white">Pedido não encontrado</h1>
        <p className="text-sm text-zinc-400">{error || 'Verifique o identificador do pedido.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-lg border border-white/12 px-5 py-2.5 text-sm font-medium text-white hover:bg-white/5 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar para o site
        </button>
      </section>
    );
  }

  const effectiveStatus = isLocallyExpired ? 'expired' : order.status;
  const totalWindowMs = 10 * 60 * 1000;
  const progressPct = Math.max(0, Math.min(100, (remainingMs / totalWindowMs) * 100));

  return (
    <section className="relative z-10 mx-auto max-w-5xl px-4 sm:px-6 pt-28 pb-20">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Voltar ao catálogo
      </button>

      <div className="glass-surface rounded-2xl overflow-hidden">
        {/* Top order header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/8 px-6 sm:px-8 py-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
              <span className="font-mono tabular-nums text-zinc-200">{order.id}</span>
              <span aria-hidden="true">·</span>
              <span>{order.itemType === 'course' ? 'Curso' : 'Inscrição em torneio'}</span>
              <span aria-hidden="true">·</span>
              <span className="text-violet-300 font-medium">Somente Pix</span>
            </div>
            <h1 className="mt-1 font-display-heading text-3xl sm:text-4xl font-bold tracking-wide text-white">
              {order.itemTitle}
            </h1>
          </div>

          <div className="text-left sm:text-right">
            <div className="text-xs text-zinc-400">Status do pagamento</div>
            <div
              data-testid="checkout-status"
              className={`mt-1 inline-flex items-center gap-2 text-sm font-semibold ${
                effectiveStatus === 'confirmed'
                  ? 'text-emerald-400'
                  : effectiveStatus === 'pending'
                  ? isUrgent
                    ? 'text-amber-300'
                    : 'text-violet-300'
                  : effectiveStatus === 'in_review'
                  ? 'text-amber-300'
                  : 'text-rose-400'
              }`}
            >
              {effectiveStatus === 'confirmed' && <CheckCircle2 className="h-4 w-4" />}
              {effectiveStatus === 'pending' && <Clock className="h-4 w-4" />}
              {effectiveStatus === 'expired' && <XCircle className="h-4 w-4" />}
              {effectiveStatus === 'cancelled' && <XCircle className="h-4 w-4" />}
              {effectiveStatus === 'in_review' && <ShieldAlert className="h-4 w-4" />}
              <span>{ORDER_STATUS_LABELS[effectiveStatus]}</span>
            </div>
          </div>
        </div>

        {/* Main checkout grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 p-6 sm:p-8">
          {/* Left column: order summary */}
          <div className="lg:col-span-5 space-y-6">
            <div className="space-y-3 text-sm">
              <div className="flex justify-between gap-4 border-b border-white/6 pb-2.5">
                <span className="text-zinc-400">Comprador</span>
                <span className="font-medium text-white text-right">{order.buyerName}</span>
              </div>
              <div className="flex justify-between gap-4 border-b border-white/6 pb-2.5">
                <span className="text-zinc-400">Discord</span>
                <span className="font-mono text-zinc-100 text-right">{order.buyerDiscord}</span>
              </div>
              <div className="flex justify-between gap-4 border-b border-white/6 pb-2.5">
                <span className="text-zinc-400">Pedido</span>
                <span className="font-mono tabular-nums text-zinc-100 text-right">{order.id}</span>
              </div>
              <div className="flex justify-between gap-4 border-b border-white/6 pb-2.5">
                <span className="text-zinc-400">Tentativa ativa</span>
                <span className="font-mono tabular-nums text-zinc-300 text-right">
                  {activeAttempt?.attemptId || '—'}
                </span>
              </div>
              <div className="flex justify-between gap-4 pt-1">
                <span className="text-zinc-300 font-medium">Valor total</span>
                <span className="font-mono text-2xl font-semibold tabular-nums text-white">
                  {order.amountCents === 0 ? 'Gratuito' : formatBrl(order.amountCents)}
                </span>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="border-t border-white/8 pt-5">
              <h2 className="text-xs font-semibold text-zinc-300 mb-3">Histórico do pedido</h2>
              <ul className="space-y-2.5">
                {order.history.slice().reverse().map((ev, idx) => (
                  <li key={`${ev.timestampIso}-${idx}`} className="text-xs">
                    <div className="flex items-center justify-between gap-2 text-zinc-400">
                      <span className="font-medium text-zinc-200">
                        {ORDER_STATUS_LABELS[ev.toStatus]}
                      </span>
                      <span className="font-mono tabular-nums">{formatDateTimePtBr(ev.timestampIso)}</span>
                    </div>
                    <p className="text-zinc-400 mt-0.5">{ev.reason}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Right column: status-specific payment UI */}
          <div className="lg:col-span-7">
            {effectiveStatus === 'pending' && activeAttempt && (
              <div className="space-y-6 rounded-xl border border-white/10 bg-[#09090D] p-6">
                {/* 10-minute server-authoritative countdown */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-zinc-300">
                      Tempo restante para pagamento
                    </span>
                    <span
                      data-testid="pix-timer"
                      className={`font-mono text-2xl font-semibold tabular-nums ${
                        isUrgent ? 'text-amber-300' : 'text-white'
                      }`}
                    >
                      {formatCountdownMs(remainingMs)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full transition-all duration-700 ${
                        isUrgent ? 'bg-amber-400' : 'bg-violet-500'
                      }`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  {isUrgent && (
                    <div className="flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/12 px-3 py-2 text-xs text-amber-200">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>Menos de 1 minuto restante. Conclua o pagamento antes do vencimento.</span>
                    </div>
                  )}
                </div>

                {/* QR Code */}
                <div className="flex flex-col sm:flex-row items-center gap-6">
                  <div className="shrink-0 flex flex-col items-center gap-2.5">
                    <div className="rounded-xl bg-white p-3 shadow-lg">
                      {qrDataUrl ? (
                        <img
                          src={qrDataUrl}
                          alt={`QR Code Pix do pedido ${order.id}`}
                          className="h-44 w-44 object-contain"
                        />
                      ) : (
                        <div className="flex h-44 w-44 items-center justify-center text-xs text-zinc-700 text-center px-3">
                          QR Code indisponível
                        </div>
                      )}
                    </div>
                    {qrDataUrl && (
                      <a
                        href={qrDataUrl}
                        download={`pix-sagaz-${order.id}.png`}
                        className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-400 hover:text-violet-300 transition-colors"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        Baixar QR Code
                      </a>
                    )}
                  </div>

                  <div className="space-y-3 text-sm text-zinc-300 flex-1 min-w-0">
                    <p className="font-medium text-white">Pague somente via Pix (QR Code ou Copia e Cola)</p>
                    {pixKey && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-violet-500/25 bg-violet-500/[0.06] px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                            Chave Pix (e-mail)
                          </div>
                          <div className="font-mono font-medium text-violet-200 select-all truncate">
                            {pixKey}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleCopyKey}
                          className="inline-flex items-center gap-1 rounded-md border border-violet-400/35 bg-violet-500/15 px-2.5 py-1 text-[11px] font-semibold text-violet-100 hover:bg-violet-500/25 cursor-pointer shrink-0"
                        >
                          {copiedKey ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                          {copiedKey ? 'Copiada' : 'Copiar chave'}
                        </button>
                      </div>
                    )}
                    <div className="rounded-lg border border-white/10 bg-black/60 p-2.5">
                      <div className="text-[11px] text-zinc-500 mb-1">Código Pix Copia e Cola</div>
                      <div className="font-mono text-[11px] text-zinc-300 break-all line-clamp-3">
                        {activeAttempt.pixCode}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyPix}
                      className="btn-primary-violet inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white cursor-pointer"
                    >
                      {copied ? (
                        <>
                          <Check className="h-4 w-4" />
                          Código Pix copiado
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" />
                          Copiar código Pix
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Buyer notifies owner after sending Pix transfer */}
                <div className="rounded-xl border border-violet-500/25 bg-violet-500/[0.06] p-4 space-y-3">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-white">
                      Já fez a transferência Pix para {pixKey || 'a chave oficial'}?
                    </p>
                    <p className="text-xs leading-relaxed text-zinc-400">
                      {pixMode === 'live'
                        ? 'A confirmação automática ocorre em poucos segundos. Se quiser agilizar, clique abaixo para avisar o SAGAZ no Discord.'
                        : 'Clique abaixo para avisar o SAGAZ no privado do Discord e reservar seu pedido enquanto o recebimento é conferido.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={actionBusy !== 'none'}
                      onClick={handleReportPaid}
                      className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer disabled:opacity-60"
                    >
                      {actionBusy === 'report-paid' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      Já paguei via Pix — avisar o SAGAZ
                    </button>
                    {pixMode === 'demo' && (
                      <button
                        type="button"
                        disabled={actionBusy !== 'none'}
                        onClick={handleDemoConfirm}
                        className="text-[11px] text-zinc-500 underline hover:text-amber-200 cursor-pointer disabled:opacity-60"
                      >
                        {actionBusy === 'demo-confirm' ? 'Simulando...' : 'Simular aprovação (teste)'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-4">
                  <span className="text-[11px] text-zinc-500">
                    Vence em {formatDateTimePtBr(activeAttempt.expiresAtIso)}
                  </span>
                  <button
                    type="button"
                    disabled={actionBusy !== 'none'}
                    onClick={handleCancelOrder}
                    className="text-xs font-medium text-zinc-400 hover:text-rose-300 transition-colors cursor-pointer"
                  >
                    {actionBusy === 'cancel' ? 'Cancelando...' : 'Cancelar cobrança'}
                  </button>
                </div>
              </div>
            )}

            {effectiveStatus === 'confirmed' && (
              <div className="animate-enter space-y-5 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] p-6 sm:p-8 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-500/15">
                  <CheckCircle2 className="h-7 w-7 text-emerald-400" />
                </div>
                <div>
                  <h2 className="font-display-heading text-3xl font-bold text-white">
                    {order.itemType === 'course' ? 'Compra concluída' : 'Inscrição confirmada'}
                  </h2>
                  <p className="mt-2 text-sm text-zinc-300 max-w-md mx-auto">
                    {order.itemType === 'course'
                      ? order.accessDetails || 'Seu pedido foi registrado e o acesso ao curso está liberado conforme configuração.'
                      : 'Sua vaga no torneio foi confirmada com sucesso. Fique atento ao Discord oficial para o check-in.'}
                  </p>
                </div>
                {order.receiptReference && (
                  <div className="inline-block rounded-lg border border-white/10 bg-black/40 px-4 py-2 text-xs text-zinc-300">
                    Referência: <span className="font-mono text-white">{order.receiptReference}</span>
                  </div>
                )}
                {pixMode === 'demo' && (
                  <p className="text-xs text-amber-200/90">
                    Registro confirmado em modo demonstração (nenhum pagamento real processado).
                  </p>
                )}
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={onBack}
                    className="btn-primary-violet rounded-lg px-6 py-2.5 text-sm font-semibold text-white cursor-pointer"
                  >
                    Voltar para a página inicial
                  </button>
                </div>
              </div>
            )}

            {(effectiveStatus === 'expired' || effectiveStatus === 'cancelled') && (
              <div className="space-y-5 rounded-xl border border-rose-500/25 bg-rose-500/[0.05] p-6 sm:p-8 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-rose-400/35 bg-rose-500/12">
                  <XCircle className="h-7 w-7 text-rose-400" />
                </div>
                <div>
                  <h2 className="font-display-heading text-3xl font-bold text-white">
                    {effectiveStatus === 'expired'
                      ? 'Pagamento expirado. Gere um novo Pix para continuar'
                      : 'Pagamento cancelado'}
                  </h2>
                  <p className="mt-2 text-sm text-zinc-300 max-w-md mx-auto">
                    {order.itemType === 'tournament'
                      ? 'A tentativa anterior foi encerrada e a vaga reservada foi liberada. Ao gerar um novo Pix, a disponibilidade será verificada novamente.'
                      : 'A cobrança anterior foi encerrada e não pode ser reutilizada. Gere um novo Pix para iniciar um novo prazo de 10 minutos.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={actionBusy !== 'none'}
                  onClick={handleGenerateNewPix}
                  className="btn-primary-violet inline-flex items-center justify-center gap-2 rounded-lg px-6 py-3 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
                >
                  {actionBusy === 'new-pix' ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Verificando disponibilidade...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-4 w-4" />
                      Gerar novo Pix
                    </>
                  )}
                </button>
              </div>
            )}

            {effectiveStatus === 'in_review' && (
              <div className="space-y-4 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-6 sm:p-8 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-amber-400/40 bg-amber-500/15">
                  <ShieldAlert className="h-7 w-7 text-amber-300" />
                </div>
                <h2 className="font-display-heading text-3xl font-bold text-white">
                  Pagamento em análise
                </h2>
                <p className="text-sm text-zinc-300 max-w-md mx-auto">
                  Recebemos seu aviso do pedido <span className="font-mono text-white">{order.id}</span> e enviamos uma notificação ao Discord oficial do SAGAZ (<span className="font-mono text-violet-300">qyvoryn</span>). Assim que o Pix for conferido, o status será atualizado automaticamente aqui.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
