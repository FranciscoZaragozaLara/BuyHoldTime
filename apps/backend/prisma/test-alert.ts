// Envía un mensaje de prueba por los canales de alerta configurados (Telegram y/o correo) con los problemas que se
// detectan ahora. En la VPS:
//   docker compose --env-file .env.production -f docker-compose.prod.yml exec -T -w /repo/apps/backend backend npx ts-node -r tsconfig-paths/register prisma/test-alert.ts
// Contexto de Nest sin el planificador: no dispara ningún cron.
import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { PrismaModule } from '../src/prisma/prisma.module';
import { OpsModule } from '../src/modules/ops/ops.module';
import { OpsAlertsService } from '../src/modules/ops/ops-alerts.service';

@Module({ imports: [PrismaModule, OpsModule] })
class AlertTestModule {}

(async () => {
  const app = await NestFactory.createApplicationContext(AlertTestModule, { logger: ['error', 'warn'] });
  try {
    const r = await app.get(OpsAlertsService).sendTest();
    console.log(`canales: ${r.channels.join(', ') || 'ninguno'} · enviado: ${r.sent.join(', ') || 'nada'}${r.errors.length ? ` · errores: ${r.errors.join('; ')}` : ''}`);
    process.exitCode = r.sent.length ? 0 : 1;
  } finally {
    await app.close();
  }
})();
