import { Module } from '@nestjs/common';
import { StockModule } from '../stock/stock.module';
import { ConversionsController } from './conversions.controller';
import { ConversionsService } from './conversions.service';

@Module({ imports: [StockModule], controllers: [ConversionsController], providers: [ConversionsService] })
export class ConversionsModule {}
