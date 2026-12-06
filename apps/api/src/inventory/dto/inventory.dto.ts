import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MARKUP_STEP_MAX } from '../../common/markup';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MESSAGE = 'Дата должна быть в формате ГГГГ-ММ-ДД';
const MAX_QTY = 10000;
// $1,000,000 in cents — catches a typo like an extra zero row of zeros.
const MAX_CENTS = 100_000_000;

class MarkupStepsField {
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(12)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(MARKUP_STEP_MAX, { each: true })
  markupSteps?: number[];
}

// A delivery: when it came, how many, at what cost per unit. The ladder
// defaults to the product's; pass one to change it for this batch only
// (e.g. start at 40% instead of 50%).
export class CreateBatchDto extends MarkupStepsField {
  @Matches(DAY, { message: DAY_MESSAGE })
  @IsISO8601({ strict: true }, { message: DAY_MESSAGE })
  receivedAt: string;

  @IsInt()
  @Min(1)
  @Max(MAX_QTY)
  qty: number;

  @IsInt()
  @Min(0)
  @Max(MAX_CENTS)
  costUsdCents: number;
}

// Fix a typo in a batch. Changing qtyIn moves qtyLeft by the same amount.
export class UpdateBatchDto extends MarkupStepsField {
  @IsOptional()
  @Matches(DAY, { message: DAY_MESSAGE })
  @IsISO8601({ strict: true }, { message: DAY_MESSAGE })
  receivedAt?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_QTY)
  qtyIn?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_CENTS)
  costUsdCents?: number;
}

export class SellDto {
  @IsInt()
  @Min(1)
  @Max(MAX_QTY)
  qty: number;

  // What the customer paid per unit, US cents.
  @IsInt()
  @Min(0)
  @Max(MAX_CENTS)
  unitPriceUsdCents: number;

  // Defaults to today.
  @IsOptional()
  @Matches(DAY, { message: DAY_MESSAGE })
  @IsISO8601({ strict: true }, { message: DAY_MESSAGE })
  soldAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;

  // The picked-up reservation this sale is for, if any.
  @IsOptional()
  @IsUUID()
  reservationId?: string;
}

export class UpdateCashDto {
  @IsInt()
  @Min(0)
  @Max(MAX_CENTS * 100)
  cashUsdCents: number;
}

export class SalesQueryDto {
  // 'YYYY-MM'; defaults to the current month.
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'Месяц — в формате ГГГГ-ММ' })
  month?: string;
}
