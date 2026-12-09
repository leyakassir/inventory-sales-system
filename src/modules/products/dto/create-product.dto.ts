import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import type { Currency } from '../../../../generated/prisma/enums.js';

class ProductPriceDto {
  @IsIn(['XOF', 'USD'])
  currency!: Currency;

  @IsString()
  @MinLength(1)
  @MaxLength(19)
  amount!: string;
}

class InitialStockDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  warehouseId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  quantity!: number;

  @IsIn(['PIECE', 'CARTON'])
  unit!: 'PIECE' | 'CARTON';
}

export class CreateProductDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  sku!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(160)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  piecesPerCarton!: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ProductPriceDto)
  prices!: ProductPriceDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => InitialStockDto)
  initialStock?: InitialStockDto;
}
