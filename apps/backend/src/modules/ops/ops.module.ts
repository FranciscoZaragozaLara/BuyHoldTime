import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminModule } from '../admin/admin.module';
import { BacktestingModule } from '../backtesting/backtesting.module';
import { OpsAlertsService } from './ops-alerts.service';
import { SignalAlertsService } from './signal-alerts.service';
import { HealthController, OpsAdminController } from './ops.controller';

@Module({
  imports: [AuthModule, AdminModule, BacktestingModule],
  controllers: [HealthController, OpsAdminController],
  providers: [OpsAlertsService, SignalAlertsService],
})
export class OpsModule {}
