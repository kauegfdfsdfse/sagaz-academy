import {
  BarChart3,
  BookOpen,
  CreditCard,
  Edit3,
  ExternalLink,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShoppingBag,
  Trash2,
  Trophy,
  User,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatBrl, formatDateTimePtBr } from '../shared/pix';
import { DISCORD_EVENT_LABELS, ORDER_STATUS_LABELS, TOURNAMENT_STATUS_LABELS } from '../shared/rules';
import type {
  AdminDashboardPayload,
  Course,
  DifficultyLevel,
  DiscordSettings,
  Order,
  OrderStatus,
  PixKeyType,
  PixSettings,
  ProfileSettings,
  TournamentWithAvailability,
} from '../shared/types';
import { SagazLogo } from './SagazLogo';

type AdminTab =
  | 'estatisticas'
  | 'cursos'
  | 'torneios'
  | 'pedidos'
  | 'contas'
  | 'pagamentos'
  | 'discord'
  | 'perfil';

const NAV_TABS: Array<{ id: AdminTab; label: string; icon: typeof BarChart3 }> = [
  { id: 'estatisticas', label: 'Estatísticas', icon: BarChart3 },
  { id: 'cursos', label: 'Cursos', icon: BookOpen },
  { id: 'torneios', label: 'Torneios', icon: Trophy },
  { id: 'pedidos', label: 'Pedidos', icon: ShoppingBag },
  { id: 'contas', label: 'Contas', icon: Users },
  { id: 'pagamentos', label: 'Pagamentos', icon: CreditCard },
  { id: 'discord', label: 'Discord', icon: MessageSquare },
  { id: 'perfil', label: 'Perfil', icon: User },
];

interface AdminDashboardProps {
  token: string;
  adminUsername: string;
  onLogout: () => void;
  onBackToSite: () => void;
  onDataChanged: () => void;
}

