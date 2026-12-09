import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/authenticated-user.js';
import type { AuthenticatedUser } from '../../common/authenticated-user.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { ListProductsQueryDto } from './list-products-query.dto.js';
import { ProductsService } from './products.service.js';

@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Post()
  create(@Body() input: CreateProductDto, @CurrentUser() user: AuthenticatedUser) {
    return this.productsService.create(input, user);
  }

  @Get()
  list(@Query() query: ListProductsQueryDto) {
    return this.productsService.list(query.search);
  }
}
