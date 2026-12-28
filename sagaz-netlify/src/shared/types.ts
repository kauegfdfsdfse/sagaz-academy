export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'expired'
  | 'cancelled'
  | 'in_review';

export type ItemType = 'course' | 'tournament';

export type TournamentDisplayStatus =
  | 'em_breve'
  | 'abertas'
  | 'ultimas_vagas'
  | 'esgotadas'
  | 'encerradas';

export type DifficultyLevel = 'Iniciante' | 'Intermediário' | 'Avançado' | 'Competitivo';

export type NotificationStatus = 'sent' | 'failed' | 'demo_simulated' | 'retrying';

export type PixKeyType = 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria';

export type UserRole = 'admin' | 'customer';

export type DiscordNotificationEventType =
  | 'order_created'
  | 'order_new_pix'
  | 'order_payment_reported'
  | 'order_confirmed'
  | 'order_in_review'
  | 'order_cancelled'
  | 'order_expired';

export interface PublicUser {
  id: string;
  name: string;
  username: string;
  discord: string;
  email?: string;
  role: UserRole;
  createdAtIso: string;
}

export interface ProfileSettings {
  displayName: string;
  subtitle: string;
  heroTagline: string;
  bio: string;
  highlights: Array<{ label: string; value: string }>;
  photoUrl: string;
  socialLinks: {
    twitch: string;
    youtube: string;
    instagram: string;
    x: string;
  };
  coursesCtaLabel: string;
  tournamentsCtaLabel: string;
}

export interface DiscordSettings {
  username: string;
  ownerUserId: string;
  avatarUrl: string;
  serverInviteUrl: string;
  serverName: string;
  showOnlineStatus: boolean;
  statusText: string;
  botConfigured?: boolean;
  webhookConfigured?: boolean;
  webhookHint?: string;
}

export interface PixSettings {
  providerName: string;
  pixKey: string;
  pixKeyType: PixKeyType;
  merchantName: string;
  merchantCity: string;
  expirationMinutes: number;
  gatewayMode: 'demo' | 'live';
  gatewayConfigured?: boolean;
}

export interface Course {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  fullDescription: string;
  priceCents: number;
  difficulty: DifficultyLevel;
  durationLabel: string;
  coverUrl: string;
  syllabus: string[];
  accessInstructions: string;
  published: boolean;
  featured: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Tournament {
  id: string;
  slug: string;
  title: string;
  description: string;
  coverUrl: string;
  startDateIso: string;
  prizePool: string;
  rules: string[];
  totalSlots: number;
  registrationFeeCents: number;
  statusOverride?: 'auto' | 'em_breve' | 'encerradas';
  published: boolean;
  featured: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TournamentWithAvailability extends Tournament {
  confirmedSlots: number;
  reservedSlots: number;
  availableSlots: number;
  displayStatus: TournamentDisplayStatus;
}

export interface PaymentAttempt {
  attemptId: string;
  createdAtIso: string;
  expiresAtIso: string;
  status: OrderStatus;
  pixCode: string;
  providerReference: string;
  mode: 'demo' | 'live';
  paidAtIso?: string;
  receiptUrl?: string;
  cancelledAtIso?: string;
}

export interface OrderStatusEvent {
  timestampIso: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  reason: string;
  actor: 'system' | 'buyer' | 'provider' | 'admin';
}

export interface Order {
  id: string;
  clientRequestId?: string;
  itemType: ItemType;
  itemId: string;
  itemTitle: string;
  buyerUserId?: string;
  buyerName: string;
  buyerDiscord: string;
  buyerEmail?: string;
  amountCents: number;
  status: OrderStatus;
  activeAttemptId: string;
  attempts: PaymentAttempt[];
  history: OrderStatusEvent[];
  receiptReference?: string;
  accessGranted: boolean;
  accessDetails?: string;
  createdAtIso: string;
  updatedAtIso: string;
  confirmedAtIso?: string;
  slotReleased: boolean;
}

export interface DiscordNotificationLog {
  id: string;
  orderId: string;
  recipientUsername: string;
  recipientUserId: string;
  messagePreview: string;
  status: NotificationStatus;
  attemptCount: number;
  lastAttemptAtIso: string;
  errorMessage?: string;
  dedupeKey: string;
  eventType?: DiscordNotificationEventType;
}

export interface AdminStats {
  totalConfirmedSales: number;
  confirmedRevenueCents: number;
  pendingOrders: number;
  expiredOrders: number;
  inReviewOrders: number;
  cancelledOrders: number;
  availableTournamentSlots: number;
  totalTournamentSlots: number;
  topCourses: Array<{ itemId: string; title: string; sales: number; revenueCents: number }>;
  topTournaments: Array<{ itemId: string; title: string; registrations: number; totalSlots: number }>;
  revenueByDay: Array<{ date: string; revenue: number; orders: number }>;
  discordNotificationsFailed: number;
  registeredUsers?: number;
}

export interface PublicSitePayload {
  profile: ProfileSettings;
  discord: DiscordSettings;
  pixMode: 'demo' | 'live';
  courses: Course[];
  tournaments: TournamentWithAvailability[];
  serverNowIso: string;
}

export interface AdminDashboardPayload {
  profile: ProfileSettings;
  discord: DiscordSettings;
  pix: PixSettings;
  courses: Course[];
  tournaments: TournamentWithAvailability[];
  orders: Order[];
  notifications: DiscordNotificationLog[];
  users?: PublicUser[];
  stats: AdminStats;
  serverNowIso: string;
  envFlags: {
    adminPasswordFromEnv: boolean;
    pixWebhookConfigured: boolean;
    discordBotConfigured: boolean;
    discordOwnerIdConfigured: boolean;
    discordWebhookConfigured: boolean;
  };
}
