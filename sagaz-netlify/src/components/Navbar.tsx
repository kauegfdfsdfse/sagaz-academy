import { Menu, User, X } from 'lucide-react';
import { useState } from 'react';
import type { PublicUser } from '../shared/types';
import { SagazLogo } from './SagazLogo';

export type PublicPageRoute = 'inicio' | 'sobre' | 'cursos' | 'torneios' | 'discord';

interface NavbarProps {
  activeRoute: PublicPageRoute | 'conta';
  authUser: PublicUser | null;
  onNavigate: (route: PublicPageRoute) => void;
  onOpenAccount: () => void;
  onOpenAdmin: () => void;
}

const NAV_ITEMS: Array<{ id: PublicPageRoute; label: string }> = [
  { id: 'inicio', label: 'Início' },
  { id: 'sobre', label: 'Sobre o Sagaz' },
  { id: 'cursos', label: 'Cursos' },
  { id: 'torneios', label: 'Torneios' },
  { id: 'discord', label: 'Discord' },
];

export function Navbar({
  activeRoute,
  authUser,
  onNavigate,
  onOpenAccount,
  onOpenAdmin,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (route: PublicPageRoute) => {
    setMobileOpen(false);
    onNavigate(route);
  };

  const handleAccountAction = () => {
    setMobileOpen(false);
    if (authUser?.role === 'admin') {
      onOpenAdmin();
    } else {
      onOpenAccount();
    }
  };

  const accountButtonLabel =
    authUser?.role === 'admin'
      ? 'Painel Admin'
      : authUser
      ? 'Minha conta'
      : 'Criar conta';

  return (
    <header className="glass-nav fixed top-0 left-0 right-0 z-40">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single wordmark */}
        <a
          href="#/"
          onClick={(e) => {
            e.preventDefault();
            handleNav('inicio');
          }}
          className="whitespace-nowrap shrink-0 rounded-md focus-visible:outline-violet-500"
          aria-label="SAGAZ — Voltar para o início"
        >
          <SagazLogo compact />
        </a>

        {/* Zone 2: 5 clean single-line navigation links */}
        <nav aria-label="Navegação principal" className="hidden md:flex items-center gap-7">
          {NAV_ITEMS.map((item) => {
            const isActive = activeRoute === item.id;
            return (
              <a
                key={item.id}
                href={`#/${item.id === 'inicio' ? '' : item.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(item.id);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`nav-link-line relative whitespace-nowrap shrink-0 py-1.5 text-sm font-medium transition-colors ${
                  isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="hidden md:flex items-center shrink-0">
          <button
            type="button"
            onClick={handleAccountAction}
            className="btn-primary-violet inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            {authUser && <User className="h-4 w-4" aria-hidden="true" />}
            {accountButtonLabel}
          </button>
        </div>

        {/* Mobile menu trigger */}
        <button
          type="button"
          className="md:hidden inline-flex h-11 w-11 items-center justify-center rounded-lg border border-white/10 text-zinc-200 hover:bg-white/5 cursor-pointer"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label={mobileOpen ? 'Fechar menu' : 'Abrir menu'}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <nav
          aria-label="Navegação mobile"
          className="md:hidden border-t border-white/10 bg-[#0B0B10]/95 backdrop-blur-xl px-4 py-4 space-y-1"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeRoute === item.id;
            return (
              <a
                key={item.id}
                href={`#/${item.id === 'inicio' ? '' : item.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(item.id);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`block rounded-lg px-4 py-3 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-violet-600/20 text-white'
                    : 'text-zinc-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                {item.label}
              </a>
            );
          })}
          <div className="pt-2 border-t border-white/8 mt-2">
            <button
              type="button"
              onClick={handleAccountAction}
              className="btn-primary-violet w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold text-white cursor-pointer"
            >
              {authUser && <User className="h-4 w-4" aria-hidden="true" />}
              {accountButtonLabel}
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}
