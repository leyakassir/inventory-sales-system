import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuthenticatedUser } from '../../common/authenticated-user.js';
import type { CreateProductDto } from './dto/create-product.dto.js';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateProductDto, actor: AuthenticatedUser) {
    const sku = input.sku.trim().toUpperCase();
    const name = input.name.trim();
    const prices = validatePrices(input.prices);
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const product = await transaction.product.create({
          data: {
            sku,
            name,
            description: input.description?.trim() || null,
            piecesPerCarton: input.piecesPerCarton,
            prices: {
              create: prices.map(({ currency, amount }) => ({
                currency,
                amount: new Prisma.Decimal(amount),
              })),
            },
          },
          include: { prices: true },
        });
        if (input.initialStock) {
          const warehouse = await transaction.warehouse.findFirst({
            where: { id: input.initialStock.warehouseId, isActive: true },
            select: { id: true, name: true },
          });
          if (!warehouse) throw new NotFoundException('Active warehouse not found');

          const quantityPieces = input.initialStock.quantity
            * (input.initialStock.unit === 'CARTON' ? product.piecesPerCarton : 1);
          if (!Number.isSafeInteger(quantityPieces)) {
            throw new RangeError('Initial stock quantity exceeds the supported piece count');
          }

          const movement = await transaction.stockMovement.create({
            data: {
              productId: product.id,
              warehouseId: warehouse.id,
              type: 'RECEIPT',
              quantityPieces,
              reason: 'Opening stock',
              createdById: actor.id,
            },
          });
          await transaction.stockBalance.upsert({
            where: { productId_warehouseId: { productId: product.id, warehouseId: warehouse.id } },
            create: { productId: product.id, warehouseId: warehouse.id, quantityPieces },
            update: { quantityPieces: { increment: quantityPieces } },
          });
          await transaction.auditLog.create({
            data: {
              action: 'STOCK_RECEIVED',
              entityType: 'stock_movement',
              entityId: movement.id,
              actorId: actor.id,
              metadata: {
                sku: product.sku,
                warehouse: warehouse.name,
                quantityPieces,
                enteredQuantity: input.initialStock.quantity,
                enteredUnit: input.initialStock.unit,
              },
            },
          });
        }
        await transaction.auditLog.create({
          data: {
            action: 'PRODUCT_CREATED',
            entityType: 'product',
            entityId: product.id,
            actorId: actor.id,
            metadata: { sku: product.sku },
          },
        });
        return product;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A product with this SKU already exists');
      }
      throw error;
    }
  }

  list(search?: string) {
    const term = search?.trim();
    return this.prisma.product.findMany({
      where: {
        isActive: true,
        ...(term
          ? { OR: [{ sku: { contains: term, mode: 'insensitive' } }, { name: { contains: term, mode: 'insensitive' } }] }
          : {}),
      },
      include: { prices: true },
      orderBy: { name: 'asc' },
    });
  }
}

function validatePrices(prices: CreateProductDto['prices']) {
  const currencies = new Set<string>();
  return prices.map(({ currency, amount }) => {
    if (currencies.has(currency)) {
      throw new ConflictException(`Only one ${currency} price is allowed per product`);
    }
    currencies.add(currency);
    if (!/^\d{1,15}(?:\.\d{1,4})?$/.test(amount) || new Prisma.Decimal(amount).lte(0)) {
      throw new ConflictException('Prices must be positive decimal amounts with up to four decimal places');
    }
    return { currency, amount };
  });
}
