import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

class StocktakeCountDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  productId!: string;

  @IsInt()
  @Min(0)
  quantity!: number;

  @IsIn(['PIECE', 'CARTON'])
  unit!: 'PIECE' | 'CARTON';
}

export class CreateStocktakeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  warehouseId!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => StocktakeCountDto)
  items!: StocktakeCountDto[];
}
