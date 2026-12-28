import { ArrowRight, BookOpen, Calendar, CheckCircle2, Trophy, X } from 'lucide-react';
import { useEffect } from 'react';
import { formatBrl } from '../shared/pix';
import { TOURNAMENT_STATUS_LABELS } from '../shared/rules';
import type { Course, TournamentWithAvailability } from '../shared/types';
import { SafeImage } from './SafeImage';

interface CourseDetailModalProps {
  course: Course | null;
  onClose: () => void;
  onBuy: (course: Course) => void;
}

export function CourseDetailModal({ course, onClose, onBuy }: CourseDetailModalProps) {
  useEffect(() => {
    if (!course) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [course, onClose]);

  if (!course) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="course-modal-title"
      onClick={onClose}
    >
      <div
        className="animate-modal relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/10 bg-[#0E0E14] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar detalhes do curso"
          className="absolute top-4 right-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-black/60 text-zinc-200 backdrop-blur-md hover:bg-black/80 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="course-detail-media relative h-56 sm:h-64 w-full overflow-hidden">
          <SafeImage
            src={course.coverUrl}
            alt={course.title}
            fallbackTitle={course.title}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0E0E14] via-[#0E0E14]/45 to-transparent" />
          <div className="absolute bottom-4 left-6 right-6">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
              <span>{course.difficulty}</span>
              <span aria-hidden="true">·</span>
              <span>{course.durationLabel}</span>
            </div>
            <h2
              id="course-modal-title"
              className="mt-1 font-display-heading text-3xl sm:text-4xl font-bold tracking-wide text-white"
            >
              {course.title}
            </h2>
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          <p className="text-sm sm:text-base leading-relaxed text-zinc-300">
            {course.fullDescription}
          </p>

          <div className="border-t border-white/8 pt-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white mb-4">
              <BookOpen className="h-4 w-4 text-violet-400" aria-hidden="true" />
              Conteúdo programático
            </h3>
            <ul className="space-y-2.5">
              {course.syllabus.map((item, idx) => (
                <li key={`${idx}-${item}`} className="flex items-start gap-3 text-sm text-zinc-300">
                  <CheckCircle2 className="h-4 w-4 text-violet-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-white/8 bg-white/[0.02] p-4 text-xs leading-relaxed text-zinc-400">
            <span className="font-semibold text-zinc-200">Acesso após pagamento: </span>
            {course.accessInstructions}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-white/8 pt-5">
            <div>
              <div className="text-xs text-zinc-400">Investimento único via Pix</div>
              <div className="font-mono text-2xl font-semibold tabular-nums text-white">
                {formatBrl(course.priceCents)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onBuy(course)}
              className="btn-primary-violet inline-flex items-center justify-center gap-2 rounded-lg px-6 py-3 text-sm font-semibold text-white cursor-pointer"
            >
              Escolher plano
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface TournamentDetailModalProps {
  tournament: TournamentWithAvailability | null;
  serverOffsetMs: number;
  onClose: () => void;
  onRegister: (tournament: TournamentWithAvailability) => void;
}

export function TournamentDetailModal({
  tournament,
  onClose,
  onRegister,
}: TournamentDetailModalProps) {
  useEffect(() => {
    if (!tournament) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tournament, onClose]);

  if (!tournament) return null;

  const canRegister =
    tournament.displayStatus === 'abertas' || tournament.displayStatus === 'ultimas_vagas';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tournament-modal-title"
      onClick={onClose}
    >
      <div
        className="animate-modal relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/10 bg-[#0E0E14] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar detalhes do torneio"
          className="absolute top-4 right-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-black/60 text-zinc-200 backdrop-blur-md hover:bg-black/80 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="relative h-56 sm:h-64 w-full overflow-hidden">
          <SafeImage
            src={tournament.coverUrl}
            alt={tournament.title}
            fallbackTitle={tournament.title}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0E0E14] via-[#0E0E14]/50 to-transparent" />
          <div className="absolute bottom-4 left-6 right-6">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
              <span>{TOURNAMENT_STATUS_LABELS[tournament.displayStatus]}</span>
            </div>
            <h2
              id="tournament-modal-title"
              className="mt-1 font-display-heading text-3xl sm:text-4xl font-bold tracking-wide text-white"
            >
              {tournament.title}
            </h2>
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          <p className="text-sm sm:text-base leading-relaxed text-zinc-300">
            {tournament.description}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-y border-white/8 py-4 text-sm">
            <div>
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Trophy className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
                Premiação
              </div>
              <div className="mt-1 font-semibold text-white">{tournament.prizePool}</div>
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Calendar className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
                Inscrição
              </div>
              <div className="mt-1 font-mono font-semibold tabular-nums text-white">
                {tournament.registrationFeeCents === 0
                  ? 'Gratuita'
                  : formatBrl(tournament.registrationFeeCents)}
              </div>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-white mb-3">Regulamento</h3>
            <ul className="space-y-2">
              {tournament.rules.map((rule, idx) => (
                <li key={`${idx}-${rule}`} className="flex items-start gap-2.5 text-sm text-zinc-300">
                  <span className="font-mono text-xs text-violet-400 mt-0.5 tabular-nums">
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-white/8 pt-5">
            <div className="text-xs text-zinc-400">
              A vaga fica reservada por 10 minutos enquanto o Pix está pendente.
            </div>
            <button
              type="button"
              disabled={!canRegister}
              onClick={() => onRegister(tournament)}
              className={`inline-flex items-center justify-center gap-2 rounded-lg px-6 py-3 text-sm font-semibold whitespace-nowrap ${
                canRegister
                  ? 'btn-primary-violet text-white cursor-pointer'
                  : 'bg-white/8 text-zinc-400 cursor-not-allowed'
              }`}
            >
              {canRegister ? 'Solicitar vaga' : TOURNAMENT_STATUS_LABELS[tournament.displayStatus]}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
