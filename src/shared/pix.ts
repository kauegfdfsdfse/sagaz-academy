export const DEFAULT_PIX_EXPIRATION_MS = 10 * 60 * 1000;

export function formatBrl(cents: number): string {
  const safe = Number.isFinite(cents) ? cents : 0;
  return (safe / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function formatDatePtBr(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'America/Sao_Paulo',
  });
}

export function formatDateTimePtBr(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  });
}

export function formatCountdownMs(remainingMs: number): string {
  const clamped = Math.max(0, Math.floor(remainingMs / 1000));
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatLongCountdownMs(remainingMs: number): {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
} {
  if (remainingMs <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
  }
  const totalSeconds = Math.floor(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds, expired: false };
}

/**
 * Validates URLs before binding to href/src to block javascript:/data: injection.
 */
export function sanitizeSafeUrl(raw: string | undefined | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? '' : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

function stripDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 .@\-_]/g, '')
    .trim();
}

/**
 * Computes CRC16-CCITT (0xFFFF initial, polynomial 0x1021) per EMV BR Code specification.
 */
export function computePixCrc16(payloadWithoutCrcValue: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payloadWithoutCrcValue.length; i += 1) {
    crc ^= payloadWithoutCrcValue.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export interface PixPayloadInput {
  pixKey: string;
  merchantName: string;
  merchantCity: string;
  amountCents: number;
  txId: string;
  mode: 'demo' | 'live';
}

/**
 * Generates an EMV-compliant Pix BR Code copy-paste payload.
 * When mode is 'demo' or no key is configured, marks txId explicitly with DEMO prefix.
 */
export function buildPixBrCode(input: PixPayloadInput): string {
  const effectiveKey = input.pixKey.trim() || 'demo@sagaz.example';
  const cleanName = stripDiacritics(input.merchantName || 'SAGAZ ESPORTS').slice(0, 25).toUpperCase() || 'SAGAZ ESPORTS';
  const cleanCity = stripDiacritics(input.merchantCity || 'SAO PAULO').slice(0, 15).toUpperCase() || 'SAO PAULO';
  const hasRealKey = Boolean(input.pixKey.trim());
  const cleanTxIdRaw = (!hasRealKey && input.mode === 'demo' ? `DEMO${input.txId}` : input.txId)
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 25) || 'SAGAZORDER';

  const merchantAccountInfo = tlv('00', 'br.gov.bcb.pix') + tlv('01', effectiveKey);
  const amountValue = (Math.max(0, input.amountCents) / 100).toFixed(2);
  const additionalDataField = tlv('05', cleanTxIdRaw);

  const partial =
    tlv('00', '01') +
    tlv('26', merchantAccountInfo) +
    tlv('52', '0000') +
    tlv('53', '986') +
    (input.amountCents > 0 ? tlv('54', amountValue) : '') +
    tlv('58', 'BR') +
    tlv('59', cleanName) +
    tlv('60', cleanCity) +
    tlv('62', additionalDataField) +
    '6304';

  const crc = computePixCrc16(partial);
  return partial + crc;
}
