import { IsIn, IsInt, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';

export class CreateReceiptDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  productId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(64)
  warehouseId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;

  @IsIn(['PIECE', 'CARTON'])
  unit!: 'PIECE' | 'CARTON';

  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;

  @IsString()
  @MaxLength(120)
  @IsOptional()
  reference?: string;
}
