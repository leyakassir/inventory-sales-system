import {
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  IsInt,
  IsIn,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

class ShipmentLineDto {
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

export class CreateShipmentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  warehouseId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  supplierName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ShipmentLineDto)
  items!: ShipmentLineDto[];
}
