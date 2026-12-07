import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Product } from '../entities/product.entity';
import { Reservation } from '../entities/reservation.entity';
import { Sale } from '../entities/sale.entity';
import { StockBatch } from '../entities/stock-batch.entity';
import { SettingsModule } from '../settings/settings.module';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';

// Stock batches, the markup ladder, hand-recorded sales and the money
// summary for "own" products (documents/13-inventory-markup.md).
@Module({
  imports: [
    TypeOrmModule.forFeature([Product, StockBatch, Sale, Reservation]),
    SettingsModule,
  ],
  controllers: [InventoryController],
  providers: [InventoryService],
  exports: [InventoryService],
})
export class InventoryModule {}
