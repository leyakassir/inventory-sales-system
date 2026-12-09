import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuthenticatedUser } from '../../common/authenticated-user.js';
import type { CreateWriteOffDto } from './dto/create-write-off.dto.js';

@Injectable()
export class WriteOffsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateWriteOffDto, owner: AuthenticatedUser) {
    const productIds = input.items.map(({ productId }) => productId);
    if (new Set(productIds).size !== productIds.length) {
      throw new BadRequestException('Each product may appear only once in a write-off');
    }

    return this.prisma.$transaction(async (transaction) => {
      const warehouse = await transaction.warehouse.findFirst({
        where: { id: input.warehouseId, isActive: true },
        select: { id: true },
      });
      if (!warehouse) throw new NotFoundException('Active warehouse not found');

      const products = await transaction.product.findMany({
        where: { id: { in: productIds }, isActive: true },
        select: { id: true, sku: true, piecesPerCarton: true },
      });
      if (products.length !== productIds.length) {
        throw new NotFoundException('One or more active products were not found');
      }
      const productById = new Map(products.map((product) => [product.id, product]));
      const quantities = input.items.map((line) => {
        const product = productById.get(line.productId)!;
        const quantityPieces = line.unit === 'CARTON'
          ? line.quantity * product.piecesPerCarton
          : line.quantity;
        if (!Number.isSafeInteger(quantityPieces)) {
          throw new BadRequestException('Write-off quantity exceeds the supported piece count');
        }
        return { product, quantityPieces };
      });

      for (const line of [...quantities].sort((a, b) => a.product.id.localeCompare(b.product.id))) {
        const changed = await transaction.stockBalance.updateMany({
          where: {
            productId: line.product.id,
            warehouseId: warehouse.id,
            quantityPieces: { gte: line.quantityPieces },
          },
          data: { quantityPieces: { decrement: line.quantityPieces } },
        });
        if (changed.count !== 1) {
          throw new ConflictException(`Insufficient stock for ${line.product.sku}`);
        }
      }

      const writeOff = await transaction.writeOff.create({
        data: {
          warehouseId: warehouse.id,
          createdById: owner.id,
          reason: input.reason.trim(),
          items: {
            create: quantities.map(({ product, quantityPieces }) => ({
              productId: product.id,
              quantityPieces,
            })),
          },
        },
        include: { items: true },
      });
      const movements = await transaction.stockMovement.createManyAndReturn({
        data: quantities.map(({ product, quantityPieces }) => ({
          productId: product.id,
          warehouseId: warehouse.id,
          type: 'WRITE_OFF' as const,
          quantityPieces: -quantityPieces,
          reason: input.reason.trim(),
          referenceType: 'WRITE_OFF',
          referenceId: writeOff.id,
          createdById: owner.id,
        })),
      });
      await transaction.auditLog.create({
        data: {
          action: 'WRITE_OFF_CREATED',
          entityType: 'write_off',
          entityId: writeOff.id,
          actorId: owner.id,
          metadata: {
            reason: writeOff.reason,
            items: quantities.map(({ product, quantityPieces }) => ({ sku: product.sku, quantityPieces })),
            movementIds: movements.map(({ id }) => id),
          },
        },
      });
      return writeOff;
    }, { isolationLevel: 'ReadCommitted' });
  }

  list() {
    return this.prisma.writeOff.findMany({
      include: {
        items: { include: { product: { select: { id: true, sku: true, name: true } } } },
        warehouse: { select: { id: true, name: true } },
        createdBy: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}
