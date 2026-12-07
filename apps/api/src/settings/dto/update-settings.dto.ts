import { Transform } from 'class-transformer';
import { RATE_MAX_X100, RATE_MIN_X100 } from '../../common/pricing';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

// Empty strings clear a field (stored as null).
const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? null : value;

export class UpdateSettingsDto {
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(300)
  address?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(50)
  phone?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().replace(/^@/, '') || null : value,
  )
  @IsString()
  @Matches(/^[A-Za-z0-9_]{3,32}$/, {
    message: 'Telegram: только латиница, цифры и _, без @',
  })
  telegram?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(200)
  hours?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  holdDays?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(90)
  studentDiscount?: number;

  // Somoni per $1 ×100 (9.70 → 970). Bounded to catch typos like 97.
  @IsOptional()
  @IsInt()
  @Min(RATE_MIN_X100, { message: 'Курс — от 5 до 20 сомони за $1' })
  @Max(RATE_MAX_X100, { message: 'Курс — от 5 до 20 сомони за $1' })
  usdRateX100?: number;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(500)
  @Matches(/^https?:\/\//, {
    message: 'Ссылка на карту должна начинаться с http',
  })
  mapUrl?: string | null;
}
