import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuthenticatedUser } from '../../common/authenticated-user.js';
import type { CreateShipmentDto } from './dto/create-shipment.dto.js';
import type { ReceiveShipmentDto } from './dto/receive-shipment.dto.js';

@Injectable()
export class ShipmentsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateShipmentDto, actor: AuthenticatedUser) {
    const productIds = input.items.map(({ productId }) => productId);
    if (new Set(productIds).size !== productIds.length) {
      throw new BadRequestException('Each product may appear only once in a shipment');
    }
    return this.prisma.$transaction(async (transaction) => {
      const [warehouse, products] = await Promise.all([
        transaction.warehouse.findFirst({ where: { id: input.warehouseId, isActive: true } }),
        transaction.product.findMany({
          where: { id: { in: productIds }, isActive: true },
          select: { id: true, piecesPerCarton: true },
        }),
      ]);
      if (!warehouse) throw new NotFoundException('Active warehouse not found');
      if (products.length !== productIds.length) throw new NotFoundException('One or more active products were not found');
      const productById = new Map(products.map((product) => [product.id, product]));
      const items = input.items.map((item) => {
        const product = productById.get(item.productId)!;
        const orderedPieces = item.unit === 'CARTON' ? item.quantity * product.piecesPerCarton : item.quantity;
        if (!Number.isSafeInteger(orderedPieces)) throw new BadRequestException('Shipment quantity exceeds the supported piece count');
        return { productId: item.productId, orderedPieces };
      });
      const shipment = await transaction.shipment.create({
        data: {
          warehouseId: warehouse.id,
          createdById: actor.id,
          supplierName: input.supplierName?.trim() || null,
          reference: input.reference?.trim() || null,
          items: { create: items },
        },
        include: { items: true },
      });
      await transaction.auditLog.create({
        data: {
          action: 'SHIPMENT_REQUESTED',
          entityType: 'shipment',
          entityId: shipment.id,
          actorId: actor.id,
          metadata: { supplierName: shipment.supplierName, reference: shipment.reference },
        },
      });
      return shipment;
    });
  }

  list() {
    return this.prisma.shipment.findMany({
      include: {
        items: { include: { product: { select: { id: true, sku: true, name: true, piecesPerCarton: true } } } },
        warehouse: { select: { id: true, name: true } },
        createdBy: { select: { id: true, name: true } },
        receivedBy: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  markShipped(id: string, actor: AuthenticatedUser) {
    return this.transition(id, 'REQUESTED', 'SHIPPED', 'SHIPMENT_SHIPPED', actor);
  }

  markInTransit(id: string, actor: AuthenticatedUser) {
    return this.transition(id, 'SHIPPED', 'IN_TRANSIT', 'SHIPMENT_IN_TRANSIT', actor);
  }

  async receive(id: string, input: ReceiveShipmentDto, actor: AuthenticatedUser) {
    const byProduct = new Map(input.items.map((item) => [item.productId, item]));
    if (byProduct.size !== input.items.length) throw new BadRequestException('Each shipment product must be reported once');
    if (input.items.some(({ damagedPieces }) => damagedPieces > 0) && !input.damageNote?.trim()) {
      throw new BadRequestException('A damage note is required when damaged pieces are reported');
    }

    return this.prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT id FROM shipments WHERE id = ${id} FOR UPDATE`;
      const shipment = await transaction.shipment.findUnique({ where: { id }, include: { items: true } });
      if (!shipment) throw new NotFoundException('Shipment not found');
      if (shipment.status !== 'IN_TRANSIT') throw new ConflictException('Only an in-transit shipment can be received');
      if (byProduct.size !== shipment.items.length || shipment.items.some((item) => !byProduct.has(item.productId))) {
        throw new BadRequestException('Report received and damaged pieces for every shipment product');
      }

      const movements: Array<{ productId: string; movementId: string; receivedPieces: number }> = [];
      for (const item of shipment.items) {
        const received = byProduct.get(item.productId)!;
        if (received.receivedPieces + received.damagedPieces > item.orderedPieces) {
          throw new BadRequestException('Received and damaged quantities cannot exceed the shipment quantity');
        }
        await transaction.shipmentItem.update({
          where: { id: item.id },
          data: { receivedPieces: received.receivedPieces, damagedPieces: received.damagedPieces },
        });
        if (received.receivedPieces === 0) continue;
        const movement = await transaction.stockMovement.create({
          data: {
            productId: item.productId,
            warehouseId: shipment.warehouseId,
            type: 'RECEIPT',
            quantityPieces: received.receivedPieces,
            reason: `Shipment received: ${shipment.reference ?? shipment.id}`,
            referenceType: 'SHIPMENT',
            referenceId: shipment.id,
            createdById: actor.id,
          },
        });
        await transaction.stockBalance.upsert({
          where: { productId_warehouseId: { productId: item.productId, warehouseId: shipment.warehouseId } },
          create: { productId: item.productId, warehouseId: shipment.warehouseId, quantityPieces: received.receivedPieces },
          update: { quantityPieces: { increment: received.receivedPieces } },
        });
        movements.push({ productId: item.productId, movementId: movement.id, receivedPieces: received.receivedPieces });
      }
      const updated = await transaction.shipment.update({
        where: { id },
        data: { status: 'RECEIVED', receivedById: actor.id, receivedAt: new Date() },
        include: { items: true },
      });
      await transaction.auditLog.create({
        data: {
          action: 'SHIPMENT_RECEIVED',
          entityType: 'shipment',
          entityId: id,
          actorId: actor.id,
          metadata: {
            damageNote: input.damageNote?.trim() || null,
            lines: updated.items.map(({ productId, orderedPieces, receivedPieces, damagedPieces }) => ({
              productId,
              orderedPieces,
              receivedPieces,
              damagedPieces,
              shortPieces: orderedPieces - receivedPieces - damagedPieces,
            })),
            movementIds: movements.map(({ movementId }) => movementId),
          },
        },
      });
      return updated;
    }, { isolationLevel: 'ReadCommitted' });
  }

  private transition(
    id: string,
    from: 'REQUESTED' | 'SHIPPED',
    to: 'SHIPPED' | 'IN_TRANSIT',
    action: string,
    actor: AuthenticatedUser,
  ) {
    return this.prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT id FROM shipments WHERE id = ${id} FOR UPDATE`;
      const shipment = await transaction.shipment.findUnique({ where: { id }, select: { status: true } });
      if (!shipment) throw new NotFoundException('Shipment not found');
      if (shipment.status !== from) throw new ConflictException(`Shipment must be ${from} before it can become ${to}`);
      const updated = await transaction.shipment.update({ where: { id }, data: { status: to } });
      await transaction.auditLog.create({
        data: { action, entityType: 'shipment', entityId: id, actorId: actor.id, metadata: { from, to } },
      });
      return updated;
    });
  }
}
