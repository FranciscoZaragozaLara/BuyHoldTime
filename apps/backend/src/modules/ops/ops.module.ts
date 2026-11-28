import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminModule } from '../admin/admin.module';
import { OpsAlertsService } from './ops-alerts.service';
import { HealthController, OpsAdminController } from './ops.controller';

@Module({
  imports: [AuthModule, AdminModule],
  controllers: [HealthController, OpsAdminController],
  providers: [OpsAlertsService],
})
export class OpsModule {}
