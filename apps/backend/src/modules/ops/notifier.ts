// Canales de las alertas de operación. Cada uno se activa solo si sus variables están definidas (en la VPS, en
// .env.production; nunca en el código):
//   Telegram: TELEGRAM_BOT_TOKEN (de @BotFather) y TELEGRAM_CHAT_ID.
//   Correo (SMTP; Gmail con contraseña de aplicación): SMTP_USER, SMTP_PASS, ALERT_EMAIL_TO y opcionales SMTP_HOST
//   (smtp.gmail.com), SMTP_PORT (465) y SMTP_FROM (= SMTP_USER).
// Los errores no incluyen el token ni la contraseña.
import * as nodemailer from 'nodemailer';

export interface AlertChannel {
  name: 'telegram' | 'email';
  send(subject: string, text: string): Promise<void>;
}

type Env = Record<string, string | undefined>;
const TELEGRAM_MAX = 4000;

export function telegramChannel(env: Env, fetchFn: typeof fetch = fetch): AlertChannel | null {
  const token = env.TELEGRAM_BOT_TOKEN?.trim(), chat = env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chat) return null;
  return {
    name: 'telegram',
    async send(subject, text) {
      const body = `${subject}\n\n${text}`.slice(0, TELEGRAM_MAX);
      let res: Response;
      try {
        res = await fetchFn(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: chat, text: body, disable_web_page_preview: true }),
          signal: AbortSignal.timeout(15000),
        });
      } catch (e: any) {
        throw new Error(`Telegram sin conexión (${e?.name ?? 'error'})`); // sin la URL: lleva el token
      }
      if (!res.ok) throw new Error(`Telegram respondió ${res.status}`);
    },
  };
}

export function emailChannel(env: Env, createTransport = nodemailer.createTransport): AlertChannel | null {
  const user = env.SMTP_USER?.trim(), pass = env.SMTP_PASS, to = env.ALERT_EMAIL_TO?.trim();
  if (!user || !pass || !to) return null;
  const port = Number(env.SMTP_PORT || 465);
  const transport = createTransport({ host: env.SMTP_HOST?.trim() || 'smtp.gmail.com', port, secure: port === 465, auth: { user, pass } });
  return {
    name: 'email',
    async send(subject, text) {
      try {
        await transport.sendMail({ from: env.SMTP_FROM?.trim() || user, to, subject, text });
      } catch (e: any) {
        throw new Error(`Correo no enviado (${e?.code ?? e?.responseCode ?? 'error'})`);
      }
    },
  };
}

/** Canales configurados en el entorno. */
export function alertChannels(env: Env = process.env): AlertChannel[] {
  return [telegramChannel(env), emailChannel(env)].filter((c): c is AlertChannel => c != null);
}
