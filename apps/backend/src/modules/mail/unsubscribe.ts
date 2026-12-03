// Baja de correos recurrentes con un clic: token HMAC del id del usuario (sin estado). Secreto en
// MAIL_UNSUBSCRIBE_SECRET (respaldo: SYNC_API_KEY). Gmail/Yahoo exigen List-Unsubscribe + One-Click (RFC 8058)
// a los remitentes masivos.
import { createHmac, timingSafeEqual } from 'crypto';

type Env = Record<string, string | undefined>;

export function unsubscribeSecret(env: Env = process.env): string | null {
  return env.MAIL_UNSUBSCRIBE_SECRET?.trim() || env.SYNC_API_KEY?.trim() || null;
}

export function unsubscribeToken(userId: string, secret: string): string {
  return createHmac('sha256', secret).update(`unsubscribe:${userId}`).digest('base64url').slice(0, 32);
}

export function verifyUnsubscribe(userId: string, token: string, secret: string): boolean {
  if (!userId || !token) return false;
  const a = Buffer.from(unsubscribeToken(userId, secret));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** URL pública de baja (la sirve el backend detrás de /backend en producción). */
export function unsubscribeUrl(apiBase: string, userId: string, secret: string, locale = 'es'): string {
  return `${apiBase.replace(/\/$/, '')}/mail/unsubscribe?u=${encodeURIComponent(userId)}&t=${unsubscribeToken(userId, secret)}&l=${locale === 'en' ? 'en' : 'es'}`;
}

/** Encabezados de baja con un clic para el mensaje. */
export const unsubscribeHeaders = (url: string) => ({ 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
