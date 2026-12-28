import { AlertCircle, ArrowLeft, Loader2, Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SagazLogo } from './SagazLogo';

interface AdminLoginProps {
  onSuccess: (token: string, username: string) => void;
  onBackToSite: () => void;
}

export function AdminLogin({ onSuccess, onBackToSite }: AdminLoginProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [needsBootstrap, setNeedsBootstrap] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/auth-status', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setNeedsBootstrap(Boolean(data.needsBootstrap));
      })
      .catch(() => {
        if (active) setNeedsBootstrap(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (needsBootstrap && password !== confirmPassword) {
      setError('As senhas não conferem.');
      return;
    }

    setSubmitting(true);
    const endpoint = needsBootstrap ? '/api/admin/bootstrap' : '/api/admin/login';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.needsBootstrap) {
          setNeedsBootstrap(true);
        }
        setError(data.error || 'Falha na autenticação.');
        setSubmitting(false);
        return;
      }
      onSuccess(data.token, data.username);
    } catch {
      setError('Falha de conexão com o servidor.');
      setSubmitting(false);
    }
  };

  return (
    <div className="relative z-10 flex min-h-screen items-center justify-center px-4 py-12">
      <div className="animate-enter w-full max-w-md glass-surface rounded-2xl p-8 shadow-2xl">
        <div className="flex flex-col items-center text-center mb-8">
          <SagazLogo />
          <div className="mt-4 inline-flex items-center gap-1.5 text-xs text-zinc-400">
            <Lock className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
            <span>
              {needsBootstrap
                ? 'Configuração inicial do acesso administrativo'
                : 'Área administrativa restrita'}
            </span>
          </div>
        </div>

        {needsBootstrap === null ? (
          <div className="py-10 text-center">
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-violet-400" />
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {needsBootstrap && (
              <p className="rounded-lg border border-violet-500/25 bg-violet-500/10 p-3 text-xs leading-relaxed text-violet-200">
                Primeiro acesso detectado: defina sua senha administrativa agora. Ela será armazenada com hash seguro no servidor e nunca ficará exposta no código.
              </p>
            )}

            <div>
              <label htmlFor="admin-user" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Usuário
              </label>
              <input
                id="admin-user"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Digite seu usuário"
                className="w-full rounded-lg border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="admin-pass" className="block text-xs font-medium text-zinc-300 mb-1.5">
                {needsBootstrap ? 'Definir senha administrativa' : 'Senha'}
              </label>
              <input
                id="admin-pass"
                type="password"
                autoComplete={needsBootstrap ? 'new-password' : 'current-password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none"
              />
            </div>

            {needsBootstrap && (
              <div>
                <label htmlFor="admin-pass-confirm" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Confirmar senha
                </label>
                <input
                  id="admin-pass-confirm"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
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
              className="btn-primary-violet inline-flex w-full items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Validando...
                </>
              ) : needsBootstrap ? (
                'Salvar senha e entrar'
              ) : (
                'Entrar'
              )}
            </button>
          </form>
        )}

        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={onBackToSite}
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Voltar ao site público
          </button>
        </div>
      </div>
    </div>
  );
}
