import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuthenticatedUser } from '../../common/authenticated-user.js';
import type { CreateReceiptDto } from './dto/create-receipt.dto.js';

@Injectable()
export class StockService {
  constructor(private readonly prisma: PrismaService) {}

  async receive(input: CreateReceiptDto, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (transaction) => {
      const [product, warehouse] = await Promise.all([
        transaction.product.findFirst({
          where: { id: input.productId, isActive: true },
          select: { id: true, sku: true, piecesPerCarton: true },
        }),
        transaction.warehouse.findFirst({
          where: { id: input.warehouseId, isActive: true },
          select: { id: true, name: true },
        }),
      ]);
      if (!product) throw new NotFoundException('Active product not found');
      if (!warehouse) throw new NotFoundException('Active warehouse not found');

      const quantityPieces = input.unit === 'CARTON'
        ? input.quantity * product.piecesPerCarton
        : input.quantity;
      if (!Number.isSafeInteger(quantityPieces)) {
        throw new RangeError('Receipt quantity exceeds the supported piece count');
      }

      const movement = await transaction.stockMovement.create({
        data: {
          productId: product.id,
          warehouseId: warehouse.id,
          type: 'RECEIPT',
          quantityPieces,
          reason: input.reason.trim(),
          referenceType: input.reference?.trim() ? 'SUPPLIER_REFERENCE' : null,
          referenceId: input.reference?.trim() || null,
          createdById: actor.id,
        },
      });
      await transaction.stockBalance.upsert({
        where: {
          productId_warehouseId: {
            productId: product.id,
            warehouseId: warehouse.id,
          },
        },
        create: {
          productId: product.id,
          warehouseId: warehouse.id,
          quantityPieces,
        },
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
            enteredQuantity: input.quantity,
            enteredUnit: input.unit,
          },
        },
      });
      return movement;
    });
  }

  async balances() {
    const aggregates = await this.prisma.stockMovement.groupBy({
      by: ['productId', 'warehouseId'],
      _sum: { quantityPieces: true },
      orderBy: [{ productId: 'asc' }, { warehouseId: 'asc' }],
    });
    const productIds = [...new Set(aggregates.map(({ productId }) => productId))];
    const warehouseIds = [...new Set(aggregates.map(({ warehouseId }) => warehouseId))];
    const [products, warehouses] = await Promise.all([
      this.prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true, sku: true, name: true, piecesPerCarton: true } }),
      this.prisma.warehouse.findMany({ where: { id: { in: warehouseIds } }, select: { id: true, name: true } }),
    ]);
    const productById = new Map(products.map((product) => [product.id, product]));
    const warehouseById = new Map(warehouses.map((warehouse) => [warehouse.id, warehouse]));
    return aggregates.map(({ productId, warehouseId, _sum }) => ({
      product: productById.get(productId),
      warehouse: warehouseById.get(warehouseId),
      quantityPieces: _sum.quantityPieces ?? 0,
    }));
  }

  movements() {
    return this.prisma.stockMovement.findMany({
      include: {
        product: { select: { id: true, sku: true, name: true } },
        warehouse: { select: { id: true, name: true } },
        createdBy: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}
