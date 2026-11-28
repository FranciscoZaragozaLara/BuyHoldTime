import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AuthModule } from '../auth/auth.module';
import { DataFreshnessService } from './data-freshness.service';

@Module({
  imports: [AuthModule],
  controllers: [AdminController],
  providers: [DataFreshnessService],
  exports: [DataFreshnessService],
})
export class AdminModule {}
