import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

class ShipmentReceivedLineDto {
  @IsString()
  @MaxLength(64)
  productId!: string;

  @IsInt()
  @Min(0)
  receivedPieces!: number;

  @IsInt()
  @Min(0)
  damagedPieces!: number;
}

export class ReceiveShipmentDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  damageNote?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ShipmentReceivedLineDto)
  items!: ShipmentReceivedLineDto[];
}
