import { AlertTriangle, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AccountPage } from './components/AccountPage';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminLogin } from './components/AdminLogin';
import { CheckoutModal } from './components/CheckoutModal';
import { CourseDetailModal, TournamentDetailModal } from './components/DetailModals';
import { Navbar, type PublicPageRoute } from './components/Navbar';
import { ParticleBackground } from './components/ParticleBackground';
import { PixCheckoutView } from './components/PixCheckoutView';
import {
  AboutPage,
  CoursesPage,
  DiscordPage,
  HomePage,
  TournamentsPage,
} from './components/PublicPages';
import { SagazLogo } from './components/SagazLogo';
import type {
  Course,
  Order,
  PublicSitePayload,
  PublicUser,
  TournamentWithAvailability,
} from './shared/types';

type AppView =
  | { kind: 'public'; route: PublicPageRoute }
  | { kind: 'account' }
  | { kind: 'checkout'; orderId: string }
  | { kind: 'admin' };

function parseHashRoute(): AppView {
  const hash = window.location.hash.replace(/^#/, '') || '/';
  if (hash === '/admin') return { kind: 'admin' };
  if (hash === '/conta') return { kind: 'account' };
  if (hash.startsWith('/checkout/')) {
    const orderId = hash.slice('/checkout/'.length).trim();
    if (orderId) return { kind: 'checkout', orderId };
  }
  if (hash === '/sobre') return { kind: 'public', route: 'sobre' };
  if (hash === '/cursos') return { kind: 'public', route: 'cursos' };
  if (hash === '/torneios') return { kind: 'public', route: 'torneios' };
  if (hash === '/discord') return { kind: 'public', route: 'discord' };
  return { kind: 'public', route: 'inicio' };
}

export default function App() {
  const [view, setView] = useState<AppView>(() => parseHashRoute());
  const [site, setSite] = useState<PublicSitePayload | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [selectedTournament, setSelectedTournament] = useState<TournamentWithAvailability | null>(null);
  const [checkoutTarget, setCheckoutTarget] = useState<
    | { type: 'course'; item: Course }
    | { type: 'tournament'; item: TournamentWithAvailability }
    | null
  >(null);

  // Unified bearer token & user kept strictly in JS memory (never localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<PublicUser | null>(null);

  const loadSite = useCallback(async () => {
    try {
      const res = await fetch('/api/public/site', { cache: 'no-store' });
      if (!res.ok) throw new Error('Falha ao carregar dados.');
      const payload = (await res.json()) as PublicSitePayload;
      setSite(payload);
      if (payload.serverNowIso) {
        setServerOffsetMs(new Date(payload.serverNowIso).getTime() - Date.now());
      }
      setLoadError('');
    } catch {
      setLoadError('Não foi possível conectar ao servidor no momento.');
    }
  }, []);

  useEffect(() => {
    loadSite();
  }, [loadSite]);

  useEffect(() => {
    const onHash = () => setView(parseHashRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigatePublic = (route: PublicPageRoute) => {
    const path = route === 'inicio' ? '/' : `/${route}`;
    window.location.hash = path;
    setView({ kind: 'public', route });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateAccount = () => {
    window.location.hash = '/conta';
    setView({ kind: 'account' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateCheckout = (orderId: string) => {
    window.location.hash = `/checkout/${orderId}`;
    setView({ kind: 'checkout', orderId });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateAdmin = () => {
    window.location.hash = '/admin';
    setView({ kind: 'admin' });
    window.scrollTo({ top: 0 });
  };

  const handleLogout = () => {
    setAuthToken(null);
    setAuthUser(null);
  };

  const handleOrderCreated = (order: Order) => {
    setCheckoutTarget(null);
    setSelectedCourse(null);
    setSelectedTournament(null);
    loadSite();
    navigateCheckout(order.id);
  };

  // Dedicated Admin View (strictly requires role === 'admin')
  if (view.kind === 'admin') {
    const isAdminSession = Boolean(authToken && authUser?.role === 'admin');
    return (
      <div className="relative min-h-screen bg-[#07070A] text-zinc-100">
        <ParticleBackground />
        {isAdminSession && authToken && authUser ? (
          <AdminDashboard
            token={authToken}
            adminUsername={authUser.username}
            onLogout={handleLogout}
            onBackToSite={() => navigatePublic('inicio')}
            onDataChanged={loadSite}
          />
        ) : (
          <AdminLogin
            onSuccess={(token, user) => {
              setAuthToken(token);
              setAuthUser({
                id: 'admin-owner',
                name: site?.profile.displayName || 'SAGAZ',
                username: user,
                discord: site?.discord.username || 'qyvoryn',
                role: 'admin',
                createdAtIso: new Date().toISOString(),
              });
            }}
            onBackToSite={() => navigatePublic('inicio')}
          />
        )}
      </div>
    );
  }

  return (
    <div className="relative min-h-screen flex flex-col bg-[#07070A] text-zinc-100">
      <ParticleBackground />

      <Navbar
        activeRoute={
          view.kind === 'public'
            ? view.route
            : view.kind === 'account'
            ? 'conta'
            : 'cursos'
        }
        authUser={authUser}
        onNavigate={navigatePublic}
        onOpenAccount={navigateAccount}
        onOpenAdmin={navigateAdmin}
      />

      <main className="relative z-10 flex-1">
        <div
          key={
            view.kind === 'public'
              ? `pub-${view.route}`
              : view.kind === 'checkout'
              ? `chk-${view.orderId}`
              : view.kind
          }
          className="page-enter"
        >
        {view.kind === 'account' ? (
          <AccountPage
            authToken={authToken}
            authUser={authUser}
            onAuthSuccess={(token, user) => {
              setAuthToken(token);
              setAuthUser(user);
            }}
            onLogout={handleLogout}
            onNavigatePublic={navigatePublic}
            onOpenCheckout={navigateCheckout}
            onOpenAdmin={navigateAdmin}
          />
        ) : loadError && !site ? (
          <div className="mx-auto max-w-md px-4 pt-36 pb-24 text-center space-y-4">
            <AlertTriangle className="mx-auto h-10 w-10 text-amber-300" />
            <h1 className="font-display-heading text-3xl font-bold text-white">
              Conexão temporariamente indisponível
            </h1>
            <p className="text-sm text-zinc-400">{loadError}</p>
            <button
              type="button"
              onClick={loadSite}
              className="btn-primary-violet rounded-lg px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
            >
              Tentar novamente
            </button>
          </div>
        ) : !site ? (
          <div className="flex min-h-[70vh] items-center justify-center pt-16">
            <Loader2 className="h-8 w-8 animate-spin text-violet-400" aria-label="Carregando site" />
          </div>
        ) : view.kind === 'checkout' ? (
          <PixCheckoutView
            orderId={view.orderId}
            onBack={() => {
              loadSite();
              navigatePublic('cursos');
            }}
            onOrderUpdated={loadSite}
          />
        ) : view.route === 'inicio' ? (
          <HomePage
            site={site}
            serverOffsetMs={serverOffsetMs}
            onNavigate={navigatePublic}
            onSelectCourse={setSelectedCourse}
            onBuyCourse={(course) => setCheckoutTarget({ type: 'course', item: course })}
            onSelectTournament={setSelectedTournament}
            onRegisterTournament={(t) => setCheckoutTarget({ type: 'tournament', item: t })}
          />
        ) : view.route === 'sobre' ? (
          <AboutPage site={site} onNavigate={navigatePublic} />
        ) : view.route === 'cursos' ? (
          <CoursesPage
            courses={site.courses}
            pixMode={site.pixMode}
            emblemUrl={site.profile.photoUrl}
            displayName={site.profile.displayName}
            onSelectCourse={setSelectedCourse}
            onBuyCourse={(course) => setCheckoutTarget({ type: 'course', item: course })}
          />
        ) : view.route === 'torneios' ? (
          <TournamentsPage
            tournaments={site.tournaments}
            serverOffsetMs={serverOffsetMs}
            emblemUrl={site.profile.photoUrl}
            displayName={site.profile.displayName}
            onSelectTournament={setSelectedTournament}
            onRegisterTournament={(t) => setCheckoutTarget({ type: 'tournament', item: t })}
          />
        ) : (
          <DiscordPage site={site} />
        )}
        </div>
      </main>

      {/* Quiet studio footer */}
      <footer className="relative z-10 mt-auto border-t border-white/8 bg-[#09090D]">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 py-8">
          <div className="flex items-center gap-4">
            <SagazLogo compact />
            <span className="text-xs text-zinc-500">
              © {new Date().getFullYear()} SAGAZ · Todos os direitos reservados
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs text-zinc-400">
            <button
              type="button"
              onClick={() => navigatePublic('cursos')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Cursos
            </button>
            <button
              type="button"
              onClick={() => navigatePublic('torneios')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Torneios
            </button>
            <button
              type="button"
              onClick={() => navigatePublic('discord')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Discord
            </button>
            <button
              type="button"
              onClick={navigateAccount}
              className="hover:text-white transition-colors cursor-pointer"
            >
              {authUser ? 'Minha conta' : 'Criar conta'}
            </button>
            <button
              type="button"
              onClick={navigateAdmin}
              className="text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
            >
              Área administrativa
            </button>
          </div>
        </div>
      </footer>

      {/* Modals */}
      <CourseDetailModal
        course={selectedCourse}
        onClose={() => setSelectedCourse(null)}
        onBuy={(course) => {
          setSelectedCourse(null);
          setCheckoutTarget({ type: 'course', item: course });
        }}
      />

      <TournamentDetailModal
        tournament={selectedTournament}
        serverOffsetMs={serverOffsetMs}
        onClose={() => setSelectedTournament(null)}
        onRegister={(t) => {
          setSelectedTournament(null);
          setCheckoutTarget({ type: 'tournament', item: t });
        }}
      />

      <CheckoutModal
        target={checkoutTarget}
        pixMode={site?.pixMode ?? 'demo'}
        authToken={authToken}
        authUser={authUser}
        onClose={() => setCheckoutTarget(null)}
        onOrderCreated={handleOrderCreated}
      />
    </div>
  );
}
