import { AlertCircle, ArrowRight, Loader2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatBrl } from '../shared/pix';
import type { Course, ItemType, Order, PublicUser, TournamentWithAvailability } from '../shared/types';

interface CheckoutModalProps {
  target:
    | { type: 'course'; item: Course }
    | { type: 'tournament'; item: TournamentWithAvailability }
    | null;
  pixMode: 'demo' | 'live';
  authToken?: string | null;
  authUser?: PublicUser | null;
  onClose: () => void;
  onOrderCreated: (order: Order, serverNowIso: string) => void;
}

export function CheckoutModal({
  target,
  pixMode,
  authToken,
  authUser,
  onClose,
  onOrderCreated,
}: CheckoutModalProps) {
  const [buyerName, setBuyerName] = useState('');
  const [buyerDiscord, setBuyerDiscord] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const requestIdRef = useRef<string>('');

  useEffect(() => {
    if (target) {
      // Fresh idempotency key per modal open prevents duplicate orders on double clicks
      requestIdRef.current = `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      if (authUser) {
        setBuyerName((prev) => prev || authUser.name);
        setBuyerDiscord((prev) => prev || authUser.discord);
        setBuyerEmail((prev) => prev || authUser.email || '');
      }
      setError('');
      setSubmitting(false);
    }
  }, [target, authUser]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, submitting, onClose]);

  if (!target) return null;

  const amountCents =
    target.type === 'course' ? target.item.priceCents : target.item.registrationFeeCents;
  const itemType: ItemType = target.type;
  const itemId = target.item.id;
  const title = target.item.title;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const cleanName = buyerName.trim();
    const cleanDiscord = buyerDiscord.trim().replace(/^@/, '');

    if (cleanName.length < 2) {
      setError('Informe seu nome para identificar o pedido.');
      return;
    }
    if (cleanDiscord.length < 2 || /\s/.test(cleanDiscord)) {
      setError('Informe seu nome de usuário do Discord sem espaços (ex.: exemplo123).');
      return;
    }

    setError('');
    setSubmitting(true);

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          itemType,
          itemId,
          buyerName: cleanName,
          buyerDiscord: cleanDiscord,
          buyerEmail: buyerEmail.trim() || undefined,
          clientRequestId: requestIdRef.current,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Não foi possível iniciar o pedido.');
        setSubmitting(false);
        return;
      }
      onOrderCreated(data.order, data.serverNowIso);
    } catch {
      setError('Falha de conexão com o servidor. Tente novamente.');
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="animate-modal relative w-full max-w-lg rounded-2xl border border-white/10 bg-[#0E0E14] p-6 sm:p-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          aria-label="Fechar checkout"
          className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 text-zinc-300 hover:bg-white/5 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="text-xs text-violet-300 font-medium">
          {target.type === 'course' ? 'Inscrição no curso' : 'Reserva de vaga'}
          <span className="text-zinc-500 mx-2">·</span>
          <span>Pagamento via Pix</span>
        </div>

        <h2
          id="checkout-modal-title"
          className="mt-1 font-display-heading text-3xl font-bold tracking-wide text-white"
        >
          {title}
        </h2>

        <div className="mt-4 flex items-center justify-between border-y border-white/8 py-3">
          <span className="text-sm text-zinc-400">Valor total</span>
          <span className="font-mono text-xl font-semibold tabular-nums text-white">
            {amountCents === 0 ? 'Gratuito' : formatBrl(amountCents)}
          </span>
        </div>

        {pixMode === 'demo' && amountCents > 0 && (
          <div className="mt-4 rounded-lg border border-amber-500/25 bg-amber-500/8 px-3.5 py-2.5 text-xs leading-relaxed text-amber-200">
            Modo demonstração: o gateway Pix real ainda não está configurado. Nenhuma cobrança bancária real será feita.
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="buyer-name" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Nome completo
            </label>
            <input
              id="buyer-name"
              type="text"
              required
              autoComplete="name"
              value={buyerName}
              onChange={(e) => setBuyerName(e.target.value)}
              placeholder="Seu nome"
              className="w-full rounded-lg border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="buyer-discord" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Usuário do Discord
            </label>
            <input
              id="buyer-discord"
              type="text"
              required
              value={buyerDiscord}
              onChange={(e) => setBuyerDiscord(e.target.value)}
              placeholder="ex.: exemplo123"
              className="w-full rounded-lg border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-zinc-500">
              Usado para identificar seu pedido e confirmar sua vaga ou acesso.
            </p>
          </div>

          <div>
            <label htmlFor="buyer-email" className="block text-xs font-medium text-zinc-300 mb-1.5">
              E-mail (opcional)
            </label>
            <input
              id="buyer-email"
              type="email"
              autoComplete="email"
              value={buyerEmail}
              onChange={(e) => setBuyerEmail(e.target.value)}
              placeholder="voce@exemplo.com"
              className="w-full rounded-lg border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary-violet mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {amountCents === 0 ? 'Confirmando inscrição...' : 'Gerando Pix...'}
              </>
            ) : (
              <>
                {amountCents === 0 ? 'Confirmar inscrição gratuita' : 'Gerar código Pix (10 min)'}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>

          {target.type === 'tournament' && amountCents > 0 && (
            <p className="text-center text-[11px] text-zinc-400">
              Sua vaga ficará reservada por 10 minutos enquanto você conclui o Pix.
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
