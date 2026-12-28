import {
  ArrowRight,
  Check,
  ExternalLink,
  MessageSquare,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { formatBrl, sanitizeSafeUrl } from '../shared/pix';
import { TOURNAMENT_STATUS_LABELS } from '../shared/rules';
import type { Course, PublicSitePayload, TournamentWithAvailability } from '../shared/types';
import { AnimatedShield } from './AnimatedShield';
import { DiscordProfileCard } from './DiscordProfileCard';
import type { PublicPageRoute } from './Navbar';
import { SafeImage } from './SafeImage';

function RevealSection({
  children,
  className = '',
  delayClass = '',
}: {
  children: ReactNode;
  className?: string;
  delayClass?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -30px 0px' },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`reveal-section ${visible ? 'is-visible' : ''} ${delayClass} ${className}`}
    >
      {children}
    </div>
  );
}

interface CourseCardProps {
  course: Course;
  onSelect: (course: Course) => void;
  onBuy: (course: Course) => void;
}

export function CourseCard({ course, onSelect, onBuy }: CourseCardProps) {
  const isPremium = course.id === 'crs-plano-avancado' || course.priceCents >= 10000;
  const isRecommended = !isPremium && (course.id === 'crs-plano-medio' || course.durationLabel.toLowerCase().includes('recomend'));

  const kickerLabel =
    course.durationLabel || (isPremium ? 'Experiência premium' : isRecommended ? 'Recomendado' : 'Plano de entrada');

  const kickerClass = isPremium
    ? 'text-violet-300'
    : isRecommended
    ? 'text-purple-300'
    : 'text-zinc-400';

  return (
    <article
      className={`${
        isPremium
          ? 'card-premium-violet light-sweep'
          : isRecommended
          ? 'glass-surface border-violet-500/35'
          : 'glass-surface'
      } course-card-fx flex h-full flex-col rounded-2xl p-6 sm:p-7`}
    >
      <div className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${kickerClass}`}>
        {kickerLabel}
      </div>

      <h3 className="mt-2 font-display-heading text-3xl font-bold uppercase tracking-wide text-white leading-none">
        {course.title}
      </h3>

      <div className="mt-3 font-mono text-3xl sm:text-[2.1rem] font-bold tabular-nums text-white leading-none">
        {formatBrl(course.priceCents)}
      </div>

      <p className="mt-2 text-xs text-zinc-400">
        Pagamento único · Somente Pix
      </p>

      <div className="my-5 h-px w-full bg-white/8" />

      <p className="text-sm leading-relaxed text-zinc-300">
        {course.shortDescription}
      </p>

      <ul className="mt-5 flex-1 space-y-2.5">
        {course.syllabus.map((item, idx) => (
          <li
            key={`${course.id}-${idx}`}
            className="flex items-start gap-2.5 text-sm leading-snug text-zinc-200"
          >
            <Check
              className={`h-4 w-4 shrink-0 mt-0.5 ${isPremium ? 'text-violet-300' : 'text-violet-400'}`}
              aria-hidden="true"
            />
            <span>{item}</span>
          </li>
        ))}
      </ul>

      <div className="mt-7 pt-2 space-y-2.5">
        <button
          type="button"
          onClick={() => onBuy(course)}
          className={`course-cta-btn w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-xs font-bold uppercase tracking-wider cursor-pointer whitespace-nowrap ${
            isPremium
              ? 'btn-primary-violet text-white'
              : 'course-cta-btn-outline border border-white/15 bg-white/[0.04] text-zinc-100'
          }`}
        >
          Escolher {course.title}
        </button>

        <button
          type="button"
          onClick={() => onSelect(course)}
          className="w-full py-1.5 text-center text-xs font-medium text-zinc-400 transition-colors hover:text-violet-300 cursor-pointer"
        >
          Ver detalhes do plano
        </button>
      </div>
    </article>
  );
}

interface TournamentCardProps {
  tournament: TournamentWithAvailability;
  serverOffsetMs: number;
  onSelect: (t: TournamentWithAvailability) => void;
  onRegister: (t: TournamentWithAvailability) => void;
}

function getModalityLabel(title: string): string {
  const upper = title.toUpperCase();
  if (upper.includes('X4')) return 'Modalidade X4+';
  if (upper.includes('X3')) return 'Modalidade X3';
  if (upper.includes('X2')) return 'Modalidade X2';
  if (upper.includes('X1')) return 'Modalidade X1';
  return 'Modalidade competitiva';
}

export function TournamentCard({
  tournament,
  onSelect,
  onRegister,
}: TournamentCardProps) {
  const canRegister =
    tournament.displayStatus === 'abertas' || tournament.displayStatus === 'ultimas_vagas';

  const statusLabel =
    tournament.displayStatus === 'abertas'
      ? 'Agenda aberta'
      : TOURNAMENT_STATUS_LABELS[tournament.displayStatus];

  const statusColorClass =
    tournament.displayStatus === 'abertas'
      ? 'text-emerald-400'
      : tournament.displayStatus === 'ultimas_vagas'
      ? 'text-amber-300'
      : tournament.displayStatus === 'em_breve'
      ? 'text-violet-300'
      : 'text-zinc-400';

  const isFeaturedTournament = tournament.id === 'trn-vaga-x4-plus';

  return (
    <article
      className={`${
        isFeaturedTournament ? 'card-premium-violet light-sweep' : 'glass-surface'
      } course-card-fx flex h-full flex-col rounded-2xl p-6 sm:p-7`}
    >
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="font-semibold uppercase tracking-[0.14em] text-zinc-400">
          {getModalityLabel(tournament.title)}
        </span>
        <span className={`font-semibold whitespace-nowrap ${statusColorClass}`}>
          {statusLabel}
        </span>
      </div>

      <h3 className="mt-3 font-display-heading text-3xl sm:text-[2.1rem] font-bold uppercase tracking-wide text-white leading-none">
        {tournament.title}
      </h3>

      <div className="mt-2.5 font-mono text-3xl font-bold tabular-nums text-white leading-none">
        {tournament.registrationFeeCents === 0
          ? 'Gratuita'
          : formatBrl(tournament.registrationFeeCents)}
      </div>

      <div className="my-5 h-px w-full bg-white/8" />

      <p className="text-sm leading-relaxed text-zinc-300">
        {tournament.description}
      </p>

      <p className="mt-3 text-xs leading-relaxed text-zinc-400">
        Sujeito à confirmação de data e horário pelo SAGAZ.
      </p>

      <div className="mt-auto pt-6 space-y-2.5">
        <button
          type="button"
          disabled={!canRegister}
          onClick={() => onRegister(tournament)}
          className={`course-cta-btn w-full inline-flex items-center justify-center rounded-lg px-4 py-3 text-xs font-bold uppercase tracking-wider whitespace-nowrap ${
            canRegister
              ? 'btn-primary-violet text-white cursor-pointer'
              : 'bg-white/8 text-zinc-500 cursor-not-allowed'
          }`}
        >
          {canRegister ? `Solicitar ${tournament.title}` : statusLabel}
        </button>

        <button
          type="button"
          onClick={() => onSelect(tournament)}
          className="w-full py-1.5 text-center text-xs font-medium text-zinc-400 transition-colors hover:text-violet-300 cursor-pointer"
        >
          Ver regulamento e detalhes
        </button>
      </div>
    </article>
  );
}

interface HomePageProps {
  site: PublicSitePayload;
  serverOffsetMs: number;
  onNavigate: (route: PublicPageRoute) => void;
  onSelectCourse: (course: Course) => void;
  onBuyCourse: (course: Course) => void;
  onSelectTournament: (t: TournamentWithAvailability) => void;
  onRegisterTournament: (t: TournamentWithAvailability) => void;
}

export function HomePage({
  site,
  serverOffsetMs,
  onNavigate,
  onSelectCourse,
  onBuyCourse,
  onSelectTournament,
  onRegisterTournament,
}: HomePageProps) {
  const { profile, discord, courses, tournaments } = site;
  const featuredCourses = courses.slice(0, 3);
  const featuredTournaments = tournaments.slice(0, 3);

  return (
    <div className="relative z-10">
      {/* Hero Section */}
      <section className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-28 pb-16 lg:pt-32 lg:pb-24">
        <div
          aria-hidden="true"
          className="aurora-drift pointer-events-none absolute -top-20 right-0 h-[440px] w-[440px] rounded-full bg-violet-600/22 blur-[120px]"
        />
        <div
          aria-hidden="true"
          className="aurora-drift-slow pointer-events-none absolute bottom-0 left-0 h-[320px] w-[380px] rounded-full bg-purple-700/14 blur-[110px]"
        />

        <div className="relative grid grid-cols-1 lg:grid-cols-12 items-stretch gap-10 lg:gap-12">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="animate-enter text-sm font-medium tracking-wide text-violet-300">
              {profile.subtitle}
            </p>

            <h1 className="animate-enter-delay-1 sagaz-hero-title mt-3 font-display-heading text-[clamp(3.6rem,9vw,6.8rem)] font-bold tracking-[0.06em] leading-[0.92]">
              {profile.displayName}
            </h1>

            <p className="animate-enter-delay-2 mt-5 max-w-xl text-base sm:text-lg leading-relaxed text-zinc-300">
              {profile.heroTagline}
            </p>

            <div className="animate-enter-delay-3 mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => onNavigate('cursos')}
                className="btn-primary-violet inline-flex items-center justify-center gap-2 rounded-lg px-6 py-3.5 text-sm font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                {profile.coursesCtaLabel || 'Conhecer os cursos'}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('torneios')}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-6 py-3.5 text-sm font-semibold text-zinc-100 transition-all duration-300 hover:-translate-y-0.5 hover:border-violet-400/60 hover:bg-violet-500/15 hover:shadow-[0_10px_28px_-10px_rgba(139,92,246,0.5)] cursor-pointer whitespace-nowrap"
              >
                {profile.tournamentsCtaLabel || 'Inscrever-se em torneios'}
              </button>

              <button
                type="button"
                onClick={() => onNavigate('discord')}
                className="inline-flex items-center justify-center gap-2 rounded-lg px-4 py-3.5 text-sm font-medium text-zinc-300 transition-all duration-300 hover:-translate-y-0.5 hover:text-white cursor-pointer whitespace-nowrap"
              >
                <MessageSquare className="h-4 w-4 text-violet-400" aria-hidden="true" />
                Entrar no Discord
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 animate-enter-delay-2">
            <AnimatedShield
              photoUrl={profile.photoUrl}
              displayName={profile.displayName}
              discordHandle={discord.username}
              variant="hero"
            />
          </div>
        </div>

        {/* Full-width quiet highlight row below hero split */}
        <div className="animate-enter-delay-3 mt-12 grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/8">
          {profile.highlights.slice(0, 4).map((h, idx) => (
            <div key={`${h.label}-${idx}`} className="highlight-tile bg-[#0B0B10]/95 px-5 py-4 sm:px-6 sm:py-5">
              <div className="text-xs text-zinc-400">{h.label}</div>
              <div className="mt-1 font-display-heading text-xl sm:text-2xl font-bold tracking-wide text-white">
                {h.value}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Player Introduction */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 border-t border-white/6">
        <RevealSection>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-4">
              <h2 className="font-display-heading text-3xl sm:text-4xl font-bold tracking-wide text-white">
                Disciplina competitiva aplicada ao jogo real
              </h2>
            </div>
            <div className="lg:col-span-8 space-y-6">
              <p className="text-base leading-relaxed text-zinc-300 max-w-2xl">{profile.bio}</p>
              <div className="flex flex-wrap items-center gap-6 text-sm text-zinc-400">
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-violet-400" aria-hidden="true" />
                  Inscrições com reserva de 10 minutos
                </span>
                <span className="inline-flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-violet-400" aria-hidden="true" />
                  Premiações e regulamentos transparentes
                </span>
              </div>
            </div>
          </div>
        </RevealSection>
      </section>

      {/* Featured Courses */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 border-t border-white/6">
        <RevealSection>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-medium text-violet-300">Treinamento</p>
              <h2 className="mt-1 font-display-heading text-3xl sm:text-4xl font-bold tracking-wide text-white">
                Cursos em destaque
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('cursos')}
              className="group inline-flex items-center gap-1.5 text-sm font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              Ver todos os cursos
              <ArrowRight className="h-4 w-4 text-violet-400 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
            </button>
          </div>
        </RevealSection>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {featuredCourses.map((course, idx) => (
            <RevealSection
              key={course.id}
              delayClass={idx === 1 ? 'reveal-delay-1' : idx === 2 ? 'reveal-delay-2' : ''}
              className="h-full"
            >
              <CourseCard
                course={course}
                onSelect={onSelectCourse}
                onBuy={onBuyCourse}
              />
            </RevealSection>
          ))}
        </div>
      </section>

      {/* Upcoming Tournaments */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 border-t border-white/6">
        <RevealSection>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-medium text-violet-300">Competitivo</p>
              <h2 className="mt-1 font-display-heading text-3xl sm:text-4xl font-bold tracking-wide text-white">
                Próximos torneios
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('torneios')}
              className="group inline-flex items-center gap-1.5 text-sm font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              Ver todos os torneios
              <ArrowRight className="h-4 w-4 text-violet-400 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
            </button>
          </div>
        </RevealSection>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {featuredTournaments.map((t, idx) => (
            <RevealSection
              key={t.id}
              delayClass={idx === 1 ? 'reveal-delay-1' : idx === 2 ? 'reveal-delay-2' : ''}
              className="h-full"
            >
              <TournamentCard
                tournament={t}
                serverOffsetMs={serverOffsetMs}
                onSelect={onSelectTournament}
                onRegister={onRegisterTournament}
              />
            </RevealSection>
          ))}
        </div>
      </section>

      {/* Discord Profile Highlight */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 border-t border-white/6">
        <RevealSection>
          <div className="mb-6">
            <p className="text-xs font-medium text-violet-300">Comunidade</p>
            <h2 className="mt-1 font-display-heading text-3xl sm:text-4xl font-bold tracking-wide text-white">
              Conecte-se com o SAGAZ no Discord
            </h2>
          </div>
          <DiscordProfileCard discord={discord} />
        </RevealSection>
      </section>
    </div>
  );
}

export function AboutPage({ site, onNavigate }: { site: PublicSitePayload; onNavigate: (r: PublicPageRoute) => void }) {
  const { profile } = site;
  const socials = [
    { label: 'Twitch', url: sanitizeSafeUrl(profile.socialLinks.twitch) },
    { label: 'YouTube', url: sanitizeSafeUrl(profile.socialLinks.youtube) },
    { label: 'Instagram', url: sanitizeSafeUrl(profile.socialLinks.instagram) },
    { label: 'X / Twitter', url: sanitizeSafeUrl(profile.socialLinks.x) },
  ].filter((s) => Boolean(s.url));

  return (
    <section className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-28 pb-20">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        <div className="lg:col-span-5 animate-enter">
          <AnimatedShield
            photoUrl={profile.photoUrl}
            displayName={profile.displayName}
            discordHandle={site.discord.username}
            variant="hero"
          />
        </div>

        <div className="lg:col-span-7 flex flex-col justify-center space-y-6 animate-enter-delay-1">
          <div>
            <p className="text-xs font-medium text-violet-300">Sobre o jogador</p>
            <h1 className="sagaz-hero-title mt-2 font-display-heading text-5xl sm:text-6xl font-bold tracking-wide">
              {profile.displayName}
            </h1>
            <p className="mt-2 text-sm text-zinc-400">{profile.subtitle}</p>
          </div>

          <p className="text-base leading-relaxed text-zinc-300">{profile.bio}</p>

          <div className="grid grid-cols-2 gap-4 border-y border-white/8 py-5">
            {profile.highlights.map((h, i) => (
              <div key={`${h.label}-${i}`} className="highlight-tile rounded-lg px-3 py-2 -mx-3">
                <div className="text-xs text-zinc-400">{h.label}</div>
                <div className="mt-0.5 font-display-heading text-2xl font-bold text-white">{h.value}</div>
              </div>
            ))}
          </div>

          {socials.length > 0 && (
            <div className="flex flex-wrap gap-3">
              {socials.map((s) => (
                <a
                  key={s.label}
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 px-4 py-2 text-xs font-medium text-zinc-200 hover:border-violet-400/50 hover:text-white"
                >
                  {s.label}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('cursos')}
              className="btn-primary-violet rounded-lg px-5 py-3 text-sm font-semibold text-white cursor-pointer"
            >
              Conhecer os cursos
            </button>
            <button
              type="button"
              onClick={() => onNavigate('torneios')}
              className="rounded-lg border border-white/15 px-5 py-3 text-sm font-semibold text-zinc-200 hover:bg-white/5 cursor-pointer"
            >
              Ver torneios
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

export function CoursesPage({
  courses,
  pixMode,
  emblemUrl,
  displayName = 'SAGAZ',
  onSelectCourse,
  onBuyCourse,
}: {
  courses: Course[];
  pixMode: 'demo' | 'live';
  emblemUrl?: string;
  displayName?: string;
  onSelectCourse: (course: Course) => void;
  onBuyCourse: (course: Course) => void;
}) {
  return (
    <section className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-24 pb-20">
      <div className="relative mb-9 flex items-center justify-between gap-5 sm:gap-8">
        <div className="relative max-w-2xl">
          <div
            aria-hidden="true"
            className="aurora-drift pointer-events-none -top-12 -left-16 absolute h-48 w-72 rounded-full bg-violet-600/18 blur-[90px]"
          />
          <p className="animate-enter text-xs font-semibold uppercase tracking-[0.14em] text-violet-300">
            Treinamento individual
          </p>
          <h1 className="animate-enter-delay-1 mt-1.5 font-display-heading text-4xl sm:text-5xl lg:text-6xl font-bold uppercase tracking-wide text-white leading-[0.95]">
            Escolha seu treinamento
          </h1>
          <p className="animate-enter-delay-2 mt-3 text-sm sm:text-base text-zinc-400 leading-relaxed">
            Escolha o plano ideal para seu momento e evolua com acompanhamento individual do SAGAZ.
          </p>
          {pixMode === 'demo' && (
            <p className="animate-enter-delay-2 mt-2 text-xs text-amber-300/90">
              Checkout em modo demonstração até a configuração do gateway Pix definitivo.
            </p>
          )}
        </div>

        {emblemUrl && (
          <div className="animate-enter-delay-2 shrink-0">
            <AnimatedShield
              photoUrl={emblemUrl}
              displayName={displayName}
              variant="medallion"
            />
          </div>
        )}
      </div>

      {courses.length === 0 ? (
        <div className="glass-surface rounded-2xl p-12 text-center text-zinc-400">
          Nenhum plano publicado no momento. Volte em breve.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
          {courses.map((c, idx) => (
            <div
              key={c.id}
              className={`h-full ${
                idx === 0 ? 'animate-enter' : idx === 1 ? 'animate-enter-delay-1' : 'animate-enter-delay-2'
              }`}
            >
              <CourseCard course={c} onSelect={onSelectCourse} onBuy={onBuyCourse} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function TournamentsPage({
  tournaments,
  serverOffsetMs,
  emblemUrl,
  displayName = 'SAGAZ',
  onSelectTournament,
  onRegisterTournament,
}: {
  tournaments: TournamentWithAvailability[];
  serverOffsetMs: number;
  emblemUrl?: string;
  displayName?: string;
  onSelectTournament: (t: TournamentWithAvailability) => void;
  onRegisterTournament: (t: TournamentWithAvailability) => void;
}) {
  const tableRows = tournaments.map((t) => ({
    id: t.id,
    label: t.title.replace(/^Vaga\s+/i, '').trim() || t.title,
    price: t.registrationFeeCents === 0 ? 'Gratuita' : formatBrl(t.registrationFeeCents),
  }));

  return (
    <section className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-24 pb-20 space-y-10">
      <div className="relative flex items-center justify-between gap-5 sm:gap-8">
        <div className="relative max-w-2xl">
          <div
            aria-hidden="true"
            className="aurora-drift pointer-events-none -top-12 -left-16 absolute h-48 w-72 rounded-full bg-violet-600/18 blur-[90px]"
          />
          <p className="animate-enter text-xs font-semibold uppercase tracking-[0.14em] text-violet-300">
            Participação em campeonatos
          </p>
          <h1 className="animate-enter-delay-1 mt-1.5 font-display-heading text-4xl sm:text-5xl lg:text-6xl font-bold uppercase tracking-wide text-white leading-[0.95]">
            Torneios
          </h1>
          <p className="animate-enter-delay-2 mt-3 text-sm sm:text-base text-zinc-400 leading-relaxed">
            Contrate a presença do SAGAZ na sua equipe para disputar torneios competitivos de Stumble Guys. Reserva temporária de 10 minutos via Pix.
          </p>
        </div>

        {emblemUrl && (
          <div className="animate-enter-delay-2 shrink-0">
            <AnimatedShield
              photoUrl={emblemUrl}
              displayName={displayName}
              variant="medallion"
            />
          </div>
        )}
      </div>

      {tournaments.length > 0 && (
        <div className="animate-enter-delay-2 glass-surface card-interactive max-w-md rounded-2xl p-6">
          <h2 className="font-display-heading text-xl font-bold uppercase tracking-wide text-white">
            Tabela oficial de valores
          </h2>
          <div className="mt-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-2 text-xs text-zinc-400">
              <span>Modalidade</span>
              <span>Valor</span>
            </div>
            <div className="divide-y divide-white/6">
              {tableRows.map((row) => (
                <div
                  key={row.id}
                  className="flex items-center justify-between py-3 text-sm transition-colors hover:text-violet-200"
                >
                  <span className="font-semibold text-white">{row.label}</span>
                  <span className="font-mono font-semibold tabular-nums text-violet-300">
                    {row.price}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tournaments.length === 0 ? (
        <div className="glass-surface rounded-2xl p-12 text-center text-zinc-400">
          Nenhum torneio aberto no momento. Fique atento ao Discord para novos anúncios.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
          {tournaments.map((t, idx) => (
            <div
              key={t.id}
              className={`h-full ${
                idx === 0 ? 'animate-enter' : idx === 1 ? 'animate-enter-delay-1' : 'animate-enter-delay-2'
              }`}
            >
              <TournamentCard
                tournament={t}
                serverOffsetMs={serverOffsetMs}
                onSelect={onSelectTournament}
                onRegister={onRegisterTournament}
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function DiscordPage({ site }: { site: PublicSitePayload }) {
  return (
    <section className="relative z-10 mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 pt-28 pb-20 space-y-10">
      <div className="relative text-center max-w-2xl mx-auto">
        <div
          aria-hidden="true"
          className="aurora-drift pointer-events-none -top-12 left-1/2 -translate-x-1/2 absolute h-48 w-72 rounded-full bg-violet-600/20 blur-[90px]"
        />
        <div className="animate-enter mb-5 flex justify-center">
          <AnimatedShield
            photoUrl={site.profile.photoUrl}
            displayName={site.profile.displayName}
            variant="medallion"
          />
        </div>
        <p className="animate-enter text-xs font-medium text-violet-300">Comunidade oficial</p>
        <h1 className="animate-enter-delay-1 mt-2 font-display-heading text-5xl sm:text-6xl font-bold tracking-wide text-white">
          Discord do SAGAZ
        </h1>
        <p className="animate-enter-delay-2 mt-3 text-sm sm:text-base text-zinc-400 leading-relaxed">
          Acompanhe avisos de campeonatos, check-in das chaves e novidades dos cursos diretamente pelo perfil oficial abaixo.
        </p>
      </div>

      <div className="animate-enter-delay-2">
        <DiscordProfileCard discord={site.discord} variant="full" />
      </div>

      <div className="animate-enter-delay-3 grid grid-cols-1 md:grid-cols-3 gap-5 pt-2">
        <div className="glass-surface card-interactive rounded-xl p-6">
          <h3 className="font-semibold text-white text-sm">Check-in de torneios</h3>
          <p className="mt-2 text-xs leading-relaxed text-zinc-400">
            Confirme presença antes do início das chaves usando o mesmo nome de usuário informado na inscrição.
          </p>
        </div>
        <div className="glass-surface card-interactive rounded-xl p-6">
          <h3 className="font-semibold text-white text-sm">Notificações diretas</h3>
          <p className="mt-2 text-xs leading-relaxed text-zinc-400">
            Cada compra confirmada é notificada automaticamente ao Discord oficial do SAGAZ ({site.discord.username}).
          </p>
        </div>
        <div className="glass-surface card-interactive rounded-xl p-6">
          <h3 className="font-semibold text-white text-sm">Configuração transparente</h3>
          <p className="mt-2 text-xs leading-relaxed text-zinc-400">
            O ID do usuário e o convite oficial do servidor podem ser atualizados a qualquer momento pelo painel administrativo.
          </p>
        </div>
      </div>
    </section>
  );
}
