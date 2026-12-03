import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminModule } from '../admin/admin.module';
import { BacktestingModule } from '../backtesting/backtesting.module';
import { DigestController } from './digest.controller';
import { DigestService } from './digest.service';

/** Resumen diario por correo (cron, baja con un clic, vista previa y prueba para administradores). */
@Module({
  imports: [AuthModule, AdminModule, BacktestingModule],
  controllers: [DigestController],
  providers: [DigestService],
})
export class DigestModule {}
