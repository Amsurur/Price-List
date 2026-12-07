import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  CreateBatchDto,
  ReceiveDto,
  SalesQueryDto,
  SellDto,
  UpdateBatchDto,
  UpdateCashDto,
} from './dto/inventory.dto';
import { InventoryService } from './inventory.service';

// Admin only: purchase costs, sales and cash never reach the storefront.
@UseGuards(JwtAuthGuard)
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  list() {
    return this.inventory.list();
  }

  @Get('summary')
  summary(@Query() query: SalesQueryDto) {
    return this.inventory.summary(query.month);
  }

  @Patch('cash')
  setCash(@Body() dto: UpdateCashDto) {
    return this.inventory.setCash(dto.cashUsdCents);
  }

  @Get('sales')
  sales(@Query() query: SalesQueryDto) {
    return this.inventory.listSales(query.month);
  }

  @Delete('sales/:id')
  @HttpCode(204)
  removeSale(@Param('id', ParseUUIDPipe) id: string) {
    return this.inventory.removeSale(id);
  }

  // Upload of a purchase sheet (Загрузка из Excel).
  @Post('receive')
  receive(@Body() dto: ReceiveDto) {
    return this.inventory.receive(dto.items);
  }

  @Get('products/:id')
  item(@Param('id', ParseUUIDPipe) id: string) {
    return this.inventory.item(id);
  }

  @Post('products/:id/batches')
  addBatch(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateBatchDto,
  ) {
    return this.inventory.addBatch(id, dto);
  }

  @Post('products/:id/sell')
  sell(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SellDto) {
    return this.inventory.sell(id, dto);
  }

  @Post('products/:id/apply-suggested')
  applySuggested(@Param('id', ParseUUIDPipe) id: string) {
    return this.inventory.applySuggested(id);
  }

  @Patch('batches/:id')
  updateBatch(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBatchDto,
  ) {
    return this.inventory.updateBatch(id, dto);
  }

  @Delete('batches/:id')
  removeBatch(@Param('id', ParseUUIDPipe) id: string) {
    return this.inventory.removeBatch(id);
  }
}
