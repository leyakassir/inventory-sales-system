import { ConflictException } from '@nestjs/common';
import { StocktakeService } from './stocktake.service.js';

describe('StocktakeService', () => {
  it('applies an approved adjustment and records its stock movement', async () => {
    const stocktake = {
      id: 'stocktake-1', status: 'PENDING', warehouseId: 'warehouse-1',
      items: [{ productId: 'product-1', adjustmentPieces: -3 }],
    };
    const tx = {
      $queryRaw: vi.fn(),
      stocktake: {
        findUnique: vi.fn().mockResolvedValue(stocktake),
        update: vi.fn().mockResolvedValue({ ...stocktake, status: 'APPROVED', items: stocktake.items }),
      },
      stockBalance: { updateMany: vi.fn().mockResolvedValue({ count: 1 }), upsert: vi.fn() },
      stockMovement: { create: vi.fn() },
      auditLog: { create: vi.fn() },
    };
    const service = new StocktakeService({ $transaction: vi.fn((callback) => callback(tx)) } as never);

    await service.approve('stocktake-1', 'Count checked', { id: 'owner-1' } as never);

    expect(tx.stockBalance.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ quantityPieces: { gte: 3 } }),
      data: { quantityPieces: { decrement: 3 } },
    }));
    expect(tx.stockMovement.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ type: 'ADJUSTMENT', quantityPieces: -3 }),
    }));
  });

  it('cannot approve a stocktake that has already been decided', async () => {
    const tx = {
      $queryRaw: vi.fn(),
      stocktake: { findUnique: vi.fn().mockResolvedValue({ status: 'REJECTED' }) },
      stockBalance: { updateMany: vi.fn(), upsert: vi.fn() },
      stockMovement: { create: vi.fn() },
      auditLog: { create: vi.fn() },
    };
    const service = new StocktakeService({ $transaction: vi.fn((callback) => callback(tx)) } as never);

    await expect(service.approve('stocktake-1', 'Too late', { id: 'owner-1' } as never))
      .rejects.toBeInstanceOf(ConflictException);
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });
});
