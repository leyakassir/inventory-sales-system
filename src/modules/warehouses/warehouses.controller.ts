import { Body, Controller, Get, Post } from '@nestjs/common';
import { Roles } from '../../common/roles.decorator.js';
import { CurrentUser } from '../../common/authenticated-user.js';
import type { AuthenticatedUser } from '../../common/authenticated-user.js';
import { CreateWarehouseDto } from './dto/create-warehouse.dto.js';
import { WarehousesService } from './warehouses.service.js';

@Controller('warehouses')
export class WarehousesController {
  constructor(private readonly warehousesService: WarehousesService) {}

  @Get()
  list() {
    return this.warehousesService.list();
  }

  @Roles('OWNER')
  @Post()
  create(@Body() input: CreateWarehouseDto, @CurrentUser() user: AuthenticatedUser) {
    return this.warehousesService.create(input, user);
  }
}
