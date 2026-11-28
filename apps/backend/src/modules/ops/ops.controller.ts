import { Controller, Get, Post, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { FirebaseAuthGuard } from '../auth/guards/firebase-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { OpsAlertsService } from './ops-alerts.service';

/** Salud del API para un monitor externo (UptimeRobot, Better Stack…): por el proxy de Next es /backend/health. */
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async health() {
    try {
      await this.prisma.$queryRawUnsafe('SELECT 1');
    } catch {
      throw new ServiceUnavailableException({ ok: false, db: false });
    }
    return { ok: true, db: true, time: new Date().toISOString() };
  }
}

/** Alertas de operación: problemas actuales y mensaje de prueba (solo admin). */
@Controller('admin/ops')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles('ADMIN')
export class OpsAdminController {
  constructor(private readonly alerts: OpsAlertsService) {}

  @Get('problems')
  problems() { return this.alerts.problems(); }

  @Post('test-alert')
  testAlert() { return this.alerts.sendTest(); }
}
