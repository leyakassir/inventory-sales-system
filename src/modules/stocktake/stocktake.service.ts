import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuthenticatedUser } from '../../common/authenticated-user.js';
import type { CreateStocktakeDto } from './dto/create-stocktake.dto.js';

@Injectable()
export class StocktakeService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateStocktakeDto, actor: AuthenticatedUser) {
    const productIds = input.items.map(({ productId }) => productId);
    if (new Set(productIds).size !== productIds.length) {
      throw new BadRequestException('Each product may appear only once in a stocktake');
    }

    return this.prisma.$transaction(async (transaction) => {
      const warehouse = await transaction.warehouse.findFirst({
        where: { id: input.warehouseId, isActive: true },
        select: { id: true },
      });
      if (!warehouse) throw new NotFoundException('Active warehouse not found');

      const products = await transaction.product.findMany({
        where: { id: { in: productIds }, isActive: true },
        select: { id: true, piecesPerCarton: true },
      });
      if (products.length !== productIds.length) {
        throw new NotFoundException('One or more active products were not found');
      }
      const productById = new Map(products.map((product) => [product.id, product]));
      const counts = input.items.map((item) => {
        const product = productById.get(item.productId)!;
        const countedPieces = item.unit === 'CARTON'
          ? item.quantity * product.piecesPerCarton
          : item.quantity;
        if (!Number.isSafeInteger(countedPieces)) {
          throw new BadRequestException('Count exceeds the supported piece quantity');
        }
        return { productId: item.productId, countedPieces };
      });

      const expectedBalances = await transaction.stockBalance.findMany({
        where: { warehouseId: warehouse.id, productId: { in: productIds } },
        select: { productId: true, quantityPieces: true },
      });
      const expectedByProduct = new Map(expectedBalances.map((balance) => [balance.productId, balance.quantityPieces]));
      const stocktake = await transaction.stocktake.create({
        data: {
          warehouseId: warehouse.id,
          requestedById: actor.id,
          reason: input.reason.trim(),
          items: {
            create: counts.map(({ productId, countedPieces }) => {
              const expectedPieces = expectedByProduct.get(productId) ?? 0;
              return {
                productId,
                expectedPieces,
                countedPieces,
                adjustmentPieces: countedPieces - expectedPieces,
              };
            }),
          },
        },
        include: { items: true },
      });
      await transaction.auditLog.create({
        data: {
          action: 'STOCKTAKE_REQUESTED',
          entityType: 'stocktake',
          entityId: stocktake.id,
          actorId: actor.id,
          metadata: { reason: stocktake.reason, itemCount: stocktake.items.length },
        },
      });
      return stocktake;
    }, { isolationLevel: 'Serializable' });
  }

  list() {
    return this.prisma.stocktake.findMany({
      include: {
        items: { include: { product: { select: { id: true, sku: true, name: true } } } },
        warehouse: { select: { id: true, name: true } },
        requestedBy: { select: { id: true, name: true } },
        decidedBy: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async approve(id: string, reason: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT id FROM stocktakes WHERE id = ${id} FOR UPDATE`;
      const stocktake = await transaction.stocktake.findUnique({
        where: { id },
        include: { items: true },
      });
      if (!stocktake) throw new NotFoundException('Stocktake not found');
      if (stocktake.status !== 'PENDING') throw new ConflictException('Stocktake has already been decided');

      for (const item of [...stocktake.items].sort((a, b) => a.productId.localeCompare(b.productId))) {
        if (item.adjustmentPieces === 0) continue;
        if (item.adjustmentPieces > 0) {
          await transaction.stockBalance.upsert({
            where: { productId_warehouseId: { productId: item.productId, warehouseId: stocktake.warehouseId } },
            create: {
              productId: item.productId,
              warehouseId: stocktake.warehouseId,
              quantityPieces: item.adjustmentPieces,
            },
            update: { quantityPieces: { increment: item.adjustmentPieces } },
          });
        } else {
          const changed = await transaction.stockBalance.updateMany({
            where: {
              productId: item.productId,
              warehouseId: stocktake.warehouseId,
              quantityPieces: { gte: Math.abs(item.adjustmentPieces) },
            },
            data: { quantityPieces: { decrement: Math.abs(item.adjustmentPieces) } },
          });
          if (changed.count !== 1) {
            throw new ConflictException('Current stock changed and cannot safely apply this stocktake');
          }
        }
        await transaction.stockMovement.create({
          data: {
            productId: item.productId,
            warehouseId: stocktake.warehouseId,
            type: 'ADJUSTMENT',
            quantityPieces: item.adjustmentPieces,
            reason: `Approved stocktake: ${reason.trim()}`,
            referenceType: 'STOCKTAKE',
            referenceId: stocktake.id,
            createdById: actor.id,
          },
        });
      }

      const updated = await transaction.stocktake.update({
        where: { id },
        data: {
          status: 'APPROVED',
          decisionNote: reason.trim(),
          decidedById: actor.id,
          decidedAt: new Date(),
        },
        include: { items: true },
      });
      await transaction.auditLog.create({
        data: {
          action: 'STOCKTAKE_APPROVED',
          entityType: 'stocktake',
          entityId: id,
          actorId: actor.id,
          metadata: { reason: reason.trim(), adjustments: updated.items.length },
        },
      });
      return updated;
    }, { isolationLevel: 'ReadCommitted' });
  }

  async reject(id: string, reason: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT id FROM stocktakes WHERE id = ${id} FOR UPDATE`;
      const current = await transaction.stocktake.findUnique({ where: { id }, select: { status: true } });
      if (!current) throw new NotFoundException('Stocktake not found');
      if (current.status !== 'PENDING') throw new ConflictException('Stocktake has already been decided');
      const updated = await transaction.stocktake.update({
        where: { id },
        data: {
          status: 'REJECTED',
          decisionNote: reason.trim(),
          decidedById: actor.id,
          decidedAt: new Date(),
        },
      });
      await transaction.auditLog.create({
        data: {
          action: 'STOCKTAKE_REJECTED',
          entityType: 'stocktake',
          entityId: id,
          actorId: actor.id,
          metadata: { reason: reason.trim() },
        },
      });
      return updated;
    });
  }
}
