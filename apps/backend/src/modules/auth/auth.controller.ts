import { isValidApiKey } from './api-key.util';
import { isBootstrapAdmin } from './admin-bootstrap.util';
import { Controller, Get, Post, Body, UseGuards, Request, Headers, Query, Logger, UnauthorizedException, BadRequestException, ConflictException, HttpCode, HttpStatus } from '@nestjs/common';
import {
  BROKERS, EXPERIENCE, HORIZON, INSTRUMENTS, OPTIONS_EXPERIENCE, RISK_TOLERANCE, TERMS_VERSION,
  clausesFor, needsOnboarding, recommendsUcits, validateOnboarding, type Locale,
} from './onboarding';
import { mailerFromEnv } from '../mail/mailer';
import { welcomeEmail } from './welcome-email';
import { FirebaseAuthGuard, AuthenticatedUser } from './guards/firebase-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { Roles } from './decorators/roles.decorator';
import type { UserRole } from './decorators/roles.decorator';
import { FirebaseAdminService } from './firebase-admin.service';
import { PrismaService } from '../../prisma/prisma.service';
import { Role } from '@prisma/client';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly firebaseAdminService: FirebaseAdminService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('me')
  @UseGuards(FirebaseAuthGuard)
  async getProfile(@Request() req: any) {
    const user: AuthenticatedUser = req.user;
    const dbUser = await this.prisma.user.findUnique({
      where: { firebaseUid: user.uid },
    });

    return {
      uid: user.uid,
      email: user.email,
      name: user.name,
      picture: user.picture,
      role: dbUser ? dbUser.role : user.role,
      dbUser,
    };
  }

  @Post('sync')
  @UseGuards(FirebaseAuthGuard)
  @HttpCode(HttpStatus.OK)
  async syncUser(
    @Request() req: any,
    @Body('firstName') firstName?: string,
    @Body('lastName') lastName?: string,
  ) {
    const user: AuthenticatedUser = req.user;
    if (!user.email) {
      throw new BadRequestException('User email is missing in Firebase Auth token');
    }

    let assignedRole: Role = Role.FREE_USER;

    // Bootstrap del primer admin: BOOTSTRAP_ADMIN_EMAIL + correo verificado.
    const isBootstrap = isBootstrapAdmin(user.email, user.claims?.email_verified);
    if (isBootstrap) {
      assignedRole = Role.ADMIN;
    }

    // Comprobar si ya existe en la base de datos
    let dbUser = await this.prisma.user.findUnique({
      where: { firebaseUid: user.uid },
    });

    if (!dbUser) {
      // Extraer nombres si no vienen explícitamente en el body
      let parsedFirstName = firstName;
      let parsedLastName = lastName;
      if (!parsedFirstName && user.name) {
        const parts = user.name.split(' ');
        parsedFirstName = parts[0];
        parsedLastName = parts.slice(1).join(' ') || undefined;
      }

      dbUser = await this.prisma.user.create({
        data: {
          firebaseUid: user.uid,
          email: user.email.toLowerCase(),
          firstName: parsedFirstName,
          lastName: parsedLastName,
          role: assignedRole,
        },
      });

      if (assignedRole === Role.ADMIN) {
        try {
          await this.firebaseAdminService.getAuth().setCustomUserClaims(user.uid, { role: 'ADMIN' });
        } catch (err: any) {
          console.error('Error setting custom claims for initial admin:', err.message);
        }
      }
    } else if (isBootstrap && dbUser.role !== Role.ADMIN) {
      dbUser = await this.prisma.user.update({
        where: { id: dbUser.id },
        data: { role: Role.ADMIN },
      });
      try {
        await this.firebaseAdminService.getAuth().setCustomUserClaims(user.uid, { role: 'ADMIN' });
      } catch (err: any) {
        console.error('Error setting custom claims for initial admin:', err.message);
      }
    }

    return {
      success: true,
      user: dbUser,
    };
  }

  private readonly logger = new Logger(AuthController.name);

  /** Estado del cuestionario de alta y lo necesario para mostrarlo (opciones y casillas en el idioma pedido). */
  @Get('onboarding')
  @UseGuards(FirebaseAuthGuard)
  async getOnboarding(@Request() req: any, @Query('locale') locale?: string) {
    const user: AuthenticatedUser = req.user;
    const loc: Locale = locale === 'en' ? 'en' : 'es';
    const dbUser = await this.prisma.user.findUnique({ where: { firebaseUid: user.uid } });
    const last = dbUser
      ? await this.prisma.termsAcceptance.findFirst({ where: { userId: dbUser.id }, orderBy: { acceptedAt: 'desc' }, select: { version: true } })
      : null;
    return {
      needed: needsOnboarding(dbUser, last?.version ?? null),
      termsVersion: TERMS_VERSION,
      emailVerified: Boolean(user.claims?.email_verified),
      clauses: clausesFor(loc),
      options: { brokers: BROKERS, instruments: INSTRUMENTS, experience: EXPERIENCE, optionsExperience: OPTIONS_EXPERIENCE, riskTolerance: RISK_TOLERANCE, horizon: HORIZON },
      profile: dbUser && {
        displayName: dbUser.displayName || [dbUser.firstName, dbUser.lastName].filter(Boolean).join(' ') || user.name || '',
        country: dbUser.country, taxResidency: dbUser.taxResidency, taxCountry: dbUser.taxCountry,
        favoriteBroker: dbUser.favoriteBroker, brokers: dbUser.brokers, experience: dbUser.experience,
        instruments: dbUser.instruments, optionsExperience: dbUser.optionsExperience,
        riskTolerance: dbUser.riskTolerance, horizon: dbUser.horizon, marketingOptIn: dbUser.marketingOptIn,
      },
    };
  }

  /** Guarda el perfil, registra la aceptación de términos (evidencia) y envía la bienvenida la primera vez. */
  @Post('onboarding')
  @UseGuards(FirebaseAuthGuard)
  @HttpCode(HttpStatus.OK)
  async completeOnboarding(@Request() req: any, @Body() body: Record<string, unknown>) {
    const user: AuthenticatedUser = req.user;
    const v = validateOnboarding(body ?? {});
    if (!v.ok) throw new BadRequestException({ message: 'Invalid onboarding', fields: v.errors });
    const d = v.data;
    const dbUser = await this.prisma.user.findUnique({ where: { firebaseUid: user.uid } });
    if (!dbUser) throw new ConflictException('User not synced yet: call POST /auth/sync first');

    const forwarded = String(req.headers?.['x-forwarded-for'] ?? '').split(',')[0]?.trim();
    const now = new Date();
    const [updated, acceptance] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: dbUser.id },
        data: {
          displayName: d.displayName, country: d.country, taxResidency: d.taxResidency, taxCountry: d.taxCountry,
          favoriteBroker: d.favoriteBroker, brokers: d.brokers, experience: d.experience, instruments: d.instruments,
          optionsExperience: d.optionsExperience, riskTolerance: d.riskTolerance, horizon: d.horizon,
          marketingOptIn: d.marketingOptIn, onboardedAt: dbUser.onboardedAt ?? now,
          ...(dbUser.firstName ? {} : { firstName: d.displayName.split(' ')[0] }),
        },
      }),
      this.prisma.termsAcceptance.create({
        data: {
          userId: dbUser.id, version: TERMS_VERSION, locale: d.locale, clauses: d.acceptedClauses,
          ip: (forwarded || req.ip || null)?.slice(0, 64) ?? null, userAgent: String(req.headers?.['user-agent'] ?? '').slice(0, 300) || null, acceptedAt: now,
        },
      }),
    ]);

    // Bienvenida solo la primera vez; un fallo de correo no deshace el alta.
    let welcomeEmail_: 'sent' | 'skipped' | 'not_configured' | 'failed' = 'skipped';
    if (!dbUser.welcomeEmailAt) {
      const mailer = mailerFromEnv();
      if (!mailer) {
        welcomeEmail_ = 'not_configured';
        this.logger.warn('Correo de bienvenida omitido: sin MAIL_SMTP_* ni SMTP_*');
      } else {
        const site = (process.env.SITE_URL || 'https://buyholdtime.com').replace(/\/$/, '');
        const msg = welcomeEmail({
          name: d.displayName.split(' ')[0], locale: d.locale, acceptedAt: acceptance.acceptedAt, version: TERMS_VERSION,
          acceptedClauses: d.acceptedClauses, termsUrl: `${site}/${d.locale}/terms`, siteUrl: site, ucits: recommendsUcits(d.taxResidency),
        });
        try {
          await mailer.send({ to: updated.email, ...msg });
          await this.prisma.user.update({ where: { id: dbUser.id }, data: { welcomeEmailAt: new Date() } });
          welcomeEmail_ = 'sent';
        } catch (e: any) {
          welcomeEmail_ = 'failed';
          this.logger.error(`Bienvenida a ${updated.id}: ${e.message}`);
        }
      }
    }
    return { success: true, termsVersion: TERMS_VERSION, welcomeEmail: welcomeEmail_, ucits: recommendsUcits(d.taxResidency) };
  }

  @Post('set-role')
  @HttpCode(HttpStatus.OK)
  async setUserRole(
    @Body('uid') uid: string,
    @Body('role') role: UserRole,
    @Headers('x-api-key') apiKey?: string,
  ) {
    if (!isValidApiKey(apiKey)) {
      throw new UnauthorizedException('Invalid or missing x-api-key header for role management');
    }

    if (!uid || !role || !['FREE_USER', 'PRO_USER', 'ADMIN'].includes(role)) {
      throw new BadRequestException('Invalid payload. Require valid uid and role (FREE_USER, PRO_USER, ADMIN)');
    }

    try {
      await this.firebaseAdminService.getAuth().setCustomUserClaims(uid, { role });
      await this.prisma.user.updateMany({
        where: { firebaseUid: uid },
        data: { role: role as Role },
      });
      return {
        success: true,
        message: `Successfully assigned role '${role}' to user ${uid}`,
      };
    } catch (err: any) {
      throw new BadRequestException(`Failed to set custom claims: ${err.message}`);
    }
  }
}

