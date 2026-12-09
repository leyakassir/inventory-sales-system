import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import type { PaymentMethod } from '../../../../generated/prisma/enums.js';

export class RecordPaymentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(19)
  amount!: string;

  @IsIn(['CASH', 'BANK_TRANSFER', 'MOBILE_MONEY', 'CARD', 'OTHER'])
  method!: PaymentMethod;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string;
}
