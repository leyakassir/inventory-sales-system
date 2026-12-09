import { Body, Controller, Get, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/authenticated-user.js';
import type { AuthenticatedUser } from '../../common/authenticated-user.js';
import { CreateReceiptDto } from './dto/create-receipt.dto.js';
import { StockService } from './stock.service.js';

@Controller('stock')
export class StockController {
  constructor(private readonly stockService: StockService) {}

  @Post('receipts')
  receive(@Body() input: CreateReceiptDto, @CurrentUser() user: AuthenticatedUser) {
    return this.stockService.receive(input, user);
  }

  @Get()
  balances() {
    return this.stockService.balances();
  }

  @Get('movements')
  movements() {
    return this.stockService.movements();
  }
}
