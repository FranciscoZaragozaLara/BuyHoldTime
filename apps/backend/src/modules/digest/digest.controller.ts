import { BadRequestException, Body, Controller, Get, HttpCode, Post, Query, Res, UseGuards } from '@nestjs/common';
import { AdminOrApiKeyGuard } from '../auth/guards/admin-or-api-key.guard';
import { mailerFromEnv } from '../mail/mailer';
import { EMAIL, emailLayout, ui } from '../mail/email-theme';
import { unsubscribeHeaders, unsubscribeSecret, verifyUnsubscribe } from '../mail/unsubscribe';
import { DigestService } from './digest.service';

const PAGE = {
  es: { title: 'Suscripción actualizada', ok: 'Listo: ya no recibirás el resumen diario ni otros correos de novedades de BuyHoldTime. Los correos de tu cuenta (seguridad, contraseña) seguirán llegando.', bad: 'El enlace no es válido o ya expiró.', again: 'Puedes volver a activarlo cuando quieras desde tu perfil.', home: 'Ir a BuyHoldTime', footer: 'BuyHoldTime · contenido educativo.' },
  en: { title: 'Subscription updated', ok: 'Done: you will no longer receive the daily summary or other BuyHoldTime news emails. Account emails (security, password) will still be sent.', bad: 'This link is invalid or has expired.', again: 'You can turn it back on at any time from your profile.', home: 'Go to BuyHoldTime', footer: 'BuyHoldTime · educational content.' },
} as const;

@Controller('mail')
export class DigestController {
  constructor(private readonly digest: DigestService) {}

  private async doUnsubscribe(u?: string, t?: string): Promise<boolean> {
    const secret = unsubscribeSecret();
    if (!secret || !u || !t || !verifyUnsubscribe(u, t, secret)) return false;
    return this.digest.unsubscribe(u);
  }

  /** Enlace de baja del correo: confirma con una página con la imagen del portal. */
  @Get('unsubscribe')
  async unsubscribePage(@Query('u') u: string, @Query('t') t: string, @Query('l') l: string, @Res() res: any) {
    const ok = await this.doUnsubscribe(u, t);
    const locale = l === 'en' ? 'en' : 'es';
    const c = PAGE[locale];
    const home = `${this.digest.siteUrl}/${locale}`;
    const body = ui.section(`${ui.h1(ok ? `✅ ${c.title}` : `⚠️ ${c.title}`)}${ui.p(ok ? c.ok : c.bad)}${ok ? ui.p(c.again, `color:${EMAIL.muted};font-size:13px`) : ''}${ui.button(c.home, home)}`, '28px 32px 24px');
    res.status(ok ? 200 : 400).type('html').send(emailLayout({ locale, title: c.title, preheader: c.title, tagline: '', body, footerText: c.footer, siteUrl: this.digest.siteUrl, homeUrl: home }));
  }

  /** Baja con un clic (RFC 8058): el cliente de correo hace POST sin mostrar página. */
  @Post('unsubscribe')
  @HttpCode(200)
  async unsubscribeOneClick(@Query('u') u: string, @Query('t') t: string) {
    if (!(await this.doUnsubscribe(u, t))) throw new BadRequestException('Invalid unsubscribe link');
    return { success: true };
  }

  /** Vista previa del resumen (HTML) con los datos de hoy. */
  @Get('digest/preview')
  @UseGuards(AdminOrApiKeyGuard)
  async preview(@Query('locale') locale: string, @Query('ucits') ucits: string, @Query('name') name: string, @Res() res: any) {
    const data = await this.digest.buildData();
    const msg = this.digest.render(data, { id: 'preview', name: name || 'Inversionista', locale: locale === 'en' ? 'en' : 'es', ucits: ucits === '1' });
    res.type('html').send(msg.html);
  }

  /** Envía el resumen de hoy a una dirección de prueba (sin marcar a ningún usuario como enviado). */
  @Post('digest/test')
  @UseGuards(AdminOrApiKeyGuard)
  @HttpCode(200)
  async test(@Body() body: { to?: string; locale?: string; ucits?: boolean; name?: string }) {
    if (!body?.to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.to)) throw new BadRequestException('Body requires a valid "to"');
    const mailer = mailerFromEnv();
    if (!mailer) throw new BadRequestException('Mail is not configured (MAIL_SMTP_* or SMTP_*)');
    const data = await this.digest.buildData();
    const msg = this.digest.render(data, { id: 'test', name: body.name || 'Inversionista', locale: body.locale === 'en' ? 'en' : 'es', ucits: !!body.ucits });
    await mailer.send({ to: body.to, subject: `[Prueba] ${msg.subject}`, text: msg.text, html: msg.html, headers: msg.unsub ? unsubscribeHeaders(msg.unsub) : undefined });
    return { success: true, session: data.date, subject: msg.subject };
  }

  /** Corre el envío ahora (mismas reglas que el cron; `force` ignora la verificación de datos al día). */
  @Post('digest/run')
  @UseGuards(AdminOrApiKeyGuard)
  @HttpCode(200)
  run(@Body() body: { force?: boolean }) {
    return this.digest.run({ force: !!body?.force });
  }
}
