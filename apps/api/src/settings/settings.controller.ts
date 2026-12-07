import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ShopSettings } from '../entities/shop-settings.entity';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TelegramService } from '../telegram/telegram.service';
import { UpdateSettingsDto } from './dto/update-settings.dto';
import { SettingsService } from './settings.service';

function publicSettings(
  settings: ShopSettings,
): Omit<ShopSettings, 'cashUsdCents'> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { cashUsdCents, ...rest } = settings;
  return rest;
}

@Controller('settings')
export class SettingsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly telegram: TelegramService,
  ) {}

  // Public — the storefront shows the address, phone and hours. Cash on hand
  // is private, so it is left out (the admin reads it from /inventory/summary).
  @Get()
  async get() {
    return publicSettings(await this.settings.get());
  }

  @UseGuards(JwtAuthGuard)
  @Patch()
  async update(@Body() dto: UpdateSettingsDto) {
    return publicSettings(await this.settings.update(dto));
  }

  // Admin sidebar card: are reservation notifications set up?
  @UseGuards(JwtAuthGuard)
  @Get('telegram-status')
  telegramStatus() {
    return this.telegram.status();
  }
}
