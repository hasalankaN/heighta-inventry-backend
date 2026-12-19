import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AdminsModule } from './admins/admins.module';
import { AuthModule } from './auth/auth.module';
import { BrandsModule } from './brands/brands.module';
import { ChemicalsModule } from './chemicals/chemicals.module';
import { ConversionsModule } from './conversions/conversions.module';
import { CustomersModule } from './customers/customers.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { DatabaseModule } from './database/database.module';
import { EmailModule } from './email/email.module';
import { ItemsModule } from './items/items.module';
import { LocationsModule } from './locations/locations.module';
import { ProductionsModule } from './productions/productions.module';
import { PurchasesModule } from './purchases/purchases.module';
import { SalesModule } from './sales/sales.module';
import { StockModule } from './stock/stock.module';
import { StockMovementsModule } from './stock-movements/stock-movements.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { TransfersModule } from './transfers/transfers.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '.env.local'] }),
    DatabaseModule,
    EmailModule,
    AuthModule,
    AdminsModule,
    LocationsModule,
    BrandsModule,
    ChemicalsModule,
    ItemsModule,
    SuppliersModule,
    CustomersModule,
    StockModule,
    StockMovementsModule,
    PurchasesModule,
    SalesModule,
    TransfersModule,
    ConversionsModule,
    ProductionsModule,
    DashboardModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
