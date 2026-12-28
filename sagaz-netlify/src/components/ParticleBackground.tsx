import { useEffect, useRef } from 'react';

interface Particle {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  pulsePhase: number;
  pulseSpeed: number;
  hue: 'violet' | 'bright' | 'white';
}

export function ParticleBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const speedScale = prefersReduced ? 0.55 : 1;

    let rafId = 0;
    let width = 0;
    let height = 0;
    const pointer = { x: -9999, y: -9999, active: false };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const onPointerMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    };

    const onPointerLeave = () => {
      pointer.active = false;
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave);

    const count = Math.min(62, Math.max(26, Math.floor(window.innerWidth / 24)));
    const particles: Particle[] = Array.from({ length: count }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: idx % 5 === 0 ? 1.8 + Math.random() * 1.3 : 1.0 + Math.random() * 1.4,
      vx: (Math.random() - 0.5) * 0.42 * speedScale,
      vy: (-0.22 - Math.random() * 0.36) * speedScale,
      alpha: 0.25 + Math.random() * 0.45,
      pulsePhase: Math.random() * Math.PI * 2,
      pulseSpeed: (0.02 + Math.random() * 0.025) * speedScale,
      hue: idx % 4 === 0 ? 'bright' : idx % 2 === 0 ? 'violet' : 'white',
    }));

    let lastFrame = 0;
    const render = (now: number) => {
      if (now - lastFrame >= 24) {
        lastFrame = now;
        ctx.clearRect(0, 0, width, height);

        for (const p of particles) {
          p.pulsePhase += p.pulseSpeed;
          const twinkle = 0.72 + Math.sin(p.pulsePhase) * 0.28;

          // Subtle gentle magnetic drift near cursor on desktop
          if (pointer.active) {
            const dx = p.x - pointer.x;
            const dy = p.y - pointer.y;
            const d = Math.hypot(dx, dy);
            if (d > 4 && d < 140) {
              const force = (1 - d / 140) * 0.22;
              p.x += (dx / d) * force;
              p.y += (dy / d) * force;
            }
          }

          p.x += p.vx;
          p.y += p.vy;

          if (p.y < -14) {
            p.y = height + 14;
            p.x = Math.random() * width;
          }
          if (p.x < -14) p.x = width + 14;
          if (p.x > width + 14) p.x = -14;

          const currentAlpha = p.alpha * twinkle;

          if (p.hue === 'bright') {
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r * 3.1, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(168, 85, 247, ${currentAlpha * 0.16})`;
            ctx.fill();
          }

          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fillStyle =
            p.hue === 'bright'
              ? `rgba(192, 132, 252, ${currentAlpha})`
              : p.hue === 'violet'
              ? `rgba(139, 92, 246, ${currentAlpha * 0.9})`
              : `rgba(228, 228, 231, ${currentAlpha * 0.45})`;
          ctx.fill();
        }

        // Crisp electric violet constellation lines between nearby violet motes
        for (let i = 0; i < particles.length; i += 1) {
          const a = particles[i];
          if (a.hue === 'white') continue;
          for (let j = i + 1; j < particles.length; j += 1) {
            const b = particles[j];
            if (b.hue === 'white') continue;
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 145) {
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.strokeStyle = `rgba(168, 85, 247, ${(1 - dist / 145) * 0.18})`;
              ctx.lineWidth = 0.8;
              ctx.stroke();
            }
          }
        }
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 opacity-90"
    />
  );
}
