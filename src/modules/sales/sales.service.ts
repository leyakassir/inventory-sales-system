import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuthenticatedUser } from '../../common/authenticated-user.js';
import type { CreateSaleDto } from './dto/create-sale.dto.js';
import type { RecordPaymentDto } from './dto/record-payment.dto.js';

@Injectable()
export class SalesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateSaleDto, actor: AuthenticatedUser) {
    const productIds = input.items.map(({ productId }) => productId);
    if (new Set(productIds).size !== productIds.length) {
      throw new BadRequestException('A product can only appear once in a sale');
    }

    return this.prisma.$transaction(async (transaction) => {
      const warehouse = await transaction.warehouse.findFirst({
        where: { id: input.warehouseId, isActive: true },
        select: { id: true },
      });
      if (!warehouse) throw new NotFoundException('Active warehouse not found');

      const products = await transaction.product.findMany({
        where: { id: { in: productIds }, isActive: true },
        include: { prices: { where: { currency: input.currency } } },
      });
      const productById = new Map(products.map((product) => [product.id, product]));
      for (const item of input.items) {
        const product = productById.get(item.productId);
        if (!product) throw new NotFoundException(`Active product ${item.productId} not found`);
        if (!product.prices[0]) {
          throw new BadRequestException(`Product ${product.sku} has no ${input.currency} price`);
        }
      }

      const requiredByProduct = input.items.map((item) => {
        const product = productById.get(item.productId)!;
        const quantityPieces = item.unit === 'CARTON'
          ? item.quantity * product.piecesPerCarton
          : item.quantity;
        if (!Number.isSafeInteger(quantityPieces) || quantityPieces < 1) {
          throw new BadRequestException('Sale quantity exceeds the supported piece count');
        }
        return { item, product, quantityPieces, unitPrice: product.prices[0]!.amount };
      });

      for (const line of [...requiredByProduct].sort((a, b) => a.product.id.localeCompare(b.product.id))) {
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

      const saleLines = requiredByProduct.map(({ product, quantityPieces, unitPrice }) => ({
        productId: product.id,
        quantityPieces,
        unitPrice,
        lineTotal: unitPrice.mul(quantityPieces),
      }));
      const totalAmount = saleLines.reduce(
        (total, line) => total.add(line.lineTotal),
        new Prisma.Decimal(0),
      );
      const sale = await transaction.sale.create({
        data: {
          warehouseId: warehouse.id,
          createdById: actor.id,
          currency: input.currency,
          totalAmount,
          customerName: input.customerName?.trim() || null,
          items: { create: saleLines },
        },
        include: { items: true },
      });

      await transaction.stockMovement.createMany({
        data: requiredByProduct.map(({ product, quantityPieces }) => ({
          productId: product.id,
          warehouseId: warehouse.id,
          type: 'SALE' as const,
          quantityPieces: -quantityPieces,
          reason: 'Sale',
          referenceType: 'SALE',
          referenceId: sale.id,
          createdById: actor.id,
        })),
      });
      await transaction.auditLog.create({
        data: {
          action: 'SALE_COMPLETED',
          entityType: 'sale',
          entityId: sale.id,
          actorId: actor.id,
          metadata: {
            currency: input.currency,
            totalAmount: totalAmount.toString(),
            lines: requiredByProduct.length,
          },
        },
      });
      return withPaymentSummary(sale, []);
    }, { isolationLevel: 'ReadCommitted' });
  }

  async recordPayment(saleId: string, input: RecordPaymentDto, actor: AuthenticatedUser) {
    if (!/^\d{1,15}(?:\.\d{1,4})?$/.test(input.amount)) {
      throw new BadRequestException('Payment amount must be a positive decimal with up to four decimal places');
    }
    const amount = new Prisma.Decimal(input.amount);
    if (!amount.gt(0)) throw new BadRequestException('Payment amount must be greater than zero');

    return this.prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT id FROM sales WHERE id = ${saleId} FOR UPDATE`;
      const sale = await transaction.sale.findUnique({
        where: { id: saleId },
        include: { payments: true },
      });
      if (!sale) throw new NotFoundException('Sale not found');
      if (sale.status !== 'COMPLETED') throw new ConflictException('Payments can only be recorded for completed sales');

      const paid = sale.payments.reduce((total, payment) => total.add(payment.amount), new Prisma.Decimal(0));
      if (paid.add(amount).gt(sale.totalAmount)) {
        throw new ConflictException('Payment exceeds the outstanding sale balance');
      }

      const payment = await transaction.payment.create({
        data: {
          saleId: sale.id,
          amount,
          method: input.method,
          reference: input.reference?.trim() || null,
          receivedById: actor.id,
        },
      });
      const updatedPaid = paid.add(amount);
      await transaction.auditLog.create({
        data: {
          action: 'PAYMENT_RECORDED',
          entityType: 'payment',
          entityId: payment.id,
          actorId: actor.id,
          metadata: {
            saleId: sale.id,
            amount: amount.toString(),
            currency: sale.currency,
            method: payment.method,
          },
        },
      });
      return {
        payment,
        totalAmount: sale.totalAmount.toString(),
        paidAmount: updatedPaid.toString(),
        balanceDue: sale.totalAmount.sub(updatedPaid).toString(),
        paymentStatus: getPaymentStatus(updatedPaid, sale.totalAmount),
        currency: sale.currency,
      };
    }, { isolationLevel: 'ReadCommitted' });
  }

  list() {
    return this.prisma.sale.findMany({
      include: {
        items: true,
        payments: true,
        warehouse: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    }).then((sales) => sales.map((sale) => withPaymentSummary(sale, sale.payments)));
  }
}

function withPaymentSummary<T extends { totalAmount: Prisma.Decimal }>(
  sale: T,
  payments: Array<{ amount: Prisma.Decimal }>,
) {
  const paidAmount = payments.reduce(
    (total, payment) => total.add(payment.amount),
    new Prisma.Decimal(0),
  );
  return {
    ...sale,
    paidAmount: paidAmount.toString(),
    balanceDue: sale.totalAmount.sub(paidAmount).toString(),
    paymentStatus: getPaymentStatus(paidAmount, sale.totalAmount),
  };
}

function getPaymentStatus(paid: Prisma.Decimal, total: Prisma.Decimal) {
  if (paid.isZero()) return 'UNPAID';
  if (paid.gte(total)) return 'PAID';
  return 'PARTIALLY_PAID';
}
