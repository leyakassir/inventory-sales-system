import { ConflictException } from '@nestjs/common';
import { ShipmentsService } from './shipments.service.js';

describe('ShipmentsService', () => {
  it('adds only good received pieces to stock after an in-transit shipment is received', async () => {
    const shipment = {
      id: 'shipment-1', status: 'IN_TRANSIT', warehouseId: 'warehouse-1', reference: 'REF-1',
      items: [{ id: 'item-1', productId: 'product-1', orderedPieces: 24 }],
    };
    const tx = {
      $queryRaw: vi.fn(),
      shipment: {
        findUnique: vi.fn().mockResolvedValue(shipment),
        update: vi.fn().mockResolvedValue({ ...shipment, status: 'RECEIVED', items: [{
          productId: 'product-1', orderedPieces: 24, receivedPieces: 22, damagedPieces: 2,
        }] }),
      },
      shipmentItem: { update: vi.fn() },
      stockMovement: { create: vi.fn().mockResolvedValue({ id: 'movement-1' }) },
      stockBalance: { upsert: vi.fn() },
      auditLog: { create: vi.fn() },
    };
    const service = new ShipmentsService({ $transaction: vi.fn((callback) => callback(tx)) } as never);

    await service.receive('shipment-1', {
      damageNote: 'Two pieces damaged',
      items: [{ productId: 'product-1', receivedPieces: 22, damagedPieces: 2 }],
    } as never, { id: 'owner-1' } as never);

    expect(tx.stockBalance.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ quantityPieces: 22 }),
      update: { quantityPieces: { increment: 22 } },
    }));
    expect(tx.stockMovement.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ type: 'RECEIPT', quantityPieces: 22 }),
    }));
  });

  it('does not receive a shipment before it is in transit', async () => {
    const tx = {
      $queryRaw: vi.fn(),
      shipment: { findUnique: vi.fn().mockResolvedValue({ status: 'REQUESTED', items: [] }) },
      shipmentItem: { update: vi.fn() },
      stockMovement: { create: vi.fn() },
      stockBalance: { upsert: vi.fn() },
      auditLog: { create: vi.fn() },
    };
    const service = new ShipmentsService({ $transaction: vi.fn((callback) => callback(tx)) } as never);

    await expect(service.receive('shipment-1', { items: [] } as never, { id: 'owner-1' } as never))
      .rejects.toBeInstanceOf(ConflictException);
    expect(tx.stockBalance.upsert).not.toHaveBeenCalled();
  });
});