export function AdminDashboard({
  token,
  adminUsername,
  onLogout,
  onBackToSite,
  onDataChanged,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('estatisticas');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [data, setData] = useState<AdminDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [orderFilter, setOrderFilter] = useState<'all' | OrderStatus>('all');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  // Course editor modal state
  const [editingCourse, setEditingCourse] = useState<Partial<Course> | null>(null);
  const [courseSyllabusText, setCourseSyllabusText] = useState('');
  // Tournament editor modal state
  const [editingTournament, setEditingTournament] = useState<Partial<TournamentWithAvailability> | null>(null);
  const [tournamentRulesText, setTournamentRulesText] = useState('');
  // Settings forms
  const [profileForm, setProfileForm] = useState<ProfileSettings | null>(null);
  const [discordForm, setDiscordForm] = useState<DiscordSettings | null>(null);
  const [pixForm, setPixForm] = useState<PixSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmResetStats, setConfirmResetStats] = useState(false);
  const [webhookInput, setWebhookInput] = useState('');
  const [botTokenInput, setBotTokenInput] = useState('');
  const [discordTestStatus, setDiscordTestStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 3500);
  };

  const authFetch = useCallback(
    async (url: string, options: RequestInit = {}) => {
      const headers = new Headers(options.headers);
      headers.set('Authorization', `Bearer ${token}`);
      if (options.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(url, { ...options, headers, cache: 'no-store' });
      if (res.status === 401) {
        onLogout();
        throw new Error('Sessão expirada.');
      }
      return res;
    },
    [token, onLogout],
  );

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/admin/dashboard');
      const payload = (await res.json()) as AdminDashboardPayload;
      setData(payload);
      setProfileForm(payload.profile);
      setDiscordForm(payload.discord);
      setPixForm(payload.pix);
    } catch {
      showToast('err', 'Erro ao carregar dados do painel.');
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const openNewCourse = () => {
    setEditingCourse({
      title: '',
      shortDescription: '',
      fullDescription: '',
      priceCents: 9700,
      difficulty: 'Intermediário',
      durationLabel: '5 módulos · 6h',
      coverUrl: '/src/assets/images/course_aim_mechanics_1798475821171.jpg',
      accessInstructions: 'Acesso liberado conforme configuração após confirmação do Pix.',
      published: true,
      featured: false,
    });
    setCourseSyllabusText('Módulo 1 — Fundamentos práticos\nMódulo 2 — Exercícios guiados');
  };

  const openEditCourse = (c: Course) => {
    setEditingCourse({ ...c });
    setCourseSyllabusText(c.syllabus.join('\n'));
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCourse || !editingCourse.title?.trim()) return;
    setBusy(true);
    try {
      const syllabus = courseSyllabusText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const isEdit = Boolean(editingCourse.id);
      const res = await authFetch(
        isEdit ? `/api/admin/courses/${editingCourse.id}` : '/api/admin/courses',
        {
          method: isEdit ? 'PUT' : 'POST',
          body: JSON.stringify({ ...editingCourse, syllabus }),
        },
      );
      if (!res.ok) {
        const err = await res.json();
        showToast('err', err.error || 'Erro ao salvar curso.');
        return;
      }
      setEditingCourse(null);
      await loadDashboard();
      onDataChanged();
      showToast('ok', isEdit ? 'Curso atualizado.' : 'Curso cadastrado.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCourse = async (id: string, title: string) => {
    if (!window.confirm(`Excluir o curso "${title}"?`)) return;
    const res = await authFetch(`/api/admin/courses/${id}`, { method: 'DELETE' });
    if (res.ok) {
      await loadDashboard();
      onDataChanged();
      showToast('ok', 'Curso excluído.');
    } else {
      showToast('err', 'Falha ao excluir curso.');
    }
  };

  const openNewTournament = () => {
    const start = new Date(Date.now() + 10 * 86400 * 1000);
    start.setHours(20, 0, 0, 0);
    setEditingTournament({
      title: '',
      description: '',
      coverUrl: '/src/assets/images/tournament_arena_main_1798475822164.jpg',
      startDateIso: start.toISOString(),
      prizePool: 'R$ 1.500,00',
      totalSlots: 16,
      registrationFeeCents: 3000,
      statusOverride: 'auto',
      published: true,
      featured: false,
    });
    setTournamentRulesText(
      'Check-in obrigatório no Discord 30 minutos antes do início.\nFormato eliminação dupla.',
    );
  };

  const openEditTournament = (t: TournamentWithAvailability) => {
    setEditingTournament({ ...t });
    setTournamentRulesText(t.rules.join('\n'));
  };

  const handleSaveTournament = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTournament || !editingTournament.title?.trim()) return;
    setBusy(true);
    try {
      const rules = tournamentRulesText
        .split('\n')
        .map((r) => r.trim())
        .filter(Boolean);
      const isEdit = Boolean(editingTournament.id);
      const res = await authFetch(
        isEdit ? `/api/admin/tournaments/${editingTournament.id}` : '/api/admin/tournaments',
        {
          method: isEdit ? 'PUT' : 'POST',
          body: JSON.stringify({ ...editingTournament, rules }),
        },
      );
      if (!res.ok) {
        const err = await res.json();
        showToast('err', err.error || 'Erro ao salvar torneio.');
        return;
      }
      setEditingTournament(null);
      await loadDashboard();
      onDataChanged();
      showToast('ok', isEdit ? 'Torneio atualizado.' : 'Torneio cadastrado.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTournament = async (id: string, title: string) => {
    if (!window.confirm(`Excluir o torneio "${title}"?`)) return;
    const res = await authFetch(`/api/admin/tournaments/${id}`, { method: 'DELETE' });
    if (res.ok) {
      await loadDashboard();
      onDataChanged();
      showToast('ok', 'Torneio excluído.');
    } else {
      showToast('err', 'Falha ao excluir torneio.');
    }
  };

  const handleConfirmOrder = async (orderId: string) => {
    const res = await authFetch(`/api/admin/orders/${orderId}/confirm`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    if (res.ok) {
      await loadDashboard();
      onDataChanged();
      setSelectedOrder(null);
      showToast('ok', 'Pedido confirmado e notificação processada.');
    } else {
      const err = await res.json();
      showToast('err', err.error || 'Falha ao confirmar pedido.');
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    const res = await authFetch(`/api/admin/orders/${orderId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Cancelado manualmente pelo administrador.' }),
    });
    if (res.ok) {
      await loadDashboard();
      onDataChanged();
      setSelectedOrder(null);
      showToast('ok', 'Pedido cancelado e vaga liberada.');
    } else {
      const err = await res.json();
      showToast('err', err.error || 'Falha ao cancelar pedido.');
    }
  };

  const handleResendNotification = async (logId: string) => {
    const res = await authFetch(`/api/admin/notifications/${logId}/resend`, {
      method: 'POST',
    });
    if (res.ok) {
      await loadDashboard();
      showToast('ok', 'Reenvio de notificação processado.');
    } else {
      showToast('err', 'Falha ao reenviar notificação.');
    }
  };

  const handleResetStats = async () => {
    setBusy(true);
    try {
      const res = await authFetch('/api/admin/stats/reset', { method: 'POST' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showToast('err', err.error || 'Falha ao zerar estatísticas.');
        return;
      }
      setConfirmResetStats(false);
      await loadDashboard();
      onDataChanged();
      showToast('ok', 'Estatísticas, pedidos e logs zerados com sucesso.');
    } finally {
      setBusy(false);
    }
  };

  const saveSettings = async (endpoint: string, payload: unknown, successMsg: string): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await authFetch(endpoint, { method: 'PUT', body: JSON.stringify(payload) });
      if (!res.ok) {
        const err = await res.json();
        showToast('err', err.error || 'Erro ao salvar configurações.');
        return false;
      }
      await loadDashboard();
      onDataChanged();
      showToast('ok', successMsg);
      return true;
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDiscordSettings = async () => {
    if (!discordForm) return;
    const ok = await saveSettings(
      '/api/admin/settings/discord',
      {
        ...discordForm,
        webhookUrl: webhookInput.trim() || undefined,
        botToken: botTokenInput.trim() || undefined,
      },
      'Configurações do Discord atualizadas.',
    );
    if (ok) {
      setWebhookInput('');
      setBotTokenInput('');
      setDiscordTestStatus(null);
    }
  };

  const handleTestDiscord = async () => {
    setBusy(true);
    setDiscordTestStatus(null);
    try {
      const res = await authFetch('/api/admin/discord/test', { method: 'POST' });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.ok) {
        const msg = payload.error || 'Falha ao enviar teste ao Discord.';
        setDiscordTestStatus({ ok: false, text: msg });
        showToast('err', msg);
        return;
      }
      const channelsLabel = Array.isArray(payload.channels) ? payload.channels.join(' e ') : 'Discord';
      const msg = payload.error
        ? `Entregue via ${channelsLabel} (aviso: ${payload.error})`
        : `Mensagem de teste enviada para: ${channelsLabel}. Confira seu Discord!`;
      setDiscordTestStatus({ ok: true, text: msg });
      showToast('ok', msg);
    } finally {
      setBusy(false);
    }
  };

  const filteredOrders =
    data?.orders.filter((o) => (orderFilter === 'all' ? true : o.status === orderFilter)) ?? [];

  return (
    <div className="relative z-10 flex min-h-screen bg-[#07070A] text-zinc-100">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-white/8 bg-[#0B0B10]">
        <div className="flex h-16 items-center px-6 border-b border-white/8">
          <SagazLogo compact />
        </div>
        <nav aria-label="Menu administrativo" className="flex-1 p-4 space-y-1">
          {NAV_TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-violet-600/20 text-white border border-violet-500/30'
                    : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-100 border border-transparent'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="border-t border-white/8 p-4 space-y-2">
          <div className="px-3 text-xs text-zinc-500">
            Conectado como <span className="text-zinc-200 font-medium">{adminUsername}</span>
          </div>
          <button
            type="button"
            onClick={onBackToSite}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-zinc-400 hover:bg-white/5 hover:text-white cursor-pointer"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Ver site público
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-rose-300 hover:bg-rose-500/10 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sair do painel
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-white/8 bg-[#07070A]/90 backdrop-blur-md px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenu((v) => !v)}
              aria-label="Abrir menu lateral"
              className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 text-zinc-200"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="font-display-heading text-2xl font-bold tracking-wide text-white truncate">
              Painel / {NAV_TABS.find((t) => t.id === tab)?.label}
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadDashboard}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-white/5 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Atualizar</span>
            </button>
          </div>
        </header>

        {/* Mobile sidebar drawer */}
        {mobileMenu && (
          <div className="lg:hidden border-b border-white/10 bg-[#0B0B10] p-3 grid grid-cols-2 gap-1.5">
            {NAV_TABS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setMobileMenu(false);
                  }}
                  className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium ${
                    tab === item.id ? 'bg-violet-600/25 text-white' : 'text-zinc-400 bg-white/[0.02]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={onBackToSite}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-zinc-300 bg-white/[0.02]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Site público
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-rose-300 bg-rose-500/10"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sair
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {toast && (
            <div
              role="status"
              className={`rounded-lg border px-4 py-3 text-xs font-medium ${
                toast.type === 'ok'
                  ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200'
                  : 'border-rose-500/35 bg-rose-500/12 text-rose-200'
              }`}
            >
              {toast.text}
            </div>
          )}

          {loading || !data ? (
            <div className="py-24 text-center">
              <Loader2 className="mx-auto h-7 w-7 animate-spin text-violet-400" />
            </div>
          ) : (
            <>
              {/* TAB 1: ESTATÍSTICAS */}
              {tab === 'estatisticas' && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-zinc-400">
                      Resumo em tempo real de pedidos, faturamento e notificações.
                    </p>
                    {confirmResetStats ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-rose-300">
                          Zerar todos os pedidos e faturamento?
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmResetStats(false)}
                          className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/5 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleResetStats}
                          className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 cursor-pointer disabled:opacity-60"
                        >
                          {busy ? 'Zerando...' : 'Confirmar reset'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmResetStats(true)}
                        className="inline-flex items-center gap-2 rounded-lg border border-white/12 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-200 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Zerar estatísticas
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {[
                      { label: 'Vendas confirmadas', value: String(data.stats.totalConfirmedSales) },
                      { label: 'Faturamento confirmado', value: formatBrl(data.stats.confirmedRevenueCents) },
                      { label: 'Pedidos pendentes', value: String(data.stats.pendingOrders) },
                      {
                        label: 'Vagas disponíveis',
                        value: `${data.stats.availableTournamentSlots} / ${data.stats.totalTournamentSlots}`,
                      },
                      { label: 'Pedidos expirados', value: String(data.stats.expiredOrders) },
                      { label: 'Em análise', value: String(data.stats.inReviewOrders) },
                      { label: 'Cancelados', value: String(data.stats.cancelledOrders) },
                      {
                        label: 'Falhas Discord',
                        value: String(data.stats.discordNotificationsFailed),
                      },
                    ].map((kpi) => (
                      <div key={kpi.label} className="rounded-xl border border-white/8 bg-[#0E0E14] p-5">
                        <div className="text-xs text-zinc-400">{kpi.label}</div>
                        <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-white">
                          {kpi.value}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-7 rounded-xl border border-white/8 bg-[#0E0E14] p-6">
                      <h2 className="text-sm font-semibold text-white mb-4">
                        Faturamento confirmado (últimos 7 dias)
                      </h2>
                      <div className="h-64 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={data.stats.revenueByDay}>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                            <XAxis dataKey="date" stroke="#71717A" fontSize={12} />
                            <YAxis stroke="#71717A" fontSize={12} />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: '#12121A',
                                border: '1px solid rgba(255,255,255,0.12)',
                                borderRadius: '8px',
                                color: '#F4F4F5',
                                fontSize: '12px',
                              }}
                              formatter={(value: unknown) => [`R$ ${Number(value).toFixed(2)}`, 'Receita']}
                            />
                            <Bar dataKey="revenue" fill="#8B5CF6" radius={[6, 6, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="lg:col-span-5 space-y-6">
                      <div className="rounded-xl border border-white/8 bg-[#0E0E14] p-6">
                        <h2 className="text-sm font-semibold text-white mb-3">Cursos mais vendidos</h2>
                        <ul className="space-y-3 text-sm">
                          {data.stats.topCourses.map((c) => (
                            <li key={c.itemId} className="flex items-center justify-between gap-2">
                              <span className="text-zinc-300 truncate">{c.title}</span>
                              <span className="font-mono text-xs tabular-nums text-white shrink-0">
                                {c.sales} · {formatBrl(c.revenueCents)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="rounded-xl border border-white/8 bg-[#0E0E14] p-6">
                        <h2 className="text-sm font-semibold text-white mb-3">
                          Torneios com mais inscrições
                        </h2>
                        <ul className="space-y-3 text-sm">
                          {data.stats.topTournaments.map((t) => (
                            <li key={t.itemId} className="flex items-center justify-between gap-2">
                              <span className="text-zinc-300 truncate">{t.title}</span>
                              <span className="font-mono text-xs tabular-nums text-violet-300 shrink-0">
                                {t.registrations} / {t.totalSlots}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: CURSOS */}
              {tab === 'cursos' && (
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-zinc-400">
                      Cadastre, edite, publique ou remova cursos exibidos no catálogo.
                    </p>
                    <button
                      type="button"
                      onClick={openNewCourse}
                      className="btn-primary-violet inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      Novo curso
                    </button>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-white/8 bg-[#0E0E14]">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-white/8 text-xs text-zinc-400">
                        <tr>
                          <th className="px-5 py-3 font-medium">Curso</th>
                          <th className="px-5 py-3 font-medium">Nível</th>
                          <th className="px-5 py-3 font-medium">Preço</th>
                          <th className="px-5 py-3 font-medium">Compradores</th>
                          <th className="px-5 py-3 font-medium">Status</th>
                          <th className="px-5 py-3 font-medium text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/6">
                        {data.courses.map((c) => {
                          const buyersCount = data.orders.filter(
                            (o) => o.itemType === 'course' && o.itemId === c.id && o.status === 'confirmed',
                          ).length;
                          return (
                            <tr key={c.id} className="hover:bg-white/[0.02]">
                              <td className="px-5 py-3.5 font-medium text-white">{c.title}</td>
                              <td className="px-5 py-3.5 text-zinc-400">{c.difficulty}</td>
                              <td className="px-5 py-3.5 font-mono tabular-nums text-white">
                                {formatBrl(c.priceCents)}
                              </td>
                              <td className="px-5 py-3.5 font-mono tabular-nums text-zinc-300">
                                {buyersCount}
                              </td>
                              <td className="px-5 py-3.5 text-xs">
                                {c.published ? (
                                  <span className="text-emerald-400">Publicado</span>
                                ) : (
                                  <span className="text-zinc-500">Rascunho</span>
                                )}
                              </td>
                              <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-2">
                                <button
                                  type="button"
                                  onClick={() => openEditCourse(c)}
                                  aria-label={`Editar ${c.title}`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-zinc-300 hover:text-white hover:bg-white/5 cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCourse(c.id, c.title)}
                                  aria-label={`Excluir ${c.title}`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 3: TORNEIOS */}
              {tab === 'torneios' && (
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-zinc-400">
                      Gerencie datas, premiações, vagas e acompanhe reservas em andamento.
                    </p>
                    <button
                      type="button"
                      onClick={openNewTournament}
                      className="btn-primary-violet inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      Novo torneio
                    </button>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-white/8 bg-[#0E0E14]">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-white/8 text-xs text-zinc-400">
                        <tr>
                          <th className="px-5 py-3 font-medium">Torneio</th>
                          <th className="px-5 py-3 font-medium">Data</th>
                          <th className="px-5 py-3 font-medium">Premiação</th>
                          <th className="px-5 py-3 font-medium">Vagas (Conf./Res./Liv.)</th>
                          <th className="px-5 py-3 font-medium">Status</th>
                          <th className="px-5 py-3 font-medium text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/6">
                        {data.tournaments.map((t) => (
                          <tr key={t.id} className="hover:bg-white/[0.02]">
                            <td className="px-5 py-3.5 font-medium text-white">{t.title}</td>
                            <td className="px-5 py-3.5 font-mono text-xs tabular-nums text-zinc-400">
                              {formatDateTimePtBr(t.startDateIso)}
                            </td>
                            <td className="px-5 py-3.5 text-zinc-200">{t.prizePool}</td>
                            <td className="px-5 py-3.5 font-mono text-xs tabular-nums text-zinc-300">
                              {t.confirmedSlots} / {t.reservedSlots} / {t.availableSlots} (de {t.totalSlots})
                            </td>
                            <td className="px-5 py-3.5 text-xs text-violet-300">
                              {TOURNAMENT_STATUS_LABELS[t.displayStatus]}
                            </td>
                            <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-2">
                              <button
                                type="button"
                                onClick={() => openEditTournament(t)}
                                aria-label={`Editar ${t.title}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-zinc-300 hover:text-white hover:bg-white/5 cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTournament(t.id, t.title)}
                                aria-label={`Excluir ${t.title}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 4: PEDIDOS */}
              {tab === 'pedidos' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-white/[0.03] p-1 w-fit border border-white/8">
                    {(
                      [
                        ['all', 'Todos'],
                        ['pending', 'Pendentes'],
                        ['confirmed', 'Confirmados'],
                        ['expired', 'Expirados'],
                        ['in_review', 'Em análise'],
                        ['cancelled', 'Cancelados'],
                      ] as Array<['all' | OrderStatus, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setOrderFilter(id)}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          orderFilter === id
                            ? 'bg-violet-600 text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-white/8 bg-[#0E0E14]">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-white/8 text-xs text-zinc-400">
                        <tr>
                          <th className="px-5 py-3 font-medium">Pedido</th>
                          <th className="px-5 py-3 font-medium">Comprador</th>
                          <th className="px-5 py-3 font-medium">Discord</th>
                          <th className="px-5 py-3 font-medium">Produto</th>
                          <th className="px-5 py-3 font-medium">Valor</th>
                          <th className="px-5 py-3 font-medium">Status</th>
                          <th className="px-5 py-3 font-medium text-right">Detalhes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/6">
                        {filteredOrders.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-5 py-10 text-center text-sm text-zinc-500">
                              Nenhum pedido encontrado para este filtro.
                            </td>
                          </tr>
                        ) : (
                          filteredOrders.map((o) => (
                            <tr key={o.id} className="hover:bg-white/[0.02]">
                              <td className="px-5 py-3 font-mono text-xs tabular-nums text-white">{o.id}</td>
                              <td className="px-5 py-3 text-zinc-200">{o.buyerName}</td>
                              <td className="px-5 py-3 font-mono text-xs text-zinc-400">{o.buyerDiscord}</td>
                              <td className="px-5 py-3 text-zinc-300 truncate max-w-[200px]">{o.itemTitle}</td>
                              <td className="px-5 py-3 font-mono text-xs tabular-nums text-white">
                                {formatBrl(o.amountCents)}
                              </td>
                              <td className="px-5 py-3 text-xs">
                                <span
                                  className={
                                    o.status === 'confirmed'
                                      ? 'text-emerald-400'
                                      : o.status === 'pending'
                                      ? 'text-violet-300'
                                      : o.status === 'in_review'
                                      ? 'text-amber-300'
                                      : 'text-rose-400'
                                  }
                                >
                                  {ORDER_STATUS_LABELS[o.status]}
                                </span>
                              </td>
                              <td className="px-5 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => setSelectedOrder(o)}
                                  className="text-xs font-medium text-violet-300 hover:text-violet-200 cursor-pointer"
                                >
                                  Inspecionar
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 5: PAGAMENTOS */}
              {tab === 'pagamentos' && pixForm && (
                <div className="max-w-2xl space-y-6">
                  <div className="rounded-xl border border-white/8 bg-[#0E0E14] p-6 space-y-4">
                    <h2 className="text-base font-semibold text-white">Configuração de Pix e gateway</h2>
                    <div className="text-xs text-zinc-400 leading-relaxed">
                      Estado das variáveis do servidor: chave da API Pix{' '}
                      <span className={data.envFlags.pixWebhookConfigured ? 'text-emerald-400' : 'text-amber-300'}>
                        {data.envFlags.pixWebhookConfigured ? 'configurada' : 'pendente (modo demonstração)'}
                      </span>
                      . Secrets ficam exclusivamente no ambiente do servidor.
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Provedor Pix</label>
                        <input
                          type="text"
                          value={pixForm.providerName}
                          onChange={(e) => setPixForm({ ...pixForm, providerName: e.target.value })}
                          className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Modo de operação</label>
                        <select
                          value={pixForm.gatewayMode}
                          onChange={(e) =>
                            setPixForm({
                              ...pixForm,
                              gatewayMode: e.target.value === 'live' ? 'live' : 'demo',
                            })
                          }
                          className="w-full rounded-lg border border-white/12 bg-black/60 px-3 py-2 text-sm text-white"
                        >
                          <option value="demo">Modo demonstração</option>
                          <option value="live">Produção (requer PIX_API_KEY)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Tipo da chave Pix</label>
                        <select
                          value={pixForm.pixKeyType}
                          onChange={(e) =>
                            setPixForm({ ...pixForm, pixKeyType: e.target.value as PixKeyType })
                          }
                          className="w-full rounded-lg border border-white/12 bg-black/60 px-3 py-2 text-sm text-white"
                        >
                          <option value="aleatoria">Chave aleatória</option>
                          <option value="email">E-mail</option>
                          <option value="telefone">Telefone</option>
                          <option value="cpf">CPF</option>
                          <option value="cnpj">CNPJ</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Chave Pix</label>
                        <input
                          type="text"
                          value={pixForm.pixKey}
                          onChange={(e) => setPixForm({ ...pixForm, pixKey: e.target.value })}
                          placeholder="Informe quando disponível"
                          className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Nome recebedor</label>
                        <input
                          type="text"
                          value={pixForm.merchantName}
                          onChange={(e) => setPixForm({ ...pixForm, merchantName: e.target.value })}
                          className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Cidade</label>
                        <input
                          type="text"
                          value={pixForm.merchantCity}
                          onChange={(e) => setPixForm({ ...pixForm, merchantCity: e.target.value })}
                          className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        saveSettings('/api/admin/settings/pix', pixForm, 'Configurações Pix salvas.')
                      }
                      className="btn-primary-violet rounded-lg px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
                    >
                      Salvar configurações Pix
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 6: DISCORD */}
              {tab === 'discord' && discordForm && (
                <div className="space-y-6">
                  <div className="rounded-xl border border-white/8 bg-[#0E0E14] p-6 space-y-5 max-w-3xl">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-base font-semibold text-white">Notificações no Discord do SAGAZ</h2>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          Conecte um Webhook (mais rápido) e/ou Bot para receber todo pagamento Pix em tempo real.
                        </p>
                      </div>
                      <span
                        className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                          data.envFlags.discordWebhookConfigured ||
                          (data.envFlags.discordBotConfigured && data.envFlags.discordOwnerIdConfigured)
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                        }`}
                      >
                        {data.envFlags.discordWebhookConfigured ||
                        (data.envFlags.discordBotConfigured && data.envFlags.discordOwnerIdConfigured)
                          ? 'Entrega real ativa'
                          : 'Aguardando configuração'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-white/8 bg-black/30 p-3.5 text-xs">
                      <div>
                        <span className="text-zinc-400">Webhook de canal privado: </span>
                        <span className={data.envFlags.discordWebhookConfigured ? 'text-emerald-400 font-medium' : 'text-amber-300'}>
                          {data.envFlags.discordWebhookConfigured
                            ? data.discord.webhookHint || 'configurado'
                            : 'não configurado'}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-400">DM privada por Bot ({discordForm.username}): </span>
                        <span
                          className={
                            data.envFlags.discordBotConfigured && data.envFlags.discordOwnerIdConfigured
                              ? 'text-emerald-400 font-medium'
                              : 'text-amber-300'
                          }
                        >
                          {data.envFlags.discordBotConfigured && data.envFlags.discordOwnerIdConfigured
                            ? 'bot + ID ativos'
                            : data.envFlags.discordBotConfigured
                            ? 'falta ID do usuário'
                            : 'bot não configurado'}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-lg border border-violet-500/20 bg-violet-500/[0.05] p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="block text-xs font-medium text-violet-200">
                          URL do Webhook do Discord (recomendado — leva 15s)
                        </label>
                        {data.envFlags.discordWebhookConfigured && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              saveSettings(
                                '/api/admin/settings/discord',
                                { ...discordForm, clearWebhook: true },
                                'Webhook removido.',
                              )
                            }
                            className="text-[11px] text-rose-300 hover:text-rose-200 cursor-pointer"
                          >
                            Remover webhook atual
                          </button>
                        )}
                      </div>
                      <input
                        type="password"
                        value={webhookInput}
                        onChange={(e) => setWebhookInput(e.target.value)}
                        placeholder={
                          data.envFlags.discordWebhookConfigured
                            ? 'Webhook já salvo — cole outra URL apenas se quiser substituir'
                            : 'https://discord.com/api/webhooks/...'
                        }
                        className="w-full rounded-lg border border-white/12 bg-black/50 px-3 py-2 text-sm text-white font-mono"
                      />
                      <p className="text-[11px] text-zinc-400 leading-relaxed">
                        No seu Discord: abra um canal privado seu → Editar canal → Integrações → Webhooks → Novo Webhook → Copiar URL do Webhook, cole acima e clique em Salvar.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Nome de usuário</label>
                        <input
                          type="text"
                          value={discordForm.username}
                          onChange={(e) => setDiscordForm({ ...discordForm, username: e.target.value })}
                          className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">
                          ID do usuário (para DM privada / menção)
                        </label>
                        <input
                          type="text"
                          value={discordForm.ownerUserId}
                          onChange={(e) => setDiscordForm({ ...discordForm, ownerUserId: e.target.value })}
                          placeholder="ex.: 123456789012345678"
                          className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white font-mono"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs text-zinc-400">
                            Token do Bot do Discord (opcional — para DM direta no privado)
                          </label>
                          {data.envFlags.discordBotConfigured && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                saveSettings(
                                  '/api/admin/settings/discord',
                                  { ...discordForm, clearBotToken: true },
                                  'Token de bot salvo removido.',
                                )
                              }
                              className="text-[11px] text-rose-300 hover:text-rose-200 cursor-pointer"
                            >
                              Limpar token salvo
                            </button>
                          )}
                        </div>
                        <input
                          type="password"
                          value={botTokenInput}
                          onChange={(e) => setBotTokenInput(e.target.value)}
                          placeholder={
                            data.envFlags.discordBotConfigured
                              ? 'Token do bot configurado — deixe em branco para manter'
                              : 'Cole o Token do Bot caso queira envio direto na DM (requer servidor em comum)'
                          }
                          className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Nome do servidor</label>
                        <input
                          type="text"
                          value={discordForm.serverName}
                          onChange={(e) => setDiscordForm({ ...discordForm, serverName: e.target.value })}
                          className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Convite oficial do servidor</label>
                        <input
                          type="url"
                          value={discordForm.serverInviteUrl}
                          onChange={(e) =>
                            setDiscordForm({ ...discordForm, serverInviteUrl: e.target.value })
                          }
                          placeholder="https://discord.gg/..."
                          className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                        />
                      </div>
                    </div>

                    {discordTestStatus && (
                      <div
                        className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                          discordTestStatus.ok
                            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                            : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                        }`}
                      >
                        {discordTestStatus.text}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleSaveDiscordSettings}
                        className="btn-primary-violet rounded-lg px-5 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
                      >
                        Salvar configurações Discord
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleTestDiscord}
                        className="inline-flex items-center gap-2 rounded-lg border border-violet-400/35 bg-violet-500/10 px-4 py-2.5 text-sm font-medium text-violet-200 hover:bg-violet-500/20 cursor-pointer disabled:opacity-60"
                      >
                        <Send className="h-4 w-4" />
                        Testar entrega no Discord agora
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/8 bg-[#0E0E14] overflow-hidden">
                    <div className="border-b border-white/8 px-6 py-4">
                      <h2 className="text-sm font-semibold text-white">
                        Histórico de notificações privadas ({discordForm.username})
                      </h2>
                    </div>
                    <div className="divide-y divide-white/6">
                      {data.notifications.length === 0 ? (
                        <div className="p-6 text-sm text-zinc-500">Nenhuma notificação registrada ainda.</div>
                      ) : (
                        data.notifications.map((n) => (
                          <div key={n.id} className="p-5 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-white">{n.orderId}</span>
                                <span className="text-zinc-600">·</span>
                                <span className="text-violet-300 font-medium">
                                  {DISCORD_EVENT_LABELS[n.eventType || 'order_confirmed']}
                                </span>
                                <span className="text-zinc-600">·</span>
                                <span
                                  className={
                                    n.status === 'sent'
                                      ? 'text-emerald-400'
                                      : n.status === 'failed'
                                      ? 'text-rose-400'
                                      : 'text-amber-300'
                                  }
                                >
                                  {n.status === 'sent'
                                    ? 'Enviada'
                                    : n.status === 'failed'
                                    ? 'Falha no envio'
                                    : 'Simulada (Demo)'}
                                </span>
                                <span className="text-zinc-600">·</span>
                                <span className="font-mono tabular-nums text-zinc-400">
                                  {formatDateTimePtBr(n.lastAttemptAtIso)}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleResendNotification(n.id)}
                                className="inline-flex items-center gap-1.5 rounded-md border border-white/12 px-2.5 py-1 text-xs text-zinc-200 hover:bg-white/5 cursor-pointer"
                              >
                                <RefreshCw className="h-3 w-3" />
                                Reenviar
                              </button>
                            </div>
                            <pre className="whitespace-pre-wrap rounded-lg bg-black/40 p-3 font-mono text-xs text-zinc-300 border border-white/6">
                              {n.messagePreview}
                            </pre>
                            {n.errorMessage && (
                              <p className="text-xs text-rose-300">{n.errorMessage}</p>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: CONTAS CADASTRADAS */}
              {tab === 'contas' && (
                <div className="rounded-xl border border-white/8 bg-[#0E0E14] overflow-hidden">
                  <div className="flex items-center justify-between border-b border-white/8 px-6 py-4">
                    <h2 className="text-sm font-semibold text-white">
                      Contas cadastradas ({(data.users ?? []).length})
                    </h2>
                    <span className="text-xs text-zinc-400">
                      Somente {adminUsername} possui permissão administrativa
                    </span>
                  </div>
                  {(data.users ?? []).length === 0 ? (
                    <div className="p-8 text-sm text-zinc-500">
                      Nenhuma conta de cliente cadastrada ainda.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-white/8 bg-black/25 text-zinc-400">
                          <tr>
                            <th className="px-6 py-3 font-medium">Nome</th>
                            <th className="px-6 py-3 font-medium">Usuário</th>
                            <th className="px-6 py-3 font-medium">Discord</th>
                            <th className="px-6 py-3 font-medium">E-mail</th>
                            <th className="px-6 py-3 font-medium">Cadastro</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/6 text-zinc-200">
                          {(data.users ?? []).map((u) => (
                            <tr key={u.id} className="hover:bg-white/[0.02]">
                              <td className="px-6 py-3.5 font-medium text-white">{u.name}</td>
                              <td className="px-6 py-3.5 font-mono text-violet-300">@{u.username}</td>
                              <td className="px-6 py-3.5 font-mono">{u.discord}</td>
                              <td className="px-6 py-3.5 text-zinc-400">{u.email || '—'}</td>
                              <td className="px-6 py-3.5 font-mono tabular-nums text-zinc-400">
                                {formatDateTimePtBr(u.createdAtIso)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 7: PERFIL */}
              {tab === 'perfil' && profileForm && (
                <div className="max-w-3xl rounded-xl border border-white/8 bg-[#0E0E14] p-6 space-y-5">
                  <h2 className="text-base font-semibold text-white">Perfil e textos da página inicial</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Nome de exibição</label>
                      <input
                        type="text"
                        value={profileForm.displayName}
                        onChange={(e) => setProfileForm({ ...profileForm, displayName: e.target.value })}
                        className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Subtítulo</label>
                      <input
                        type="text"
                        value={profileForm.subtitle}
                        onChange={(e) => setProfileForm({ ...profileForm, subtitle: e.target.value })}
                        className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs text-zinc-400 mb-1">URL da foto oficial</label>
                      <input
                        type="text"
                        value={profileForm.photoUrl}
                        onChange={(e) => setProfileForm({ ...profileForm, photoUrl: e.target.value })}
                        className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs text-zinc-400 mb-1">Frase principal (Hero)</label>
                      <textarea
                        rows={2}
                        value={profileForm.heroTagline}
                        onChange={(e) => setProfileForm({ ...profileForm, heroTagline: e.target.value })}
                        className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs text-zinc-400 mb-1">Biografia</label>
                      <textarea
                        rows={4}
                        value={profileForm.bio}
                        onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
                        className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Twitch</label>
                      <input
                        type="url"
                        value={profileForm.socialLinks.twitch}
                        onChange={(e) =>
                          setProfileForm({
                            ...profileForm,
                            socialLinks: { ...profileForm.socialLinks, twitch: e.target.value },
                          })
                        }
                        placeholder="https://twitch.tv/..."
                        className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">YouTube</label>
                      <input
                        type="url"
                        value={profileForm.socialLinks.youtube}
                        onChange={(e) =>
                          setProfileForm({
                            ...profileForm,
                            socialLinks: { ...profileForm.socialLinks, youtube: e.target.value },
                          })
                        }
                        placeholder="https://youtube.com/..."
                        className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Instagram</label>
                      <input
                        type="url"
                        value={profileForm.socialLinks.instagram}
                        onChange={(e) =>
                          setProfileForm({
                            ...profileForm,
                            socialLinks: { ...profileForm.socialLinks, instagram: e.target.value },
                          })
                        }
                        placeholder="https://instagram.com/..."
                        className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">X / Twitter</label>
                      <input
                        type="url"
                        value={profileForm.socialLinks.x}
                        onChange={(e) =>
                          setProfileForm({
                            ...profileForm,
                            socialLinks: { ...profileForm.socialLinks, x: e.target.value },
                          })
                        }
                        placeholder="https://x.com/..."
                        className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      saveSettings('/api/admin/settings/profile', profileForm, 'Perfil atualizado.')
                    }
                    className="btn-primary-violet rounded-lg px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
                  >
                    Salvar perfil
                  </button>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Course Editor Modal */}
      {editingCourse && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveCourse}
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/10 bg-[#0E0E14] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display-heading text-2xl font-bold text-white">
                {editingCourse.id ? 'Editar curso' : 'Novo curso'}
              </h2>
              <button
                type="button"
                onClick={() => setEditingCourse(null)}
                aria-label="Fechar"
                className="p-2 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-zinc-400 mb-1">Nome do curso</label>
                <input
                  required
                  type="text"
                  value={editingCourse.title || ''}
                  onChange={(e) => setEditingCourse({ ...editingCourse, title: e.target.value })}
                  className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Preço (em reais)</label>
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={((editingCourse.priceCents ?? 0) / 100).toFixed(2)}
                  onChange={(e) =>
                    setEditingCourse({
                      ...editingCourse,
                      priceCents: Math.round(Number(e.target.value || 0) * 100),
                    })
                  }
                  className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Dificuldade</label>
                <select
                  value={editingCourse.difficulty || 'Intermediário'}
                  onChange={(e) =>
                    setEditingCourse({
                      ...editingCourse,
                      difficulty: e.target.value as DifficultyLevel,
                    })
                  }
                  className="w-full rounded-lg border border-white/12 bg-black/60 px-3 py-2 text-sm text-white"
                >
                  <option value="Iniciante">Iniciante</option>
                  <option value="Intermediário">Intermediário</option>
                  <option value="Avançado">Avançado</option>
                  <option value="Competitivo">Competitivo</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Duração</label>
                <input
                  type="text"
                  value={editingCourse.durationLabel || ''}
                  onChange={(e) =>
                    setEditingCourse({ ...editingCourse, durationLabel: e.target.value })
                  }
                  className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">URL da capa</label>
                <input
                  type="text"
                  value={editingCourse.coverUrl || ''}
                  onChange={(e) => setEditingCourse({ ...editingCourse, coverUrl: e.target.value })}
                  className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-zinc-400 mb-1">Descrição curta</label>
                <textarea
                  rows={2}
                  value={editingCourse.shortDescription || ''}
                  onChange={(e) =>
                    setEditingCourse({ ...editingCourse, shortDescription: e.target.value })
                  }
                  className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-zinc-400 mb-1">
                  Conteúdo programático (1 módulo por linha)
                </label>
                <textarea
                  rows={4}
                  value={courseSyllabusText}
                  onChange={(e) => setCourseSyllabusText(e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={Boolean(editingCourse.published)}
                  onChange={(e) =>
                    setEditingCourse({ ...editingCourse, published: e.target.checked })
                  }
                />
                Publicado no site
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingCourse(null)}
                className="rounded-lg border border-white/12 px-4 py-2 text-xs font-medium text-zinc-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="btn-primary-violet rounded-lg px-5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Salvar curso
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Tournament Editor Modal */}
      {editingTournament && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveTournament}
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/10 bg-[#0E0E14] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display-heading text-2xl font-bold text-white">
                {editingTournament.id ? 'Editar torneio' : 'Novo torneio'}
              </h2>
              <button
                type="button"
                onClick={() => setEditingTournament(null)}
                aria-label="Fechar"
                className="p-2 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-zinc-400 mb-1">Nome do torneio</label>
                <input
                  required
                  type="text"
                  value={editingTournament.title || ''}
                  onChange={(e) =>
                    setEditingTournament({ ...editingTournament, title: e.target.value })
                  }
                  className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Data e hora (ISO / local)</label>
                <input
                  required
                  type="datetime-local"
                  value={(editingTournament.startDateIso || '').slice(0, 16)}
                  onChange={(e) =>
                    setEditingTournament({
                      ...editingTournament,
                      startDateIso: new Date(e.target.value).toISOString(),
                    })
                  }
                  className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Premiação</label>
                <input
                  type="text"
                  value={editingTournament.prizePool || ''}
                  onChange={(e) =>
                    setEditingTournament({ ...editingTournament, prizePool: e.target.value })
                  }
                  className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Total de vagas</label>
                <input
                  required
                  type="number"
                  min="2"
                  value={editingTournament.totalSlots ?? 16}
                  onChange={(e) =>
                    setEditingTournament({
                      ...editingTournament,
                      totalSlots: Number(e.target.value || 16),
                    })
                  }
                  className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Inscrição (reais)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={((editingTournament.registrationFeeCents ?? 0) / 100).toFixed(2)}
                  onChange={(e) =>
                    setEditingTournament({
                      ...editingTournament,
                      registrationFeeCents: Math.round(Number(e.target.value || 0) * 100),
                    })
                  }
                  className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-zinc-400 mb-1">Status exibido</label>
                <select
                  value={editingTournament.statusOverride || 'auto'}
                  onChange={(e) =>
                    setEditingTournament({
                      ...editingTournament,
                      statusOverride: e.target.value as 'auto' | 'em_breve' | 'encerradas',
                    })
                  }
                  className="w-full rounded-lg border border-white/12 bg-black/60 px-3 py-2 text-sm text-white"
                >
                  <option value="auto">Automático (baseado em vagas/data)</option>
                  <option value="em_breve">Em breve</option>
                  <option value="encerradas">Inscrições encerradas</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-zinc-400 mb-1">Descrição</label>
                <textarea
                  rows={2}
                  value={editingTournament.description || ''}
                  onChange={(e) =>
                    setEditingTournament({ ...editingTournament, description: e.target.value })
                  }
                  className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-zinc-400 mb-1">Regulamento (1 regra por linha)</label>
                <textarea
                  rows={4}
                  value={tournamentRulesText}
                  onChange={(e) => setTournamentRulesText(e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingTournament(null)}
                className="rounded-lg border border-white/12 px-4 py-2 text-xs font-medium text-zinc-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="btn-primary-violet rounded-lg px-5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Salvar torneio
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Order Inspect Modal */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-white/10 bg-[#0E0E14] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-lg font-semibold text-white">{selectedOrder.id}</h2>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                aria-label="Fechar pedido"
                className="p-2 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="text-sm space-y-1.5 text-zinc-300">
              <div>Cliente: <strong className="text-white">{selectedOrder.buyerName}</strong></div>
              <div>Discord: <span className="font-mono text-violet-300">{selectedOrder.buyerDiscord}</span></div>
              <div>Produto: {selectedOrder.itemTitle}</div>
              <div>Valor: <span className="font-mono text-white">{formatBrl(selectedOrder.amountCents)}</span></div>
              <div>Status: <strong>{ORDER_STATUS_LABELS[selectedOrder.status]}</strong></div>
              <div>Tentativas Pix geradas: <span className="font-mono">{selectedOrder.attempts.length}</span></div>
            </div>
            <div className="border-t border-white/8 pt-3 space-y-2">
              <h3 className="text-xs font-semibold text-zinc-300">Histórico de alterações</h3>
              {selectedOrder.history.map((ev, i) => (
                <div key={i} className="text-xs text-zinc-400">
                  <span className="font-mono text-zinc-300">{formatDateTimePtBr(ev.timestampIso)}</span> —{' '}
                  <strong className="text-zinc-200">{ORDER_STATUS_LABELS[ev.toStatus]}</strong>: {ev.reason}
                </div>
              ))}
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-white/8 pt-4">
              {selectedOrder.status !== 'confirmed' && (
                <button
                  type="button"
                  onClick={() => handleConfirmOrder(selectedOrder.id)}
                  className="btn-primary-violet rounded-lg px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  Aprovar manualmente
                </button>
              )}
              {selectedOrder.status !== 'cancelled' && selectedOrder.status !== 'confirmed' && (
                <button
                  type="button"
                  onClick={() => handleCancelOrder(selectedOrder.id)}
                  className="rounded-lg border border-rose-500/35 px-4 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                >
                  Cancelar pedido
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
