import { alertChannels, emailChannel, telegramChannel } from './notifier';

describe('canales de alerta', () => {
  test('solo los configurados', () => {
    expect(alertChannels({})).toEqual([]);
    expect(alertChannels({ TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '1' }).map((c) => c.name)).toEqual(['telegram']);
    expect(alertChannels({ SMTP_USER: 'a@x.com', SMTP_PASS: 'p', ALERT_EMAIL_TO: 'b@x.com' }).map((c) => c.name)).toEqual(['email']);
    expect(alertChannels({ TELEGRAM_BOT_TOKEN: 't' })).toEqual([]);
  });

  test('Telegram: manda chat y texto; el error no expone el token', async () => {
    const calls: any[] = [];
    const ok = telegramChannel({ TELEGRAM_BOT_TOKEN: 'SECRETO', TELEGRAM_CHAT_ID: '42' }, (async (url: string, init: any) => { calls.push([url, JSON.parse(init.body)]); return { ok: true, status: 200 } as any; }) as any)!;
    await ok.send('Asunto', 'cuerpo');
    expect(calls[0][1]).toMatchObject({ chat_id: '42', text: 'Asunto\n\ncuerpo' });
    const bad = telegramChannel({ TELEGRAM_BOT_TOKEN: 'SECRETO', TELEGRAM_CHAT_ID: '42' }, (async () => { throw new Error('fetch failed https://api.telegram.org/botSECRETO/sendMessage'); }) as any)!;
    await expect(bad.send('a', 'b')).rejects.toThrow(/^Telegram sin conexión/);
    await bad.send('a', 'b').catch((e) => expect(String(e.message)).not.toContain('SECRETO'));
    const denied = telegramChannel({ TELEGRAM_BOT_TOKEN: 'SECRETO', TELEGRAM_CHAT_ID: '42' }, (async () => ({ ok: false, status: 401 })) as any)!;
    await expect(denied.send('a', 'b')).rejects.toThrow('Telegram respondió 401');
  });

  test('correo: Gmail SMTP por defecto (465, TLS)', async () => {
    const sent: any[] = [];
    let cfg: any;
    const ch = emailChannel({ SMTP_USER: 'a@x.com', SMTP_PASS: 'p', ALERT_EMAIL_TO: 'b@x.com' }, ((c: any) => { cfg = c; return { sendMail: async (m: any) => { sent.push(m); } }; }) as any)!;
    await ch.send('Asunto', 'cuerpo');
    expect(cfg).toMatchObject({ host: 'smtp.gmail.com', port: 465, secure: true });
    expect(sent[0]).toEqual({ from: 'a@x.com', to: 'b@x.com', subject: 'Asunto', text: 'cuerpo' });
  });
});
