import { ConflictException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { SalesService } from './sales.service.js';

describe('SalesService', () => {
  it('prevents a sale when available stock is below the requested quantity', async () => {
    const tx = {
      warehouse: { findFirst: vi.fn().mockResolvedValue({ id: 'warehouse-1' }) },
      product: { findMany: vi.fn().mockResolvedValue([{
        id: 'product-1', sku: 'SKU-1', piecesPerCarton: 12,
        prices: [{ amount: new Prisma.Decimal('2.50') }],
      }]) },
      stockBalance: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      sale: { create: vi.fn() },
      stockMovement: { createMany: vi.fn() },
      auditLog: { create: vi.fn() },
    };
    const service = new SalesService({ $transaction: vi.fn((callback) => callback(tx)) } as never);

    await expect(service.create({
      warehouseId: 'warehouse-1', currency: 'XOF',
      items: [{ productId: 'product-1', quantity: 2, unit: 'CARTON' }],
    } as never, { id: 'owner-1' } as never)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.stockBalance.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ quantityPieces: { gte: 24 } }),
    }));
    expect(tx.sale.create).not.toHaveBeenCalled();
    expect(tx.stockMovement.createMany).not.toHaveBeenCalled();
  });

  it('rejects a payment that exceeds the remaining sale balance', async () => {
    const tx = {
      $queryRaw: vi.fn(),
      sale: { findUnique: vi.fn().mockResolvedValue({
        id: 'sale-1', status: 'COMPLETED', currency: 'XOF',
        totalAmount: new Prisma.Decimal(1000),
        payments: [{ amount: new Prisma.Decimal(700) }],
      }) },
      payment: { create: vi.fn() },
      auditLog: { create: vi.fn() },
    };
    const service = new SalesService({ $transaction: vi.fn((callback) => callback(tx)) } as never);

    await expect(service.recordPayment('sale-1', { amount: '300.01', method: 'CASH' } as never, { id: 'owner-1' } as never))
      .rejects.toBeInstanceOf(ConflictException);
    expect(tx.payment.create).not.toHaveBeenCalled();
  });
});
