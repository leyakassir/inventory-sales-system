import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/authenticated-user.js';
import type { AuthenticatedUser } from '../../common/authenticated-user.js';
import { CreateShipmentDto } from './dto/create-shipment.dto.js';
import { ReceiveShipmentDto } from './dto/receive-shipment.dto.js';
import { ShipmentsService } from './shipments.service.js';

@Controller('shipments')
export class ShipmentsController {
  constructor(private readonly shipmentsService: ShipmentsService) {}

  @Post()
  create(@Body() input: CreateShipmentDto, @CurrentUser() user: AuthenticatedUser) {
    return this.shipmentsService.create(input, user);
  }

  @Get()
  list() {
    return this.shipmentsService.list();
  }

  @Post(':id/ship')
  markShipped(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.shipmentsService.markShipped(id, user);
  }

  @Post(':id/transit')
  markInTransit(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.shipmentsService.markInTransit(id, user);
  }

  @Post(':id/receive')
  receive(
    @Param('id') id: string,
    @Body() input: ReceiveShipmentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.shipmentsService.receive(id, input, user);
  }
}
