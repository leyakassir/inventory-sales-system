import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/authenticated-user.js';
import type { AuthenticatedUser } from '../../common/authenticated-user.js';
import { CreateSaleDto } from './dto/create-sale.dto.js';
import { RecordPaymentDto } from './dto/record-payment.dto.js';
import { SalesService } from './sales.service.js';

@Controller('sales')
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Post()
  create(@Body() input: CreateSaleDto, @CurrentUser() user: AuthenticatedUser) {
    return this.salesService.create(input, user);
  }

  @Get()
  list() {
    return this.salesService.list();
  }

  @Post(':saleId/payments')
  recordPayment(
    @Param('saleId') saleId: string,
    @Body() input: RecordPaymentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.salesService.recordPayment(saleId, input, user);
  }
}
