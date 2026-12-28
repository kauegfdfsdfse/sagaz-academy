import { getConnectionString } from '@netlify/database';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool } from 'pg';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildPixBrCode, sanitizeSafeUrl } from '../src/shared/pix';
import {
  canAcceptTournamentReservation,
  computeExpirationIso,
  computeTournamentAvailability,
  evaluateOrderExpiration,
  evaluatePaymentConfirmation,
  getActiveAttempt,
  shouldTriggerNotification,
} from '../src/shared/rules';
import type {
  AdminDashboardPayload,
  AdminStats,
  Course,
  DiscordNotificationLog,
  DiscordSettings,
  Order,
  OrderStatus,
  PaymentAttempt,
  PixSettings,
  ProfileSettings,
  PublicSitePayload,
  PublicUser,
  Tournament,
  TournamentWithAvailability,
} from '../src/shared/types';

export interface AdminAuthRecord {
  username: string;
  passwordHash: string;
  claimedAtIso: string;
}

export interface UserAccountRecord {
  id: string;
  name: string;
  username: string;
  discord: string;
  email?: string;
  passwordHash: string;
  createdAtIso: string;
}

export interface DatabaseState {
  profile: ProfileSettings;
  discord: DiscordSettings;
  discordWebhookUrl?: string;
  discordBotToken?: string;
  pix: PixSettings;
  courses: Course[];
  tournaments: Tournament[];
  orders: Order[];
  notifications: DiscordNotificationLog[];
  users?: UserAccountRecord[];
  nextOrderSeq: number;
  adminAuth: AdminAuthRecord | null;
}

const DISCORD_WEBHOOK_HOSTS = new Set([
  'discord.com',
  'ptb.discord.com',
  'canary.discord.com',
  'discordapp.com',
]);

export function sanitizeDiscordWebhookUrl(raw: unknown): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return { ok: true, url: '' };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'O Webhook do Discord precisa começar com https://.' };
    }
    if (!DISCORD_WEBHOOK_HOSTS.has(parsed.hostname.toLowerCase())) {
      return { ok: false, error: 'Use uma URL oficial de Webhook do Discord (discord.com/api/webhooks/...).' };
    }
    if (!/^\/api\/webhooks\/\d{10,30}\/[A-Za-z0-9._-]{16,}/.test(parsed.pathname)) {
      return { ok: false, error: 'Formato inválido de Webhook do Discord. Copie a URL completa do canal no Discord.' };
    }
    return { ok: true, url: `https://${parsed.hostname}${parsed.pathname}` };
  } catch {
    return { ok: false, error: 'URL de Webhook do Discord inválida.' };
  }
}

