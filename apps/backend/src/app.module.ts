import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { throttlerOptions } from './config/rate-limit';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { TickerModule } from './modules/ticker/infrastructure/ticker.module';
import { IndicatorModule } from './modules/indicator/infrastructure/indicator.module';
import { SubscriptionModule } from './modules/subscription/infrastructure/subscription.module';
import { AuthModule } from './modules/auth/auth.module';
import { AdminModule } from './modules/admin/admin.module';
import { MarginDebtModule } from './modules/margin-debt/margin-debt.module';
import { BacktestingModule } from './modules/backtesting/backtesting.module';
import { MarketDataModule } from './modules/market-data/market-data.module';
import { ExperimentalModule } from './modules/experimental/experimental.module';
import { OpsModule } from './modules/ops/ops.module';
import { DigestModule } from './modules/digest/digest.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot(throttlerOptions),
    PrismaModule,
    TickerModule,
    IndicatorModule,
    SubscriptionModule,
    AuthModule,
    AdminModule,
    MarginDebtModule,
    BacktestingModule,
    MarketDataModule,
    ExperimentalModule,
    OpsModule,
    DigestModule,
  ],
  controllers: [AppController],
  providers: [AppService, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}

