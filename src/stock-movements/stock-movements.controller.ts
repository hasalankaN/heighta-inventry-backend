import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePrivilege } from '../auth/privileges';
import { ListStockMovementsDto } from './dto/list-stock-movements.dto';
import { StockMovementsService } from './stock-movements.service';

@ApiTags('Stock Movements')
@ApiBearerAuth()
@RequirePrivilege('stock_movements')
@Controller('stock-movements')
export class StockMovementsController {
  constructor(private readonly service: StockMovementsService) {}

  @Get()
  @ApiOperation({ summary: 'Stock ledger (append-only)' })
  list(@Query() q: ListStockMovementsDto) {
    return this.service.list(q);
  }
}
