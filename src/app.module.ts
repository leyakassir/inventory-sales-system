import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { createObserveModule } from '@nestjs/observe';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './database/prisma.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { ProductsModule } from './modules/products/products.module.js';
import { StockModule } from './modules/stock/stock.module.js';
import { WarehousesModule } from './modules/warehouses/warehouses.module.js';
import { SalesModule } from './modules/sales/sales.module.js';
import { StocktakeModule } from './modules/stocktake/stocktake.module.js';
import { ShipmentsModule } from './modules/shipments/shipments.module.js';
import { WriteOffsModule } from './modules/write-offs/write-offs.module.js';
import { SessionAuthGuard } from './common/session-auth.guard.js';
import { RolesGuard } from './common/roles.guard.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    ProductsModule,
    StockModule,
    WarehousesModule,
    SalesModule,
    StocktakeModule,
    ShipmentsModule,
    WriteOffsModule,
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'backend',
    }),
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: SessionAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