function maskWebhookHint(url: string): string {
  if (!url) return '';
  const tail = url.slice(-4);
  return `Webhook ativo (••••${tail})`;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = process.env.DATABASE_FILE
  ? path.resolve(process.cwd(), process.env.DATABASE_FILE)
  : path.join(DATA_DIR, 'sagaz-db.json');

const HERO_IMG = '/src/assets/images/sagaz_emblem_hero_1798476485485.jpg';
const AIM_IMG = '/src/assets/images/course_aim_mechanics_1798475821171.jpg';
const TACTICAL_IMG = '/src/assets/images/course_tactical_macro_1798475820964.jpg';
const MENTAL_IMG = '/src/assets/images/course_mental_clutch_1798475821984.jpg';
const ARENA_IMG = '/src/assets/images/tournament_arena_main_1798475822164.jpg';

function futureIso(daysFromNow: number, hourUtc = 22): string {
  const d = new Date(Date.now() + daysFromNow * 86400 * 1000);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d.toISOString();
}

function pastIso(daysAgo: number): string {
  return new Date(Date.now() - daysAgo * 86400 * 1000).toISOString();
}

export function createSeedState(): DatabaseState {
  const nowIso = new Date().toISOString();
  const courses: Course[] = [
    {
      id: 'crs-plano-basico',
      slug: 'plano-basico',
      title: 'Plano Básico',
      shortDescription:
        'Ideal para quem quer mapear os próprios erros e dar o primeiro passo no competitivo.',
      fullDescription:
        'Avaliação direta e prática no X1 com o SAGAZ para identificar o que está segurando sua evolução nos mapas competitivos de Stumble Guys e sair com um plano claro de melhoria.',
      priceCents: 2500,
      difficulty: 'Iniciante',
      durationLabel: 'Plano de entrada',
      coverUrl: AIM_IMG,
      syllabus: [
        'X1 MD5 com SAGAZ',
        'Avaliação prática da sua gameplay',
        'Diagnóstico dos principais erros',
        'Direcionamento personalizado para evoluir',
      ],
      accessInstructions:
        'Após a confirmação do Pix, o agendamento da sua sessão é feito diretamente pelo Discord oficial (qyvoryn) com o identificador do pedido.',
      published: true,
      featured: true,
      createdAt: pastIso(25),
      updatedAt: nowIso,
    },
    {
      id: 'crs-plano-medio',
      slug: 'plano-medio',
      title: 'Plano Médio',
      shortDescription:
        'Para jogadores que buscam avaliação completa e estratégias reais para subir de nível no competitivo.',
      fullDescription:
        'Sessão completa de diagnóstico e correção prática no X1 MD6 com o SAGAZ. Trabalhamos leitura de jogo, posicionamento em mapas decisivos e tomada de decisão para vencer duelos com mais constância.',
      priceCents: 5000,
      difficulty: 'Intermediário',
      durationLabel: 'Recomendado',
      coverUrl: TACTICAL_IMG,
      syllabus: [
        'X1 MD6 com SAGAZ',
        'Análise completa do seu desempenho',
        'Identificação e correção de falhas',
        'Orientações sobre rotina de treino',
        'Leitura de jogo e antecipação',
        'Ajuste de posicionamento nos mapas',
        'Estratégias para vencer duelos e trocas',
      ],
      accessInstructions:
        'Após confirmação do Pix, combine o horário da sua avaliação diretamente com qyvoryn no Discord usando o identificador do pedido.',
      published: true,
      featured: true,
      createdAt: pastIso(20),
      updatedAt: nowIso,
    },
    {
      id: 'crs-plano-avancado',
      slug: 'plano-avancado',
      title: 'Plano Avançado',
      shortDescription:
        'O acompanhamento mais completo, com suporte próximo e os métodos usados pelo SAGAZ na própria evolução.',
      fullDescription:
        'Experiência individual completa com X1 MD7, chamada de voz dedicada, vídeo explicativo de aproximadamente 9 minutos com rotina de treino e acompanhamento próximo das suas correções durante a sessão.',
      priceCents: 10000,
      difficulty: 'Avançado',
      durationLabel: 'Experiência premium',
      coverUrl: MENTAL_IMG,
      syllabus: [
        'X1 MD7 com SAGAZ',
        'Tudo que está incluído no Plano Médio',
        'Explicação aprofundada sobre o competitivo',
        'Vídeo explicativo de aproximadamente 9 minutos',
        'Rotina de treino detalhada dentro do vídeo',
        'Chamada de voz dedicada para dúvidas',
        'Acompanhamento individual do seu progresso',
        'Correções em tempo real durante o treino',
        'Plano personalizado para evolução contínua',
      ],
      accessInstructions:
        'Após confirmação do Pix, chame qyvoryn no Discord com o identificador do pedido para agendar a chamada de voz e receber seu vídeo e rotina de treino.',
      published: true,
      featured: true,
      createdAt: pastIso(15),
      updatedAt: nowIso,
    },
  ];

  const tournaments: Tournament[] = [
    {
      id: 'trn-vaga-x2',
      slug: 'vaga-x2',
      title: 'Vaga X2',
      description: 'Contrate a presença do SAGAZ na sua dupla X2 para disputar o torneio.',
      coverUrl: ARENA_IMG,
      startDateIso: futureIso(30, 22),
      prizePool: 'Conforme regulamento do torneio',
      rules: [
        'Sujeito à confirmação de data e horário pelo SAGAZ.',
        'Após a confirmação do Pix, informe os detalhes da chave e horário com qyvoryn no Discord.',
        'Reserva temporária de 10 minutos durante o pagamento pendente.',
        'Em caso de incompatibilidade de agenda antes do evento, o horário é remarcado diretamente no Discord.',
      ],
      totalSlots: 12,
      registrationFeeCents: 5000,
      statusOverride: 'auto',
      published: true,
      featured: true,
      createdAt: pastIso(10),
      updatedAt: nowIso,
    },
    {
      id: 'trn-vaga-x3',
      slug: 'vaga-x3',
      title: 'Vaga X3',
      description: 'Garanta o SAGAZ no seu trio X3 para competir junto com a sua equipe.',
      coverUrl: AIM_IMG,
      startDateIso: futureIso(30, 22),
      prizePool: 'Conforme regulamento do torneio',
      rules: [
        'Sujeito à confirmação de data e horário pelo SAGAZ.',
        'Alinhamento de sala, check-in e call feito diretamente com qyvoryn no Discord.',
        'Reserva temporária de 10 minutos durante o pagamento pendente.',
        'Informe corretamente seu usuário do Discord para confirmação da vaga.',
      ],
      totalSlots: 12,
      registrationFeeCents: 5000,
      statusOverride: 'auto',
      published: true,
      featured: true,
      createdAt: pastIso(7),
      updatedAt: nowIso,
    },
    {
      id: 'trn-vaga-x4-plus',
      slug: 'vaga-x4-plus',
      title: 'Vaga X4+',
      description: 'Reserve a participação do SAGAZ em equipes X4 ou formações maiores.',
      coverUrl: TACTICAL_IMG,
      startDateIso: futureIso(30, 22),
      prizePool: 'Conforme regulamento do torneio',
      rules: [
        'Sujeito à confirmação de data e horário pelo SAGAZ.',
        'Envie o formato da equipe e o horário previsto no Discord oficial (qyvoryn).',
        'Reserva temporária de 10 minutos durante o pagamento pendente.',
        'Vaga confirmada apenas após aprovação do pagamento via Pix.',
      ],
      totalSlots: 12,
      registrationFeeCents: 5000,
      statusOverride: 'auto',
      published: true,
      featured: true,
      createdAt: pastIso(4),
      updatedAt: nowIso,
    },
  ];

  // Start with a clean slate — zero fake orders, zero revenue, zero simulated notifications
  const sampleOrders: Order[] = [];
  const notifications: DiscordNotificationLog[] = [];
  const seq = 1001;

  return {
    profile: {
      displayName: 'SAGAZ',
      subtitle: 'Pro Player de Stumble Guys • Aulas Individuais • Torneios',
      heroTagline: 'Treinamento competitivo de Stumble Guys com aulas individuais, domínio de mapas eliminatórios e contratação de vagas em torneios.',
      bio: 'Pro player competitivo de Stumble Guys focado em movimentação avançada, consistência no Block Dash e preparação para finais de torneio. Agende sua aula individual, garanta sua vaga nas próximas chaves e conecte-se direto no Discord oficial.',
      highlights: [
        { label: 'Jogo', value: 'Stumble Guys' },
        { label: 'Formato', value: 'Aulas & Torneios' },
        { label: 'Discord oficial', value: 'qyvoryn' },
        { label: 'Pagamento', value: 'Pix (10 min)' },
      ],
      photoUrl: HERO_IMG,
      socialLinks: {
        twitch: '',
        youtube: '',
        instagram: '',
        x: '',
      },
      coursesCtaLabel: 'Conhecer os cursos',
      tournamentsCtaLabel: 'Inscrever-se em torneios',
    },
    discord: {
      username: 'qyvoryn',
      ownerUserId: process.env.DISCORD_OWNER_ID || '',
      avatarUrl: HERO_IMG,
      serverInviteUrl: '',
      serverName: 'Comunidade SAGAZ',
      showOnlineStatus: false,
      statusText: 'Integração em tempo real aguardando ID do usuário',
    },
    pix: {
      providerName: process.env.PIX_PROVIDER_NAME || 'Pix direto (confirmação manual / demo)',
      pixKey: (process.env.PIX_KEY || 'sagazthekng@gmail.com').trim(),
      pixKeyType: ((process.env.PIX_KEY_TYPE || 'email').trim() as PixSettings['pixKeyType']) || 'email',
      merchantName: (process.env.PIX_MERCHANT_NAME || 'SAGAZ ESPORTS').trim(),
      merchantCity: (process.env.PIX_MERCHANT_CITY || 'SAO PAULO').trim(),
      expirationMinutes: 10,
      gatewayMode: process.env.PIX_API_KEY ? 'live' : 'demo',
    },
    courses,
    tournaments,
    orders: sampleOrders,
    notifications,
    users: [],
    nextOrderSeq: seq,
    adminAuth: null,
  };
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

class SagazStore {
  private localState?: DatabaseState;
  private readonly context = new AsyncLocalStorage<{ state: DatabaseState; dirty: boolean }>();
  private pool?: Pool;
  private mutexQueue: Promise<unknown> = Promise.resolve();

  constructor() {
    if (process.env.SAGAZ_SERVERLESS !== 'true') this.localState = this.loadFromDisk();
  }

  private get state(): DatabaseState {
    const state = this.context.getStore()?.state ?? this.localState;
    if (!state) throw new Error('Database request context required');
    return state;
  }

  // A single PostgreSQL row preserves the existing application state.
  // The transaction serializes changes across Netlify function instances.
  public async withDatabaseRequest<T>(fn: () => Promise<T>): Promise<T> {
    const databaseUrl = process.env.DATABASE_URL || process.env.NETLIFY_DB_URL || getConnectionString();
    if (!databaseUrl) throw new Error('A PostgreSQL database URL is required on Netlify');
    this.pool ??= new Pool({ connectionString: databaseUrl, max: 2 });
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(734298115)');
      await client.query('CREATE TABLE IF NOT EXISTS sagaz_app_state (id integer PRIMARY KEY, state jsonb NOT NULL)');
      const result = await client.query('SELECT state FROM sagaz_app_state WHERE id = 1 FOR UPDATE');
      const scope = { state: (result.rows[0]?.state as DatabaseState | undefined) ?? createSeedState(), dirty: !result.rows.length };
      const response = await this.context.run(scope, fn);
      if (scope.dirty) {
        await client.query(
          'INSERT INTO sagaz_app_state (id, state) VALUES (1, $1::jsonb) ON CONFLICT (id) DO UPDATE SET state = EXCLUDED.state',
          [JSON.stringify(scope.state)],
        );
      }
      await client.query('COMMIT');
      return response;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private loadFromDisk(): DatabaseState {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as DatabaseState;
        if (parsed && Array.isArray(parsed.courses) && Array.isArray(parsed.tournaments)) {
          if (!Array.isArray(parsed.users)) {
            parsed.users = [];
          }
          return parsed;
        }
      }
    } catch (err) {
      console.error('Failed to read DB file, seeding fresh state:', err);
    }
    const seeded = createSeedState();
    this.persistSync(seeded);
    return seeded;
  }

  private persistSync(data: DatabaseState): void {
    const scope = this.context.getStore();
    if (scope) {
      scope.dirty = true;
      return;
    }
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
    const tmpFile = `${DB_FILE}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DB_FILE);
  }

  /**
   * Serializes every mutating operation so concurrent requests for the last
   * tournament slot or duplicate order submissions are strictly atomic.
   */
  public withLock<T>(fn: () => Promise<T> | T): Promise<T> {
    const run = this.mutexQueue.then(() => fn(), () => fn());
    this.mutexQueue = run.catch(() => undefined);
    return run;
  }

  /**
   * Sweeps pending orders whose 10-minute Pix window has elapsed and releases
   * any held tournament slot automatically.
   */
  public sweepExpiredOrdersAndGet(nowMs = Date.now()): Order[] {
    const expiredOrders: Order[] = [];
    const nowIso = new Date(nowMs).toISOString();
    for (const order of this.state.orders) {
      const check = evaluateOrderExpiration(order, nowMs);
      if (check.changed && check.attemptId) {
        const attempt = order.attempts.find((a) => a.attemptId === check.attemptId);
        if (attempt && attempt.status === 'pending') {
          attempt.status = 'expired';
        }
        const prev = order.status;
        order.status = 'expired';
        order.slotReleased = true;
        order.updatedAtIso = nowIso;
        order.history.push({
          timestampIso: nowIso,
          fromStatus: prev,
          toStatus: 'expired',
          reason: 'Prazo de 10 minutos encerrado automaticamente pelo servidor. Vaga liberada.',
          actor: 'system',
        });
        expiredOrders.push(order);
      }
    }
    if (expiredOrders.length > 0) {
      this.persistSync(this.state);
    }
    return expiredOrders;
  }

  public sweepExpiredOrdersSync(nowMs = Date.now()): number {
    return this.sweepExpiredOrdersAndGet(nowMs).length;
  }

  public getExpectedAdminUsername(): string {
    return (process.env.ADMIN_USERNAME || 'sagaz7').trim() || 'sagaz7';
  }

  public getAuthStatus(): {
    needsBootstrap: boolean;
    envConfigured: boolean;
  } {
    const envPassword = (process.env.ADMIN_PASSWORD || '').trim();
    return {
      needsBootstrap: !envPassword && !this.state.adminAuth,
      envConfigured: Boolean(envPassword),
    };
  }

  public async bootstrapAdmin(username: string, password: string): Promise<{ ok: boolean; error?: string }> {
    return this.withLock(() => {
      const envPassword = (process.env.ADMIN_PASSWORD || '').trim();
      if (envPassword || this.state.adminAuth) {
        return { ok: false, error: 'O acesso administrativo já foi configurado.' };
      }
      const cleanUser = username.trim();
      const expectedAdmin = this.getExpectedAdminUsername();
      if (cleanUser.toLowerCase() !== expectedAdmin.toLowerCase()) {
        return {
          ok: false,
          error: 'Usuário não autorizado para configurar o painel administrativo.',
        };
      }
      if (password.length < 6 || password.length > 128) {
        return { ok: false, error: 'A senha precisa ter entre 6 e 128 caracteres.' };
      }
      this.state.adminAuth = {
        username: expectedAdmin,
        passwordHash: hashPassword(password),
        claimedAtIso: new Date().toISOString(),
      };
      this.persistSync(this.state);
      return { ok: true };
    });
  }

  public verifyAdminCredentials(username: string, password: string): boolean {
    const cleanUser = username.trim();
    const envPassword = (process.env.ADMIN_PASSWORD || '').trim();
    const expectedAdmin = this.getExpectedAdminUsername();

    if (cleanUser.toLowerCase() !== expectedAdmin.toLowerCase()) {
      return false;
    }

    if (envPassword) {
      const expectedBuf = Buffer.from(envPassword, 'utf-8');
      const providedBuf = Buffer.from(password, 'utf-8');
      if (expectedBuf.length !== providedBuf.length) return false;
      return crypto.timingSafeEqual(expectedBuf, providedBuf);
    }

    if (this.state.adminAuth) {
      return verifyPasswordHash(password, this.state.adminAuth.passwordHash);
    }

    return false;
  }

  private toPublicUser(record: UserAccountRecord): PublicUser {
    return {
      id: record.id,
      name: record.name,
      username: record.username,
      discord: record.discord,
      email: record.email,
      role: 'customer',
      createdAtIso: record.createdAtIso,
    };
  }

  public async registerCustomerAccount(input: {
    name: string;
    username: string;
    discord: string;
    email?: string;
    password: string;
  }): Promise<{ ok: true; user: PublicUser } | { ok: false; status: number; error: string }> {
    return this.withLock(() => {
      const name = input.name.trim();
      const username = input.username.trim();
      const discord = input.discord.trim().replace(/^@/, '');
      const email = (input.email || '').trim().toLowerCase();
      const password = input.password;

      if (name.length < 2 || name.length > 80) {
        return { ok: false, status: 400, error: 'Informe seu nome completo (mínimo 2 caracteres).' };
      }
      if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
        return {
          ok: false,
          status: 400,
          error: 'Usuário deve ter de 3 a 32 caracteres (letras, números, ponto, _ ou -).',
        };
      }
      if (username.toLowerCase() === this.getExpectedAdminUsername().toLowerCase()) {
        return {
          ok: false,
          status: 403,
          error: 'Este nome de usuário é reservado e não pode ser cadastrado.',
        };
      }
      if (discord.length < 2 || discord.length > 50 || /\s/.test(discord)) {
        return { ok: false, status: 400, error: 'Informe seu usuário do Discord sem espaços.' };
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { ok: false, status: 400, error: 'Informe um e-mail válido.' };
      }
      if (password.length < 6 || password.length > 128) {
        return { ok: false, status: 400, error: 'A senha deve ter entre 6 e 128 caracteres.' };
      }

      if (!Array.isArray(this.state.users)) {
        this.state.users = [];
      }

      if (this.state.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
        return { ok: false, status: 409, error: 'Este usuário já está cadastrado.' };
      }
      if (email && this.state.users.some((u) => (u.email || '').toLowerCase() === email)) {
        return { ok: false, status: 409, error: 'Este e-mail já está cadastrado.' };
      }

      const record: UserAccountRecord = {
        id: `usr-${crypto.randomBytes(6).toString('hex')}`,
        name,
        username,
        discord,
        email: email || undefined,
        passwordHash: hashPassword(password),
        createdAtIso: new Date().toISOString(),
      };
      this.state.users.unshift(record);
      this.persistSync(this.state);
      return { ok: true, user: this.toPublicUser(record) };
    });
  }

  public verifyUnifiedLogin(
    username: string,
    password: string,
  ):
    | { ok: true; user: PublicUser }
    | { ok: false; needsBootstrap?: boolean; error: string } {
    const cleanUser = username.trim();
    const expectedAdmin = this.getExpectedAdminUsername();

    if (cleanUser.toLowerCase() === expectedAdmin.toLowerCase()) {
      const status = this.getAuthStatus();
      if (status.needsBootstrap) {
        return {
          ok: false,
          needsBootstrap: true,
          error: 'Defina a senha administrativa inicial em /#/admin antes de entrar.',
        };
      }
      if (this.verifyAdminCredentials(cleanUser, password)) {
        return {
          ok: true,
          user: {
            id: 'admin-owner',
            name: this.state.profile.displayName || 'SAGAZ',
            username: expectedAdmin,
            discord: this.state.discord.username || 'qyvoryn',
            role: 'admin',
            createdAtIso: this.state.adminAuth?.claimedAtIso || new Date().toISOString(),
          },
        };
      }
      return { ok: false, error: 'Usuário ou senha inválidos.' };
    }

    const users = this.state.users ?? [];
    const found = users.find((u) => u.username.toLowerCase() === cleanUser.toLowerCase());
    if (!found || !verifyPasswordHash(password, found.passwordHash)) {
      return { ok: false, error: 'Usuário ou senha inválidos.' };
    }
    return { ok: true, user: this.toPublicUser(found) };
  }

  public getPublicUserById(userId: string): PublicUser | null {
    if (userId === 'admin-owner') {
      return {
        id: 'admin-owner',
        name: this.state.profile.displayName || 'SAGAZ',
        username: this.getExpectedAdminUsername(),
        discord: this.state.discord.username || 'qyvoryn',
        role: 'admin',
        createdAtIso: this.state.adminAuth?.claimedAtIso || new Date().toISOString(),
      };
    }
    const found = (this.state.users ?? []).find((u) => u.id === userId);
    return found ? this.toPublicUser(found) : null;
  }

  public getOrdersForUser(userId: string): Order[] {
    this.sweepExpiredOrdersSync(Date.now());
    return this.state.orders.filter((o) => o.buyerUserId === userId);
  }

  private enrichTournament(t: Tournament, nowMs: number): TournamentWithAvailability {
    const avail = computeTournamentAvailability(t, this.state.orders, nowMs);
    return { ...t, ...avail };
  }

  public getPublicPayload(): PublicSitePayload {
    const nowMs = Date.now();
    this.sweepExpiredOrdersSync(nowMs);
    const delivery = this.getDiscordDeliveryConfig();
    return {
      profile: this.state.profile,
      discord: {
        ...this.state.discord,
        botConfigured: Boolean(delivery.botToken),
        webhookConfigured: Boolean(delivery.webhookUrl),
      },
      pixMode: this.getEffectivePixMode(),
      courses: this.state.courses.filter((c) => c.published),
      tournaments: this.state.tournaments
        .filter((t) => t.published)
        .map((t) => this.enrichTournament(t, nowMs)),
      serverNowIso: new Date(nowMs).toISOString(),
    };
  }

  public getEffectivePixMode(): 'demo' | 'live' {
    const hasProviderKey = Boolean((process.env.PIX_API_KEY || '').trim());
    const hasPixKey = Boolean(this.state.pix.pixKey.trim());
    if (this.state.pix.gatewayMode === 'live' && hasProviderKey && hasPixKey) {
      return 'live';
    }
    return 'demo';
  }

  public getPublicPixDisplay(): { pixKey: string; pixKeyType: string; merchantName: string } {
    return {
      pixKey: this.state.pix.pixKey,
      pixKeyType: this.state.pix.pixKeyType,
      merchantName: this.state.pix.merchantName,
    };
  }

  public getOrderById(orderId: string): { order: Order; serverNowIso: string } | null {
    const nowMs = Date.now();
    this.sweepExpiredOrdersSync(nowMs);
    const order = this.state.orders.find((o) => o.id === orderId);
    if (!order) return null;
    return { order, serverNowIso: new Date(nowMs).toISOString() };
  }

  private buildNewAttempt(orderId: string, amountCents: number, attemptSeq: number, nowIso: string): PaymentAttempt {
    const mode = this.getEffectivePixMode();
    const attemptId = `ATT-${orderId.replace('SAG-', '')}-${attemptSeq}`;
    const expirationMinutes = this.state.pix.expirationMinutes || 10;
    const pixCode = buildPixBrCode({
      pixKey: this.state.pix.pixKey,
      merchantName: this.state.pix.merchantName,
      merchantCity: this.state.pix.merchantCity,
      amountCents,
      txId: `${orderId}${attemptSeq}`,
      mode,
    });
    return {
      attemptId,
      createdAtIso: nowIso,
      expiresAtIso: computeExpirationIso(nowIso, expirationMinutes),
      status: 'pending',
      pixCode,
      providerReference: `${mode === 'live' ? 'PIX' : 'DEMO'}-${orderId}-${attemptSeq}`,
      mode,
    };
  }

  public async createOrder(input: {
    itemType: 'course' | 'tournament';
    itemId: string;
    buyerUserId?: string;
    buyerName: string;
    buyerDiscord: string;
    buyerEmail?: string;
    clientRequestId?: string;
  }): Promise<{ ok: true; order: Order; serverNowIso: string } | { ok: false; status: number; error: string }> {
    return this.withLock(() => {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      this.sweepExpiredOrdersSync(nowMs);

      const buyerName = input.buyerName.trim();
      const buyerDiscord = input.buyerDiscord.trim().replace(/^@/, '');
      const buyerEmail = (input.buyerEmail || '').trim();

      if (buyerName.length < 2 || buyerName.length > 80) {
        return { ok: false, status: 400, error: 'Informe seu nome completo (mínimo 2 caracteres).' };
      }
      if (buyerDiscord.length < 2 || buyerDiscord.length > 50 || /\s/.test(buyerDiscord)) {
        return { ok: false, status: 400, error: 'Informe um usuário do Discord válido (sem espaços).' };
      }

      // Idempotency guard against rapid double clicks
      if (input.clientRequestId && input.clientRequestId.length >= 6) {
        const existing = this.state.orders.find((o) => o.clientRequestId === input.clientRequestId);
        if (existing) {
          return { ok: true, order: existing, serverNowIso: nowIso };
        }
      }

      let title = '';
      let amountCents = 0;

      if (input.itemType === 'course') {
        const course = this.state.courses.find((c) => c.id === input.itemId && c.published);
        if (!course) {
          return { ok: false, status: 404, error: 'Curso não encontrado ou indisponível.' };
        }
        title = course.title;
        amountCents = course.priceCents;
      } else {
        const tournament = this.state.tournaments.find((t) => t.id === input.itemId);
        if (!tournament || !tournament.published) {
          return { ok: false, status: 404, error: 'Torneio não encontrado ou indisponível.' };
        }
        const availability = canAcceptTournamentReservation(tournament, this.state.orders, nowMs);
        if (!availability.ok) {
          return { ok: false, status: 409, error: availability.reason || 'Vagas esgotadas.' };
        }
        title = tournament.title;
        amountCents = tournament.registrationFeeCents;
      }

      const seq = this.state.nextOrderSeq;
      this.state.nextOrderSeq += 1;
      const orderId = `SAG-${seq}`;

      // Free tournament registration confirms immediately without Pix charge
      if (input.itemType === 'tournament' && amountCents === 0) {
        const freeAttempt: PaymentAttempt = {
          attemptId: `ATT-${seq}-1`,
          createdAtIso: nowIso,
          expiresAtIso: nowIso,
          status: 'confirmed',
          pixCode: '',
          providerReference: `FREE-${orderId}`,
          mode: this.getEffectivePixMode(),
          paidAtIso: nowIso,
        };
        const order: Order = {
          id: orderId,
          clientRequestId: input.clientRequestId,
          itemType: 'tournament',
          itemId: input.itemId,
          itemTitle: title,
          buyerUserId: input.buyerUserId,
          buyerName,
          buyerDiscord,
          buyerEmail: buyerEmail || undefined,
          amountCents: 0,
          status: 'confirmed',
          activeAttemptId: freeAttempt.attemptId,
          attempts: [freeAttempt],
          history: [
            {
              timestampIso: nowIso,
              fromStatus: null,
              toStatus: 'confirmed',
              reason: 'Inscrição gratuita confirmada automaticamente.',
              actor: 'system',
            },
          ],
          accessGranted: false,
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
          confirmedAtIso: nowIso,
          slotReleased: false,
        };
        this.state.orders.unshift(order);
        this.persistSync(this.state);
        return { ok: true, order, serverNowIso: nowIso };
      }

      const attempt = this.buildNewAttempt(orderId, amountCents, 1, nowIso);
      const order: Order = {
        id: orderId,
        clientRequestId: input.clientRequestId,
        itemType: input.itemType,
        itemId: input.itemId,
        itemTitle: title,
        buyerUserId: input.buyerUserId,
        buyerName,
        buyerDiscord,
        buyerEmail: buyerEmail || undefined,
        amountCents,
        status: 'pending',
        activeAttemptId: attempt.attemptId,
        attempts: [attempt],
        history: [
          {
            timestampIso: nowIso,
            fromStatus: null,
            toStatus: 'pending',
            reason:
              input.itemType === 'tournament'
                ? 'Cobrança Pix gerada. Vaga reservada temporariamente por 10 minutos.'
                : 'Cobrança Pix gerada. Prazo de 10 minutos iniciado.',
            actor: 'buyer',
          },
        ],
        accessGranted: false,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
        slotReleased: false,
      };

      this.state.orders.unshift(order);
      this.persistSync(this.state);
      return { ok: true, order, serverNowIso: nowIso };
    });
  }

  public async regeneratePixAttempt(
    orderId: string,
  ): Promise<{ ok: true; order: Order; serverNowIso: string } | { ok: false; status: number; error: string }> {
    return this.withLock(() => {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      this.sweepExpiredOrdersSync(nowMs);

      const order = this.state.orders.find((o) => o.id === orderId);
      if (!order) {
        return { ok: false, status: 404, error: 'Pedido não encontrado.' };
      }
      if (order.status === 'confirmed') {
        return { ok: false, status: 409, error: 'Este pedido já está confirmado.' };
      }
      if (order.status === 'in_review') {
        return { ok: false, status: 409, error: 'Este pedido está em análise administrativa.' };
      }
      if (order.status === 'pending') {
        // Still active — return current charge so client cannot reset active timer
        return { ok: true, order, serverNowIso: nowIso };
      }

      // Re-check product/slot availability before generating new Pix
      if (order.itemType === 'course') {
        const course = this.state.courses.find((c) => c.id === order.itemId && c.published);
        if (!course) {
          return { ok: false, status: 409, error: 'Este curso não está mais disponível.' };
        }
        order.amountCents = course.priceCents;
        order.itemTitle = course.title;
      } else {
        const tournament = this.state.tournaments.find((t) => t.id === order.itemId);
        if (!tournament || !tournament.published) {
          return { ok: false, status: 409, error: 'Este torneio não está mais disponível.' };
        }
        const availability = canAcceptTournamentReservation(tournament, this.state.orders, nowMs);
        if (!availability.ok) {
          return { ok: false, status: 409, error: availability.reason || 'Vagas esgotadas no momento.' };
        }
        order.amountCents = tournament.registrationFeeCents;
        order.itemTitle = tournament.title;
      }

      const prevStatus = order.status;
      const newAttempt = this.buildNewAttempt(order.id, order.amountCents, order.attempts.length + 1, nowIso);
      order.attempts.push(newAttempt);
      order.activeAttemptId = newAttempt.attemptId;
      order.status = 'pending';
      order.slotReleased = false;
      order.updatedAtIso = nowIso;
      order.history.push({
        timestampIso: nowIso,
        fromStatus: prevStatus,
        toStatus: 'pending',
        reason: `Nova tentativa Pix (${newAttempt.attemptId}) gerada com novo prazo de 10 minutos.`,
        actor: 'buyer',
      });

      this.persistSync(this.state);
      return { ok: true, order, serverNowIso: nowIso };
    });
  }

  public async cancelOrder(
    orderId: string,
    actor: 'buyer' | 'admin' = 'buyer',
    reason = 'Pagamento cancelado.',
  ): Promise<{ ok: true; order: Order } | { ok: false; status: number; error: string }> {
    return this.withLock(() => {
      const nowIso = new Date().toISOString();
      const order = this.state.orders.find((o) => o.id === orderId);
      if (!order) return { ok: false, status: 404, error: 'Pedido não encontrado.' };
      if (order.status === 'confirmed') {
        return { ok: false, status: 409, error: 'Não é possível cancelar um pedido já confirmado.' };
      }
      const prevStatus = order.status;
      const active = getActiveAttempt(order);
      if (active && active.status === 'pending') {
        active.status = 'cancelled';
        active.cancelledAtIso = nowIso;
      }
      order.status = 'cancelled';
      order.slotReleased = true;
      order.updatedAtIso = nowIso;
      order.history.push({
        timestampIso: nowIso,
        fromStatus: prevStatus,
        toStatus: 'cancelled',
        reason,
        actor,
      });
      this.persistSync(this.state);
      return { ok: true, order };
    });
  }

  public async reportBuyerPaymentSent(
    orderId: string,
  ): Promise<{ ok: true; order: Order; changed: boolean } | { ok: false; status: number; error: string }> {
    return this.withLock(() => {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      this.sweepExpiredOrdersSync(nowMs);

      const order = this.state.orders.find((o) => o.id === orderId);
      if (!order) return { ok: false, status: 404, error: 'Pedido não encontrado.' };
      if (order.status === 'confirmed') {
        return { ok: true, order, changed: false };
      }
      if (order.status === 'in_review') {
        return { ok: true, order, changed: false };
      }
      if (order.status !== 'pending') {
        return {
          ok: false,
          status: 409,
          error: 'Esta cobrança não está mais pendente. Gere um novo Pix antes de informar o pagamento.',
        };
      }

      const active = getActiveAttempt(order);
      if (active && active.status === 'pending') {
        active.status = 'in_review';
      }
      const prevStatus = order.status;
      order.status = 'in_review';
      order.slotReleased = false;
      order.updatedAtIso = nowIso;
      order.history.push({
        timestampIso: nowIso,
        fromStatus: prevStatus,
        toStatus: 'in_review',
        reason: 'Cliente informou que realizou o Pix. Aguardando conferência e aprovação no painel.',
        actor: 'buyer',
      });
      this.persistSync(this.state);
      return { ok: true, order, changed: true };
    });
  }

  public async applyPaymentConfirmation(params: {
    orderId: string;
    attemptId?: string;
    paidAtIso?: string;
    receiptReference?: string;
    receiptUrl?: string;
    actor: 'provider' | 'admin';
  }): Promise<{
    ok: true;
    order: Order;
    shouldNotifyDiscord: boolean;
    receiptUrl?: string;
  } | { ok: false; status: number; error: string }> {
    return this.withLock(() => {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      this.sweepExpiredOrdersSync(nowMs);

      const order = this.state.orders.find((o) => o.id === params.orderId);
      if (!order) return { ok: false, status: 404, error: 'Pedido não encontrado.' };

      const targetAttempt = params.attemptId
        ? order.attempts.find((a) => a.attemptId === params.attemptId)
        : getActiveAttempt(order);

      if (!targetAttempt) {
        return { ok: false, status: 404, error: 'Tentativa de pagamento não encontrada.' };
      }

      const paidAtMs = params.paidAtIso ? new Date(params.paidAtIso).getTime() : nowMs;
      const safePaidAtMs = Number.isNaN(paidAtMs) ? nowMs : paidAtMs;

      // Admin manual resolution can explicitly confirm an in_review order
      if (params.actor === 'admin' && order.status === 'in_review') {
        const prev = order.status;
        order.status = 'confirmed';
        targetAttempt.status = 'confirmed';
        targetAttempt.paidAtIso = new Date(safePaidAtMs).toISOString();
        order.confirmedAtIso = nowIso;
        order.updatedAtIso = nowIso;
        order.slotReleased = false;
        order.receiptReference = params.receiptReference || targetAttempt.providerReference;
        if (order.itemType === 'course') {
          const course = this.state.courses.find((c) => c.id === order.itemId);
          order.accessGranted = true;
          order.accessDetails = course?.accessInstructions || 'Acesso liberado pela administração.';
        }
        order.history.push({
          timestampIso: nowIso,
          fromStatus: prev,
          toStatus: 'confirmed',
          reason: 'Pagamento em análise aprovado manualmente pelo administrador.',
          actor: 'admin',
        });
        this.persistSync(this.state);
        return {
          ok: true,
          order,
          shouldNotifyDiscord: true,
          receiptUrl: sanitizeSafeUrl(params.receiptUrl) || undefined,
        };
      }

      const outcome = evaluatePaymentConfirmation(order, targetAttempt, safePaidAtMs);
      const prevStatus = order.status;

      order.status = outcome.orderStatus;
      targetAttempt.status = outcome.attemptStatus;
      order.updatedAtIso = nowIso;
      order.slotReleased = outcome.slotReleased;

      if (params.receiptReference) {
        order.receiptReference = params.receiptReference.slice(0, 120);
      } else if (!order.receiptReference) {
        order.receiptReference = targetAttempt.providerReference;
      }

      const safeReceiptUrl = sanitizeSafeUrl(params.receiptUrl);
      if (safeReceiptUrl) {
        targetAttempt.receiptUrl = safeReceiptUrl;
      }

      if (outcome.orderStatus === 'confirmed' && prevStatus !== 'confirmed') {
        targetAttempt.paidAtIso = new Date(safePaidAtMs).toISOString();
        order.confirmedAtIso = nowIso;
        if (order.itemType === 'course') {
          const course = this.state.courses.find((c) => c.id === order.itemId);
          order.accessGranted = true;
          order.accessDetails = course?.accessInstructions || 'Acesso liberado.';
        }
      }

      if (prevStatus !== outcome.orderStatus) {
        order.history.push({
          timestampIso: nowIso,
          fromStatus: prevStatus,
          toStatus: outcome.orderStatus,
          reason: outcome.reason,
          actor: params.actor,
        });
      }

      this.persistSync(this.state);
      return {
        ok: true,
        order,
        shouldNotifyDiscord: outcome.shouldNotifyDiscord,
        receiptUrl: safeReceiptUrl || undefined,
      };
    });
  }

  public hasNotificationForDedupeKey(dedupeKey: string): boolean {
    const existingKeys = new Set(this.state.notifications.map((n) => n.dedupeKey));
    return !shouldTriggerNotification(existingKeys, dedupeKey);
  }

  public async recordNotificationLog(log: DiscordNotificationLog): Promise<void> {
    return this.withLock(() => {
      const existingIdx = this.state.notifications.findIndex((n) => n.id === log.id);
      if (existingIdx >= 0) {
        this.state.notifications[existingIdx] = log;
      } else {
        this.state.notifications.unshift(log);
      }
      this.persistSync(this.state);
    });
  }

  public getNotificationById(id: string): DiscordNotificationLog | undefined {
    return this.state.notifications.find((n) => n.id === id);
  }

  public getOrderForNotification(orderId: string): Order | undefined {
    return this.state.orders.find((o) => o.id === orderId);
  }

  public getDiscordSettings(): DiscordSettings {
    return { ...this.state.discord };
  }

  public getDiscordDeliveryConfig(): {
    username: string;
    ownerUserId: string;
    botToken: string;
    webhookUrl: string;
  } {
    const envWebhook = (process.env.DISCORD_WEBHOOK_URL || '').trim();
    const checkedEnvWebhook = envWebhook ? sanitizeDiscordWebhookUrl(envWebhook) : { ok: true as const, url: '' };
    const storedWebhook = (this.state.discordWebhookUrl || '').trim();
    return {
      username: this.state.discord.username || 'qyvoryn',
      ownerUserId: (process.env.DISCORD_OWNER_ID || this.state.discord.ownerUserId || '').trim(),
      botToken: (process.env.DISCORD_BOT_TOKEN || this.state.discordBotToken || '').trim(),
      webhookUrl: (checkedEnvWebhook.ok && checkedEnvWebhook.url) || storedWebhook,
    };
  }

  public computeAdminStats(nowMs = Date.now()): AdminStats {
    const confirmedOrders = this.state.orders.filter((o) => o.status === 'confirmed');
    const confirmedRevenueCents = confirmedOrders.reduce((acc, o) => acc + o.amountCents, 0);
    const pendingOrders = this.state.orders.filter((o) => o.status === 'pending').length;
    const expiredOrders = this.state.orders.filter((o) => o.status === 'expired').length;
    const inReviewOrders = this.state.orders.filter((o) => o.status === 'in_review').length;
    const cancelledOrders = this.state.orders.filter((o) => o.status === 'cancelled').length;

    let totalTournamentSlots = 0;
    let availableTournamentSlots = 0;
    const topTournaments = this.state.tournaments.map((t) => {
      const avail = computeTournamentAvailability(t, this.state.orders, nowMs);
      totalTournamentSlots += t.totalSlots;
      availableTournamentSlots += avail.availableSlots;
      return {
        itemId: t.id,
        title: t.title,
        registrations: avail.confirmedSlots + avail.reservedSlots,
        totalSlots: t.totalSlots,
      };
    });

    const courseMap = new Map<string, { itemId: string; title: string; sales: number; revenueCents: number }>();
    for (const c of this.state.courses) {
      courseMap.set(c.id, { itemId: c.id, title: c.title, sales: 0, revenueCents: 0 });
    }
    for (const o of confirmedOrders) {
      if (o.itemType !== 'course') continue;
      const entry = courseMap.get(o.itemId) ?? {
        itemId: o.itemId,
        title: o.itemTitle,
        sales: 0,
        revenueCents: 0,
      };
      entry.sales += 1;
      entry.revenueCents += o.amountCents;
      courseMap.set(o.itemId, entry);
    }

    const dayBuckets = new Map<string, { date: string; revenue: number; orders: number }>();
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(nowMs - i * 86400 * 1000);
      const label = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });
      dayBuckets.set(label, { date: label, revenue: 0, orders: 0 });
    }
    for (const o of confirmedOrders) {
      const d = new Date(o.confirmedAtIso ?? o.createdAtIso);
      const label = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });
      const bucket = dayBuckets.get(label);
      if (bucket) {
        bucket.revenue += Number((o.amountCents / 100).toFixed(2));
        bucket.orders += 1;
      }
    }

    return {
      totalConfirmedSales: confirmedOrders.length,
      confirmedRevenueCents,
      pendingOrders,
      expiredOrders,
      inReviewOrders,
      cancelledOrders,
      availableTournamentSlots,
      totalTournamentSlots,
      topCourses: Array.from(courseMap.values()).sort((a, b) => b.revenueCents - a.revenueCents),
      topTournaments: topTournaments.sort((a, b) => b.registrations - a.registrations),
      revenueByDay: Array.from(dayBuckets.values()),
      discordNotificationsFailed: this.state.notifications.filter((n) => n.status === 'failed').length,
      registeredUsers: (this.state.users ?? []).length,
    };
  }

  public getAdminDashboardPayload(): AdminDashboardPayload {
    const nowMs = Date.now();
    this.sweepExpiredOrdersSync(nowMs);
    const delivery = this.getDiscordDeliveryConfig();
    return {
      profile: this.state.profile,
      discord: {
        ...this.state.discord,
        botConfigured: Boolean(delivery.botToken),
        webhookConfigured: Boolean(delivery.webhookUrl),
        webhookHint: maskWebhookHint(delivery.webhookUrl),
      },
      pix: {
        ...this.state.pix,
        gatewayConfigured: Boolean((process.env.PIX_API_KEY || '').trim()),
      },
      courses: this.state.courses,
      tournaments: this.state.tournaments.map((t) => this.enrichTournament(t, nowMs)),
      orders: this.state.orders,
      notifications: this.state.notifications,
      users: (this.state.users ?? []).map((u) => this.toPublicUser(u)),
      stats: this.computeAdminStats(nowMs),
      serverNowIso: new Date(nowMs).toISOString(),
      envFlags: {
        adminPasswordFromEnv: Boolean((process.env.ADMIN_PASSWORD || '').trim()),
        pixWebhookConfigured: Boolean((process.env.PIX_WEBHOOK_SECRET || '').trim()),
        discordBotConfigured: Boolean(delivery.botToken),
        discordOwnerIdConfigured: Boolean(delivery.ownerUserId),
        discordWebhookConfigured: Boolean(delivery.webhookUrl),
      },
    };
  }

  // --- Admin CRUD Methods ---
  public async upsertCourse(input: Partial<Course> & { title: string; priceCents: number }): Promise<Course> {
    return this.withLock(() => {
      const nowIso = new Date().toISOString();
      const safeCover = sanitizeSafeUrl(input.coverUrl) || AIM_IMG;
      const slug = (input.slug || input.title)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

      const syllabus = Array.isArray(input.syllabus)
        ? input.syllabus.map((s) => String(s).trim()).filter(Boolean)
        : [];

      if (input.id) {
        const idx = this.state.courses.findIndex((c) => c.id === input.id);
        if (idx >= 0) {
          const updated: Course = {
            ...this.state.courses[idx],
            title: input.title.trim(),
            slug: slug || this.state.courses[idx].slug,
            shortDescription: (input.shortDescription ?? this.state.courses[idx].shortDescription).trim(),
            fullDescription: (input.fullDescription ?? this.state.courses[idx].fullDescription).trim(),
            priceCents: Math.max(0, Math.round(Number(input.priceCents) || 0)),
            difficulty: input.difficulty ?? this.state.courses[idx].difficulty,
            durationLabel: (input.durationLabel ?? this.state.courses[idx].durationLabel).trim(),
            coverUrl: safeCover,
            syllabus,
            accessInstructions: (input.accessInstructions ?? this.state.courses[idx].accessInstructions).trim(),
            published: input.published ?? this.state.courses[idx].published,
            featured: input.featured ?? this.state.courses[idx].featured,
            updatedAt: nowIso,
          };
          this.state.courses[idx] = updated;
          this.persistSync(this.state);
          return updated;
        }
      }

      const created: Course = {
        id: `crs-${crypto.randomBytes(4).toString('hex')}`,
        slug: slug || `curso-${Date.now()}`,
        title: input.title.trim(),
        shortDescription: (input.shortDescription || '').trim(),
        fullDescription: (input.fullDescription || input.shortDescription || '').trim(),
        priceCents: Math.max(0, Math.round(Number(input.priceCents) || 0)),
        difficulty: input.difficulty || 'Intermediário',
        durationLabel: (input.durationLabel || '4 módulos').trim(),
        coverUrl: safeCover,
        syllabus: syllabus.length > 0 ? syllabus : ['Módulo 1 — Fundamentos e diagnóstico'],
        accessInstructions: (
          input.accessInstructions || 'Após a confirmação do Pix, o acesso será liberado conforme configuração do curso.'
        ).trim(),
        published: input.published ?? true,
        featured: input.featured ?? false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      this.state.courses.unshift(created);
      this.persistSync(this.state);
      return created;
    });
  }

  public async deleteCourse(id: string): Promise<boolean> {
    return this.withLock(() => {
      const len = this.state.courses.length;
      this.state.courses = this.state.courses.filter((c) => c.id !== id);
      if (this.state.courses.length !== len) {
        this.persistSync(this.state);
        return true;
      }
      return false;
    });
  }

  public async upsertTournament(
    input: Partial<Tournament> & { title: string; startDateIso: string; totalSlots: number },
  ): Promise<TournamentWithAvailability> {
    return this.withLock(() => {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const safeCover = sanitizeSafeUrl(input.coverUrl) || ARENA_IMG;
      const slug = (input.slug || input.title)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const rules = Array.isArray(input.rules)
        ? input.rules.map((r) => String(r).trim()).filter(Boolean)
        : [];
      const totalSlots = Math.max(2, Math.min(512, Math.round(Number(input.totalSlots) || 16)));
      const feeCents = Math.max(0, Math.round(Number(input.registrationFeeCents) || 0));

      let saved: Tournament;
      if (input.id) {
        const idx = this.state.tournaments.findIndex((t) => t.id === input.id);
        if (idx >= 0) {
          saved = {
            ...this.state.tournaments[idx],
            title: input.title.trim(),
            slug: slug || this.state.tournaments[idx].slug,
            description: (input.description ?? this.state.tournaments[idx].description).trim(),
            coverUrl: safeCover,
            startDateIso: input.startDateIso,
            prizePool: (input.prizePool ?? this.state.tournaments[idx].prizePool).trim(),
            rules,
            totalSlots,
            registrationFeeCents: feeCents,
            statusOverride: input.statusOverride ?? this.state.tournaments[idx].statusOverride ?? 'auto',
            published: input.published ?? this.state.tournaments[idx].published,
            featured: input.featured ?? this.state.tournaments[idx].featured,
            updatedAt: nowIso,
          };
          this.state.tournaments[idx] = saved;
          this.persistSync(this.state);
          return this.enrichTournament(saved, nowMs);
        }
      }

      saved = {
        id: `trn-${crypto.randomBytes(4).toString('hex')}`,
        slug: slug || `torneio-${Date.now()}`,
        title: input.title.trim(),
        description: (input.description || '').trim(),
        coverUrl: safeCover,
        startDateIso: input.startDateIso,
        prizePool: (input.prizePool || 'A definir').trim(),
        rules: rules.length > 0 ? rules : ['Check-in obrigatório no Discord 30 minutos antes do início.'],
        totalSlots,
        registrationFeeCents: feeCents,
        statusOverride: input.statusOverride || 'auto',
        published: input.published ?? true,
        featured: input.featured ?? false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      this.state.tournaments.unshift(saved);
      this.persistSync(this.state);
      return this.enrichTournament(saved, nowMs);
    });
  }

  public async deleteTournament(id: string): Promise<boolean> {
    return this.withLock(() => {
      const len = this.state.tournaments.length;
      this.state.tournaments = this.state.tournaments.filter((t) => t.id !== id);
      if (this.state.tournaments.length !== len) {
        this.persistSync(this.state);
        return true;
      }
      return false;
    });
  }

  public async updateProfileSettings(input: Partial<ProfileSettings>): Promise<ProfileSettings> {
    return this.withLock(() => {
      this.state.profile = {
        ...this.state.profile,
        displayName: (input.displayName ?? this.state.profile.displayName).trim().slice(0, 40),
        subtitle: (input.subtitle ?? this.state.profile.subtitle).trim().slice(0, 120),
        heroTagline: (input.heroTagline ?? this.state.profile.heroTagline).trim().slice(0, 300),
        bio: (input.bio ?? this.state.profile.bio).trim().slice(0, 1200),
        photoUrl: sanitizeSafeUrl(input.photoUrl) || this.state.profile.photoUrl,
        coursesCtaLabel: (input.coursesCtaLabel ?? this.state.profile.coursesCtaLabel).trim().slice(0, 50),
        tournamentsCtaLabel: (input.tournamentsCtaLabel ?? this.state.profile.tournamentsCtaLabel).trim().slice(0, 50),
        highlights: Array.isArray(input.highlights)
          ? input.highlights
              .slice(0, 4)
              .map((h) => ({ label: String(h.label || '').trim().slice(0, 30), value: String(h.value || '').trim().slice(0, 40) }))
          : this.state.profile.highlights,
        socialLinks: {
          twitch: sanitizeSafeUrl(input.socialLinks?.twitch ?? this.state.profile.socialLinks.twitch),
          youtube: sanitizeSafeUrl(input.socialLinks?.youtube ?? this.state.profile.socialLinks.youtube),
          instagram: sanitizeSafeUrl(input.socialLinks?.instagram ?? this.state.profile.socialLinks.instagram),
          x: sanitizeSafeUrl(input.socialLinks?.x ?? this.state.profile.socialLinks.x),
        },
      };
      this.persistSync(this.state);
      return this.state.profile;
    });
  }

  public async updateDiscordSettings(
    input: Partial<DiscordSettings> & {
      webhookUrl?: string;
      clearWebhook?: boolean;
      botToken?: string;
      clearBotToken?: boolean;
    },
  ): Promise<{ ok: true; discord: DiscordSettings } | { ok: false; status: number; error: string }> {
    return this.withLock(() => {
      if (input.clearWebhook) {
        this.state.discordWebhookUrl = '';
      } else if (typeof input.webhookUrl === 'string' && input.webhookUrl.trim()) {
        const checked = sanitizeDiscordWebhookUrl(input.webhookUrl);
        if (!checked.ok) {
          return { ok: false, status: 400, error: checked.error };
        }
        this.state.discordWebhookUrl = checked.url;
      }

      if (input.clearBotToken) {
        this.state.discordBotToken = '';
      } else if (typeof input.botToken === 'string' && input.botToken.trim()) {
        const cleanToken = input.botToken.trim();
        if (cleanToken.length < 20 || cleanToken.length > 200 || /\s/.test(cleanToken)) {
          return { ok: false, status: 400, error: 'Token de bot do Discord inválido.' };
        }
        this.state.discordBotToken = cleanToken;
      }

      this.state.discord = {
        username: (input.username ?? this.state.discord.username).trim().replace(/^@/, '').slice(0, 40) || 'qyvoryn',
        ownerUserId: (input.ownerUserId ?? this.state.discord.ownerUserId).replace(/\D/g, '').slice(0, 24),
        avatarUrl: sanitizeSafeUrl(input.avatarUrl) || this.state.discord.avatarUrl,
        serverInviteUrl: sanitizeSafeUrl(input.serverInviteUrl ?? this.state.discord.serverInviteUrl),
        serverName: (input.serverName ?? this.state.discord.serverName).trim().slice(0, 60),
        showOnlineStatus: Boolean(input.showOnlineStatus ?? this.state.discord.showOnlineStatus),
        statusText: (input.statusText ?? this.state.discord.statusText).trim().slice(0, 120),
      };
      this.persistSync(this.state);
      const delivery = this.getDiscordDeliveryConfig();
      return {
        ok: true,
        discord: {
          ...this.state.discord,
          botConfigured: Boolean(delivery.botToken),
          webhookConfigured: Boolean(delivery.webhookUrl),
          webhookHint: maskWebhookHint(delivery.webhookUrl),
        },
      };
    });
  }

  public async updatePixSettings(input: Partial<PixSettings>): Promise<PixSettings> {
    return this.withLock(() => {
      const requestedMode = input.gatewayMode === 'live' ? 'live' : 'demo';
      this.state.pix = {
        ...this.state.pix,
        providerName: (input.providerName ?? this.state.pix.providerName).trim().slice(0, 60),
        pixKey: (input.pixKey ?? this.state.pix.pixKey).trim().slice(0, 140),
        pixKeyType: input.pixKeyType ?? this.state.pix.pixKeyType,
        merchantName: (input.merchantName ?? this.state.pix.merchantName).trim().slice(0, 25),
        merchantCity: (input.merchantCity ?? this.state.pix.merchantCity).trim().slice(0, 15),
        expirationMinutes: Math.max(5, Math.min(30, Math.round(Number(input.expirationMinutes) || 10))),
        gatewayMode: requestedMode,
      };
      this.persistSync(this.state);
      return this.state.pix;
    });
  }

  public async resetStatsAndOrders(): Promise<{ clearedOrders: number; clearedNotifications: number }> {
    return this.withLock(() => {
      const clearedOrders = this.state.orders.length;
      const clearedNotifications = this.state.notifications.length;
      this.state.orders = [];
      this.state.notifications = [];
      this.state.nextOrderSeq = 1001;
      this.persistSync(this.state);
      return { clearedOrders, clearedNotifications };
    });
  }
}

export const store = new SagazStore();
