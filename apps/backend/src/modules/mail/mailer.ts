// Correo transaccional a usuarios (bienvenida, avisos de cuenta). SMTP genérico: sirve con Resend, Amazon SES,
// Brevo, Postmark o Gmail sin cambiar código, solo variables (en .env / .env.production; nunca en el código):
//   MAIL_SMTP_HOST, MAIL_SMTP_PORT (465 → TLS directo; 587 → STARTTLS), MAIL_SMTP_USER, MAIL_SMTP_PASS,
//   MAIL_FROM ("BuyHoldTime <hola@buyholdtime.com>"), MAIL_REPLY_TO opcional.
// Sin MAIL_* usa el SMTP de las alertas (SMTP_USER/SMTP_PASS, Gmail) como respaldo de desarrollo.
// Sin ninguno, el envío se omite (devuelve null) y el alta sigue. Los errores no incluyen la contraseña.
import * as nodemailer from 'nodemailer';

type Env = Record<string, string | undefined>;
export type MailMessage = { to: string; subject: string; text: string; html?: string; headers?: Record<string, string> };
export interface Mailer { from: string; send(msg: MailMessage): Promise<void> }

export function mailerFromEnv(env: Env = process.env, createTransport = nodemailer.createTransport): Mailer | null {
  const user = (env.MAIL_SMTP_USER ?? env.SMTP_USER)?.trim();
  const pass = env.MAIL_SMTP_PASS ?? env.SMTP_PASS;
  if (!user || !pass) return null;
  const host = (env.MAIL_SMTP_HOST ?? env.SMTP_HOST)?.trim() || 'smtp.gmail.com';
  const port = Number(env.MAIL_SMTP_PORT ?? env.SMTP_PORT ?? 465);
  const from = (env.MAIL_FROM ?? env.SMTP_FROM)?.trim() || user;
  const replyTo = env.MAIL_REPLY_TO?.trim();
  const transport = createTransport({ host, port, secure: port === 465, auth: { user, pass } });
  return {
    from,
    async send(msg) {
      try {
        await transport.sendMail({ from, to: msg.to, subject: msg.subject, text: msg.text, ...(msg.html ? { html: msg.html } : {}), ...(replyTo ? { replyTo } : {}), ...(msg.headers ? { headers: msg.headers } : {}) });
      } catch (e: any) {
        throw new Error(`Correo no enviado (${e?.code ?? e?.responseCode ?? 'error'})`);
      }
    },
  };
}
