import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { join } from 'path';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AnalyticsModule } from './analytics/analytics.module';
import { AuthModule } from './auth/auth.module';
import { HealthModule } from './health/health.module';
import { InventoryModule } from './inventory/inventory.module';
import { ProductsModule } from './products/products.module';
import { ReservationsModule } from './reservations/reservations.module';
import { SettingsModule } from './settings/settings.module';
import { StudentCodesModule } from './student-codes/student-codes.module';

@Module({
  imports: [
    // Load .env from the repo root so a single file drives web + api + docker.
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const url = config.get<string>('DATABASE_URL');
        // Managed Postgres (e.g. Render's external connection string) requires
        // SSL with a self-signed chain; local/dev and internal-network
        // connections don't need it, so it's opt-in via DB_SSL.
        const ssl =
          config.get<string>('DB_SSL') === 'true'
            ? { rejectUnauthorized: false }
            : false;
        const base = {
          type: 'postgres' as const,
          autoLoadEntities: true,
          // Dev convenience only — must be off wherever real data lives,
          // since a drift between entities and the actual schema could
          // silently alter or drop columns. Production should use
          // migrations instead (documents/09-migrations.md).
          synchronize: config.get<string>('DB_SYNCHRONIZE') === 'true',
          // The app always runs from dist/, so only compiled .js (not .d.ts).
          migrations: [join(__dirname, 'migrations', '*.js')],
          // Apply pending migrations on start (production setting).
          migrationsRun: config.get<string>('DB_MIGRATIONS_RUN') === 'true',
          ssl,
        };
        if (url) {
          return { ...base, url };
        }
        return {
          ...base,
          host: config.get<string>('DB_HOST', 'localhost'),
          port: parseInt(config.get<string>('DB_PORT', '5432'), 10),
          username: config.get<string>('DB_USER', 'softclub'),
          password: config.get<string>('DB_PASSWORD', 'softclub'),
          database: config.get<string>('DB_NAME', 'softclub_store'),
        };
      },
    }),
    AuthModule,
    InventoryModule,
    HealthModule,
    ProductsModule,
    StudentCodesModule,
    ReservationsModule,
    AnalyticsModule,
    SettingsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
