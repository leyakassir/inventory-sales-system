import { ConflictException } from '@nestjs/common';
import { ROLES_KEY } from '../../common/roles.decorator.js';
import { WriteOffsController } from './write-offs.controller.js';
import { WriteOffsService } from './write-offs.service.js';

describe('WriteOffsService', () => {
  it('allows only the owner role to access write-off routes', () => {
    expect(Reflect.getMetadata(ROLES_KEY, WriteOffsController)).toEqual(['OWNER']);
  });

  it('rejects a write-off that would make stock negative', async () => {
    const tx = {
      warehouse: { findFirst: vi.fn().mockResolvedValue({ id: 'warehouse-1' }) },
      product: { findMany: vi.fn().mockResolvedValue([{ id: 'product-1', sku: 'SKU-1', piecesPerCarton: 12 }]) },
      stockBalance: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      writeOff: { create: vi.fn() },
      stockMovement: { createManyAndReturn: vi.fn() },
      auditLog: { create: vi.fn() },
    };
    const service = new WriteOffsService({ $transaction: vi.fn((callback) => callback(tx)) } as never);

    await expect(service.create({
      warehouseId: 'warehouse-1', reason: 'Damaged',
      items: [{ productId: 'product-1', quantity: 1, unit: 'CARTON' }],
    } as never, { id: 'owner-1', role: 'OWNER' } as never)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.writeOff.create).not.toHaveBeenCalled();
    expect(tx.stockMovement.createManyAndReturn).not.toHaveBeenCalled();
  });
});
