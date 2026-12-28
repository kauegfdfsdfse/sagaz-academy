import { useEffect, useState } from 'react';
import { formatLongCountdownMs } from '../shared/pix';

interface CountdownClockProps {
  targetIso: string;
  serverOffsetMs?: number;
  compact?: boolean;
}

export function CountdownClock({ targetIso, serverOffsetMs = 0, compact = false }: CountdownClockProps) {
  const [nowMs, setNowMs] = useState(() => Date.now() + serverOffsetMs);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now() + serverOffsetMs);
    }, 1000);
    return () => window.clearInterval(id);
  }, [serverOffsetMs]);

  const targetMs = new Date(targetIso).getTime();
  const remaining = Number.isNaN(targetMs) ? 0 : Math.max(0, targetMs - nowMs);
  const { days, hours, minutes, seconds, expired } = formatLongCountdownMs(remaining);

  if (expired) {
    return (
      <span className="font-mono text-xs tabular-nums text-zinc-400">
        Evento iniciado ou encerrado
      </span>
    );
  }

  if (compact) {
    return (
      <span className="font-mono text-xs tabular-nums text-zinc-200">
        {days > 0 ? `${days}d ` : ''}
        {String(hours).padStart(2, '0')}h {String(minutes).padStart(2, '0')}m{' '}
        {String(seconds).padStart(2, '0')}s
      </span>
    );
  }

  const units = [
    { label: 'dias', value: days },
    { label: 'horas', value: hours },
    { label: 'min', value: minutes },
    { label: 'seg', value: seconds },
  ];

  return (
    <div className="grid grid-cols-4 gap-2" aria-label="Contagem regressiva para o torneio">
      {units.map((u) => (
        <div
          key={u.label}
          className="rounded-lg border border-white/8 bg-white/[0.03] px-2 py-2 text-center"
        >
          <div className="font-mono text-lg font-semibold tabular-nums text-white leading-tight">
            {String(u.value).padStart(2, '0')}
          </div>
          <div className="text-[11px] text-zinc-400">{u.label}</div>
        </div>
      ))}
    </div>
  );
}
