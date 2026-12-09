import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/authenticated-user.js';
import type { AuthenticatedUser } from '../../common/authenticated-user.js';
import { Roles } from '../../common/roles.decorator.js';
import { CreateStocktakeDto } from './dto/create-stocktake.dto.js';
import { StocktakeDecisionDto } from './dto/stocktake-decision.dto.js';
import { StocktakeService } from './stocktake.service.js';

@Controller('stocktakes')
export class StocktakeController {
  constructor(private readonly stocktakeService: StocktakeService) {}

  @Post()
  create(@Body() input: CreateStocktakeDto, @CurrentUser() user: AuthenticatedUser) {
    return this.stocktakeService.create(input, user);
  }

  @Get()
  list() {
    return this.stocktakeService.list();
  }

  @Roles('OWNER')
  @Post(':id/approve')
  approve(
    @Param('id') id: string,
    @Body() input: StocktakeDecisionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.stocktakeService.approve(id, input.reason, user);
  }

  @Roles('OWNER')
  @Post(':id/reject')
  reject(
    @Param('id') id: string,
    @Body() input: StocktakeDecisionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.stocktakeService.reject(id, input.reason, user);
  }
}
