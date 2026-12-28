import {
  AlertCircle,
  ArrowRight,
  Clock,
  Loader2,
  LogOut,
  ShoppingBag,
  User as UserIcon,
  UserPlus,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { formatBrl, formatDateTimePtBr } from '../shared/pix';
import { ORDER_STATUS_LABELS } from '../shared/rules';
import type { Order, PublicUser } from '../shared/types';
import type { PublicPageRoute } from './Navbar';

interface AccountPageProps {
  authToken: string | null;
  authUser: PublicUser | null;
  onAuthSuccess: (token: string, user: PublicUser) => void;
  onLogout: () => void;
  onNavigatePublic: (route: PublicPageRoute) => void;
  onOpenCheckout: (orderId: string) => void;
  onOpenAdmin: () => void;
}

export function AccountPage({
  authToken,
  authUser,
  onAuthSuccess,
  onLogout,
  onNavigatePublic,
  onOpenCheckout,
  onOpenAdmin,
}: AccountPageProps) {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [discord, setDiscord] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [orders, setOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const loadMyAccount = useCallback(async () => {
    if (!authToken || !authUser || authUser.role !== 'customer') return;
    setLoadingOrders(true);
    try {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${authToken}` },
        cache: 'no-store',
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { orders?: Order[] };
      setOrders(Array.isArray(data.orders) ? data.orders : []);
    } finally {
      setLoadingOrders(false);
    }
  }, [authToken, authUser, onLogout]);

  useEffect(() => {
    loadMyAccount();
  }, [loadMyAccount]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (mode === 'register') {
      if (password !== confirmPassword) {
        setError('As senhas não conferem.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name.trim(),
            username: username.trim(),
            discord: discord.trim().replace(/^@/, ''),
            email: email.trim() || undefined,
            password,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'Não foi possível criar sua conta.');
          setSubmitting(false);
          return;
        }
        onAuthSuccess(data.token, data.user);
      } catch {
        setError('Falha de conexão com o servidor.');
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.needsBootstrap) {
          onOpenAdmin();
          return;
        }
        setError(data.error || 'Usuário ou senha inválidos.');
        setSubmitting(false);
        return;
      }
      onAuthSuccess(data.token, data.user);
      if (data.user?.role === 'admin') {
        onOpenAdmin();
      }
    } catch {
      setError('Falha de conexão com o servidor.');
      setSubmitting(false);
    }
  };

  // Logged-in view
  if (authUser && authToken) {
    return (
      <section className="relative z-10 mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 pt-28 pb-20 space-y-8">
        <div className="glass-surface rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-violet-600/20 border border-violet-500/35 text-violet-300">
              <UserIcon className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-violet-300">
                {authUser.role === 'admin' ? 'Conta administrativa' : 'Conta do jogador'}
              </p>
              <h1 className="font-display-heading text-3xl font-bold tracking-wide text-white leading-none mt-1">
                {authUser.name}
              </h1>
              <p className="mt-1 text-xs text-zinc-400 font-mono">
                @{authUser.username} · Discord: {authUser.discord}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {authUser.role === 'admin' && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="btn-primary-violet inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold text-white cursor-pointer"
              >
                Abrir painel admin
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.03] px-4 py-2.5 text-xs font-semibold text-zinc-200 hover:bg-white/[0.07] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sair
            </button>
          </div>
        </div>

        {authUser.role === 'customer' && (
          <div className="glass-surface rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/8 px-6 py-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <ShoppingBag className="h-4 w-4 text-violet-400" aria-hidden="true" />
                Meus pedidos
              </div>
              <button
                type="button"
                onClick={loadMyAccount}
                className="text-xs text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                Atualizar
              </button>
            </div>

            {loadingOrders ? (
              <div className="p-10 text-center">
                <Loader2 className="mx-auto h-6 w-6 animate-spin text-violet-400" />
              </div>
            ) : orders.length === 0 ? (
              <div className="p-8 text-center space-y-4">
                <p className="text-sm text-zinc-400">
                  Você ainda não fez nenhum pedido vinculado à sua conta.
                </p>
                <div className="flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigatePublic('cursos')}
                    className="btn-primary-violet rounded-lg px-4 py-2.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    Ver cursos
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigatePublic('torneios')}
                    className="rounded-lg border border-white/12 px-4 py-2.5 text-xs font-semibold text-zinc-200 hover:bg-white/5 cursor-pointer"
                  >
                    Ver torneios
                  </button>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-white/6">
                {orders.map((order) => (
                  <div
                    key={order.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-6 py-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono text-white">{order.id}</span>
                        <span className="text-zinc-600">·</span>
                        <span
                          className={
                            order.status === 'confirmed'
                              ? 'text-emerald-400 font-semibold'
                              : order.status === 'pending'
                              ? 'text-amber-300 font-semibold'
                              : 'text-zinc-400'
                          }
                        >
                          {ORDER_STATUS_LABELS[order.status]}
                        </span>
                        <span className="text-zinc-600">·</span>
                        <span className="font-mono tabular-nums text-zinc-400">
                          {formatDateTimePtBr(order.createdAtIso)}
                        </span>
                      </div>
                      <div className="mt-1 text-sm font-semibold text-white">
                        {order.itemTitle}
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      <span className="font-mono text-sm font-semibold tabular-nums text-white">
                        {order.amountCents === 0 ? 'Gratuita' : formatBrl(order.amountCents)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenCheckout(order.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/35 bg-violet-500/10 px-3 py-1.5 text-xs font-semibold text-violet-200 hover:bg-violet-500/20 cursor-pointer whitespace-nowrap"
                      >
                        {order.status === 'pending' && <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
                        {order.status === 'pending' ? 'Abrir Pix' : 'Detalhes'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="relative z-10 flex min-h-[calc(100vh-140px)] items-center justify-center px-4 pt-28 pb-20">
      <div className="animate-enter w-full max-w-md glass-surface rounded-2xl p-7 sm:p-8 shadow-2xl">
        <div className="text-center mb-6">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-violet-300">
            Área do jogador
          </p>
          <h1 className="mt-1 font-display-heading text-4xl font-bold uppercase tracking-wide text-white leading-none">
            {mode === 'register' ? 'Criar conta' : 'Entrar'}
          </h1>
          <p className="mt-2 text-xs text-zinc-400 leading-relaxed">
            {mode === 'register'
              ? 'Crie sua conta para acompanhar pedidos, agendamentos e reservas de vagas.'
              : 'Entre com seu usuário e senha para acessar sua conta.'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/40 p-1 border border-white/8 mb-6">
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-violet-600/30 text-white border border-violet-500/40'
                : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
          >
            Criar conta
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-violet-600/30 text-white border border-violet-500/40'
                : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
          >
            Já tenho conta
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'register' && (
            <div>
              <label htmlFor="acc-name" className="block text-xs font-medium text-zinc-300 mb-1">
                Nome completo
              </label>
              <input
                id="acc-name"
                type="text"
                required
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Seu nome"
                className="w-full rounded-lg border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="acc-username" className="block text-xs font-medium text-zinc-300 mb-1">
              Usuário
            </label>
            <input
              id="acc-username"
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="ex.: player_br"
              className="w-full rounded-lg border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none"
            />
          </div>

          {mode === 'register' && (
            <>
              <div>
                <label htmlFor="acc-discord" className="block text-xs font-medium text-zinc-300 mb-1">
                  Usuário do Discord
                </label>
                <input
                  id="acc-discord"
                  type="text"
                  required
                  value={discord}
                  onChange={(e) => setDiscord(e.target.value)}
                  placeholder="ex.: seu_discord"
                  className="w-full rounded-lg border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="acc-email" className="block text-xs font-medium text-zinc-300 mb-1">
                  E-mail (opcional)
                </label>
                <input
                  id="acc-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="voce@exemplo.com"
                  className="w-full rounded-lg border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label htmlFor="acc-pass" className="block text-xs font-medium text-zinc-300 mb-1">
              Senha
            </label>
            <input
              id="acc-pass"
              type="password"
              required
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 6 caracteres"
              className="w-full rounded-lg border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none"
            />
          </div>

          {mode === 'register' && (
            <div>
              <label htmlFor="acc-pass-confirm" className="block text-xs font-medium text-zinc-300 mb-1">
                Confirmar senha
              </label>
              <input
                id="acc-pass-confirm"
                type="password"
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repita a senha"
                className="w-full rounded-lg border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none"
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200"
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
                {mode === 'register' ? 'Criando conta...' : 'Entrando...'}
              </>
            ) : mode === 'register' ? (
              <>
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Criar conta
              </>
            ) : (
              <>
                Entrar
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>
        </form>
      </div>
    </section>
  );
}
