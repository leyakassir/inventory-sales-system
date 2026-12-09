import { Body, Controller, Get, Post } from '@nestjs/common';
import { Roles } from '../../common/roles.decorator.js';
import { CurrentUser } from '../../common/authenticated-user.js';
import type { AuthenticatedUser } from '../../common/authenticated-user.js';
import { CreateWriteOffDto } from './dto/create-write-off.dto.js';
import { WriteOffsService } from './write-offs.service.js';

@Roles('OWNER')
@Controller('write-offs')
export class WriteOffsController {
  constructor(private readonly writeOffsService: WriteOffsService) {}

  @Post()
  create(@Body() input: CreateWriteOffDto, @CurrentUser() owner: AuthenticatedUser) {
    return this.writeOffsService.create(input, owner);
  }

  @Get()
  list() {
    return this.writeOffsService.list();
  }
}
