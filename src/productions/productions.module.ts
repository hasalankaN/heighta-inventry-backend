import { Module } from '@nestjs/common';
import { StockModule } from '../stock/stock.module';
import { ProductionsController } from './productions.controller';
import { ProductionsService } from './productions.service';

@Module({ imports: [StockModule], controllers: [ProductionsController], providers: [ProductionsService] })
export class ProductionsModule {}
