import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import type { Currency } from '../../../../generated/prisma/enums.js';

class SaleLineDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  productId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;

  @IsIn(['PIECE', 'CARTON'])
  unit!: 'PIECE' | 'CARTON';
}

export class CreateSaleDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  warehouseId!: string;

  @IsIn(['XOF', 'USD'])
  currency!: Currency;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  customerName?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SaleLineDto)
  items!: SaleLineDto[];
}
