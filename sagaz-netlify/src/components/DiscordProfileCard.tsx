import { Check, Copy, ExternalLink, MessageSquare } from 'lucide-react';
import { useState } from 'react';
import { AnimatedShield } from './AnimatedShield';
import { sanitizeSafeUrl } from '../shared/pix';
import type { DiscordSettings } from '../shared/types';

interface DiscordProfileCardProps {
  discord: DiscordSettings;
  variant?: 'compact' | 'full';
}

export function DiscordProfileCard({ discord, variant = 'compact' }: DiscordProfileCardProps) {
  const [copied, setCopied] = useState(false);
  const safeInvite = sanitizeSafeUrl(discord.serverInviteUrl);
  const discordProfileUrl = discord.ownerUserId
    ? `https://discord.com/users/${encodeURIComponent(discord.ownerUserId)}`
    : 'https://discord.com/app';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(discord.username);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = discord.username;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <div
      className={`glass-surface card-interactive rounded-2xl p-6 sm:p-8 ${
        variant === 'full' ? 'max-w-3xl mx-auto' : ''
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-6">
        <AnimatedShield
          photoUrl={discord.avatarUrl}
          displayName={discord.username}
          variant="avatar"
        />

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
            <span className="inline-flex items-center gap-1.5 font-medium text-violet-300">
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              Discord oficial
            </span>
            <span aria-hidden="true">·</span>
            <span>{discord.serverName || 'Comunidade SAGAZ'}</span>
          </div>

          <h3 className="font-display-heading text-3xl font-bold tracking-wide text-white leading-none">
            {discord.username}
          </h3>

          <p className="text-sm text-zinc-400">
            {discord.showOnlineStatus && discord.ownerUserId
              ? discord.statusText || 'Perfil conectado à comunidade oficial.'
              : 'Status ao vivo disponível assim que o ID do usuário for configurado no painel.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/12 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-zinc-100 transition-colors hover:border-violet-400/50 hover:bg-violet-500/10 cursor-pointer whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                Copiado
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 text-zinc-300" aria-hidden="true" />
                Copiar {discord.username}
              </>
            )}
          </button>

          <a
            href={safeInvite || discordProfileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary-violet inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white whitespace-nowrap"
          >
            Acessar Discord
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </div>

      {variant === 'full' && (
        <div className="mt-6 border-t border-white/8 pt-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <div className="text-xs text-zinc-400">Convite oficial do servidor</div>
            <div className="mt-1 font-medium text-zinc-100 truncate">
              {safeInvite ? (
                <a
                  href={safeInvite}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-violet-300 underline decoration-violet-500/40 hover:text-violet-200"
                >
                  {safeInvite}
                </a>
              ) : (
                <span className="text-zinc-400">Aguardando configuração do link oficial</span>
              )}
            </div>
          </div>

          <div>
            <div className="text-xs text-zinc-400">ID do usuário (destinatário do bot)</div>
            <div className="mt-1 font-mono text-xs tabular-nums text-zinc-300">
              {discord.ownerUserId || 'Aguardando configuração no painel'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
