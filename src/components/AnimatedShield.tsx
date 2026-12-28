import { type MouseEvent, useRef } from 'react';
import { SafeImage } from './SafeImage';

interface AnimatedShieldProps {
  photoUrl: string;
  displayName: string;
  subtitleLine?: string;
  discordHandle?: string;
  variant?: 'hero' | 'medallion' | 'avatar';
  className?: string;
}

export function AnimatedShield({
  photoUrl,
  displayName,
  subtitleLine,
  discordHandle,
  variant = 'hero',
  className = '',
}: AnimatedShieldProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    const tiltFactor = variant === 'avatar' ? 9 : 8;
    el.style.setProperty('--shield-rx', `${(-ny * (tiltFactor - 1)).toFixed(2)}deg`);
    el.style.setProperty('--shield-ry', `${(nx * tiltFactor).toFixed(2)}deg`);
  };

  const handleMouseLeave = () => {
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty('--shield-rx', '0deg');
    el.style.setProperty('--shield-ry', '0deg');
  };

  if (variant === 'avatar') {
    return (
      <div
        ref={cardRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className={`shield-card-gleam relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-violet-500/40 bg-[#07070A] flex items-center justify-center ${className}`}
      >
        <div
          aria-hidden="true"
          className="aura-breathe pointer-events-none absolute inset-1 rounded-full bg-violet-600/45 blur-[18px]"
        />
        <div className="shield-parallax mix-blend-lighten relative z-10 h-full w-full">
          <div className="emblem-float h-full w-full">
            <SafeImage
              src={photoUrl}
              alt={`Emblema oficial de ${displayName}`}
              fallbackTitle={displayName}
              className="h-full w-full object-cover object-center"
            />
          </div>
        </div>
        <div
          aria-hidden="true"
          className="emblem-ring-spin mix-blend-screen pointer-events-none absolute z-20 h-[66px] w-[66px] rounded-full border border-violet-400/45 border-dashed"
        >
          <span className="absolute -top-0.5 left-1/2 -translate-x-1/2 h-1.5 w-1.5 rounded-full bg-violet-200 shadow-[0_0_8px_rgba(196,181,253,1)]" />
        </div>
      </div>
    );
  }

  if (variant === 'medallion') {
    return (
      <div
        ref={cardRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className={`shield-card-gleam relative h-24 w-24 sm:h-32 sm:w-32 md:h-36 md:w-36 shrink-0 overflow-hidden rounded-2xl border border-violet-500/35 bg-[#07070A] flex items-center justify-center ${className}`}
      >
        <div
          aria-hidden="true"
          className="aura-breathe pointer-events-none absolute inset-2 rounded-full bg-violet-600/45 blur-[28px]"
        />
        <div className="shield-parallax mix-blend-lighten relative z-10 h-full w-full">
          <div className="emblem-float h-full w-full">
            <SafeImage
              src={photoUrl}
              alt={`Emblema oficial de ${displayName}`}
              fallbackTitle={displayName}
              className="h-full w-full object-cover object-center"
            />
          </div>
        </div>
        <div
          aria-hidden="true"
          className="emblem-ring-spin mix-blend-screen pointer-events-none absolute z-20 h-[82%] w-[82%] rounded-full border border-violet-400/40 border-dashed"
        >
          <span className="absolute -top-1 left-1/2 -translate-x-1/2 h-2 w-2 rounded-full bg-violet-200 shadow-[0_0_12px_rgba(196,181,253,1)]" />
        </div>
        <div
          aria-hidden="true"
          className="emblem-ring-spin-reverse mix-blend-screen pointer-events-none absolute z-20 h-[62%] w-[62%] rounded-full border border-violet-300/25"
        >
          <span className="absolute top-1/2 -right-0.5 -translate-y-1/2 h-1.5 w-1.5 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.9)]" />
        </div>
        <span
          aria-hidden="true"
          className="violet-ember z-20 h-1 w-1 left-[24%]"
          style={{ animationDuration: '4.8s', animationDelay: '0s', ['--ember-drift' as string]: '10px' }}
        />
        <span
          aria-hidden="true"
          className="violet-ember z-20 h-1.5 w-1.5 left-[66%]"
          style={{ animationDuration: '5.4s', animationDelay: '1.1s', ['--ember-drift' as string]: '-10px' }}
        />
      </div>
    );
  }

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`shield-card-gleam relative h-full min-h-[380px] sm:min-h-[460px] overflow-hidden rounded-2xl border border-violet-500/35 bg-[#07070A] flex items-center justify-center shadow-[0_0_55px_-12px_rgba(139,92,246,0.45)] ${className}`}
    >
      {/* Breathing violet aura halo behind the titanium crest */}
      <div
        aria-hidden="true"
        className="aura-breathe pointer-events-none absolute inset-6 rounded-full bg-violet-600/45 blur-[64px]"
      />

      {/* Floating & 3D-tilting shield crest blended directly onto the glowing backdrop */}
      <div className="shield-parallax mix-blend-lighten relative z-10 h-full w-full">
        <div className="emblem-float h-full w-full">
          <SafeImage
            src={photoUrl}
            alt={`Emblema oficial do Pro Player ${displayName}`}
            fallbackTitle={displayName}
            className="h-full w-full object-cover object-center"
          />
        </div>
      </div>

      {/* Counter-rotating orbital rings & energy nodes rendered cleanly in screen blend */}
      <div
        aria-hidden="true"
        className="emblem-ring-spin mix-blend-screen pointer-events-none absolute z-20 h-[330px] w-[330px] rounded-full border border-violet-400/40 border-dashed"
      >
        <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 h-3 w-3 rounded-full bg-violet-200 shadow-[0_0_16px_rgba(196,181,253,1)]" />
        <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 h-2.5 w-2.5 rounded-full bg-purple-400 shadow-[0_0_12px_rgba(168,85,247,0.95)]" />
      </div>
      <div
        aria-hidden="true"
        className="emblem-ring-spin-reverse mix-blend-screen pointer-events-none absolute z-20 h-[256px] w-[256px] rounded-full border border-violet-300/25"
      >
        <span className="absolute top-1/2 -right-1 -translate-y-1/2 h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.95)]" />
      </div>

      {/* Rising violet embers */}
      <span
        aria-hidden="true"
        className="violet-ember z-20 h-1.5 w-1.5 left-[18%]"
        style={{ animationDuration: '5.6s', animationDelay: '0s', ['--ember-drift' as string]: '18px' }}
      />
      <span
        aria-hidden="true"
        className="violet-ember z-20 h-1.5 w-1.5 left-[36%]"
        style={{ animationDuration: '7.1s', animationDelay: '1.2s', ['--ember-drift' as string]: '-16px' }}
      />
      <span
        aria-hidden="true"
        className="violet-ember z-20 h-2 w-2 left-[54%]"
        style={{ animationDuration: '6.0s', animationDelay: '0.6s', ['--ember-drift' as string]: '14px' }}
      />
      <span
        aria-hidden="true"
        className="violet-ember z-20 h-1.5 w-1.5 left-[72%]"
        style={{ animationDuration: '6.6s', animationDelay: '2.0s', ['--ember-drift' as string]: '-12px' }}
      />
      <span
        aria-hidden="true"
        className="violet-ember z-20 h-1.5 w-1.5 left-[84%]"
        style={{ animationDuration: '5.4s', animationDelay: '0.9s', ['--ember-drift' as string]: '10px' }}
      />

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#07070A] via-transparent to-transparent opacity-85 z-20" />
      <div className="absolute bottom-5 left-5 right-5 z-30 flex items-end justify-between gap-4">
        <div>
          <div className="font-display-heading text-2xl font-bold tracking-wider text-white leading-none">
            {displayName}
          </div>
          {discordHandle ? (
            <div className="mt-1 text-xs text-zinc-300">
              Discord · <span className="font-mono text-violet-300">{discordHandle}</span>
            </div>
          ) : subtitleLine ? (
            <div className="mt-1 text-xs text-zinc-300">{subtitleLine}</div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
