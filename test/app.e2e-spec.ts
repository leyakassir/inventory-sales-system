import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';

describe('ERP API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    const abandonedProducts = await prisma.product.findMany({
      where: { name: 'Temporary API test product', sku: { startsWith: 'E2E-' } },
      select: { id: true },
    });
    if (abandonedProducts.length) {
      const ids = abandonedProducts.map(({ id }) => id);
      await prisma.productPrice.deleteMany({ where: { productId: { in: ids } } });
      await prisma.product.deleteMany({ where: { id: { in: ids } } });
    }
    await prisma.warehouse.deleteMany({ where: { name: { startsWith: 'E2E warehouse ' } } });
    await prisma.user.deleteMany({ where: { OR: [
      { email: { startsWith: 'e2e-owner-', endsWith: '@example.test' } },
      { email: { startsWith: 'e2e-employee-', endsWith: '@example.test' } },
    ] } });
  });

  afterAll(async () => app.close());

  it('receives stock, sells it, records payment, enforces stock limits and blocks employee write-offs', async () => {
    const suffix = randomUUID();
    const ownerId = randomUUID();
    const employeeId = randomUUID();
    let warehouseId: string | undefined;
    let ownerToken = randomBytes(32).toString('base64url');
    const employeeToken = randomBytes(32).toString('base64url');
    const ownerTokenHash = createHash('sha256').update(ownerToken).digest('hex');
    const employeeTokenHash = createHash('sha256').update(employeeToken).digest('hex');
    const expiresAt = new Date(Date.now() + 60_000);
    let shipmentId: string | undefined;
    let saleId: string | undefined;
    let productId: string | undefined;
    let writeOffId: string | undefined;
    const stocktakeIds: string[] = [];
    const saleIds: string[] = [];

    try {
      await prisma.user.createMany({ data: [
        { id: ownerId, name: 'E2E owner', email: `e2e-owner-${suffix}@example.test`, passwordHash: 'test-only', role: 'OWNER' },
        { id: employeeId, name: 'E2E employee', email: `e2e-employee-${suffix}@example.test`, passwordHash: 'test-only', role: 'EMPLOYEE' },
      ] });
      await prisma.session.createMany({ data: [
        { userId: ownerId, tokenHash: ownerTokenHash, expiresAt },
        { userId: employeeId, tokenHash: employeeTokenHash, expiresAt },
      ] });

      const owner = { Authorization: `Bearer ${ownerToken}` };
      await request(app.getHttpServer()).get('/auth/setup-status').expect(200).expect({ setupRequired: false });
      await request(app.getHttpServer()).get('/products').expect(401);
      await request(app.getHttpServer()).post('/auth/login').send({ email: `e2e-owner-${suffix}@example.test`, password: 'wrong-password' }).expect(401);

      const ownerEmail = `e2e-owner-${suffix}@example.test`;
      const ownerPassword = `E2E-Password-${suffix}`;
      const account = await request(app.getHttpServer()).post('/auth/account').set(owner).send({
        name: 'E2E owner', email: ownerEmail, newPassword: ownerPassword,
      }).expect(201);
      ownerToken = account.body.token as string;
      owner.Authorization = `Bearer ${ownerToken}`;
      const login = await request(app.getHttpServer()).post('/auth/login').send({ email: ownerEmail, password: ownerPassword }).expect(201);
      expect(login.body.user).toMatchObject({ id: ownerId, email: ownerEmail, role: 'OWNER' });
      await request(app.getHttpServer()).get('/auth/me').set({ Authorization: `Bearer ${login.body.token}` }).expect(200);
      await request(app.getHttpServer()).post('/auth/logout').set({ Authorization: `Bearer ${login.body.token}` }).expect(201);
      await request(app.getHttpServer()).get('/auth/me').set({ Authorization: `Bearer ${login.body.token}` }).expect(401);

      const warehouse = await request(app.getHttpServer()).post('/warehouses').set(owner).send({ name: `E2E warehouse ${suffix}` }).expect(201);
      warehouseId = warehouse.body.id as string;
      const warehouses = await request(app.getHttpServer()).get('/warehouses').set(owner).expect(200);
      expect(warehouses.body.some((item: { id: string }) => item.id === warehouseId)).toBe(true);
      const sku = `E2E-${suffix}`;
      const createdProduct = await request(app.getHttpServer()).post('/products').set(owner).send({
        sku, name: 'Temporary API test product', piecesPerCarton: 10,
        prices: [{ currency: 'XOF', amount: '100' }],
        initialStock: { warehouseId, quantity: 5, unit: 'PIECE' },
      }).expect(201);
      productId = createdProduct.body.id as string;
      const searchedProducts = await request(app.getHttpServer()).get(`/products?search=${encodeURIComponent(sku)}`).set(owner).expect(200);
      expect(searchedProducts.body).toHaveLength(1);
      expect(searchedProducts.body[0]).toMatchObject({ id: productId, sku: sku.toUpperCase(), name: 'Temporary API test product' });
      expect(await prisma.product.findUnique({ where: { id: productId } })).not.toBeNull();
      const initialBalances = await request(app.getHttpServer()).get('/stock').set(owner).expect(200);
      expect(initialBalances.body.find((item: { product: { id: string } }) => item.product.id === productId)?.quantityPieces).toBe(5);

      const shipment = await request(app.getHttpServer()).post('/shipments').set(owner).send({
        warehouseId, supplierName: 'Temporary API test', reference: `E2E-${suffix}`,
        items: [{ productId, quantity: 1, unit: 'CARTON' }],
      }).expect(201);
      shipmentId = shipment.body.id;
      await request(app.getHttpServer()).get('/shipments').set(owner).expect(200);
      await request(app.getHttpServer()).post(`/shipments/${shipmentId}/receive`).set(owner).send({
        items: [{ productId, receivedPieces: 10, damagedPieces: 0 }],
      }).expect(409);
      await request(app.getHttpServer()).post(`/shipments/${shipmentId}/ship`).set(owner).send({}).expect(201);
      await request(app.getHttpServer()).post(`/shipments/${shipmentId}/transit`).set(owner).send({}).expect(201);
      await request(app.getHttpServer()).post(`/shipments/${shipmentId}/receive`).set(owner).send({
        items: [{ productId, receivedPieces: 10, damagedPieces: 0 }],
      }).expect(201);
      expect((await prisma.stockBalance.findUniqueOrThrow({ where: { productId_warehouseId: { productId, warehouseId } } })).quantityPieces).toBe(15);

      const sale = await request(app.getHttpServer()).post('/sales').set(owner).send({
        warehouseId, currency: 'XOF', items: [{ productId, quantity: 1, unit: 'CARTON' }],
      }).expect(201);
      saleId = sale.body.id;
      saleIds.push(saleId);
      expect(sale.body.totalAmount).toBe('1000');
      expect((await prisma.stockBalance.findUniqueOrThrow({ where: { productId_warehouseId: { productId, warehouseId } } })).quantityPieces).toBe(5);

      const payment = await request(app.getHttpServer()).post(`/sales/${saleId}/payments`).set(owner).send({ amount: '300', method: 'CASH' }).expect(201);
      expect(payment.body.balanceDue).toBe('700');
      await request(app.getHttpServer()).post(`/sales/${saleId}/payments`).set(owner).send({ amount: '700.01', method: 'CASH' }).expect(409);

      const simultaneousSales = await Promise.all([
        request(app.getHttpServer()).post('/sales').set(owner).send({
          warehouseId, currency: 'XOF', items: [{ productId, quantity: 4, unit: 'PIECE' }],
        }),
        request(app.getHttpServer()).post('/sales').set(owner).send({
          warehouseId, currency: 'XOF', items: [{ productId, quantity: 4, unit: 'PIECE' }],
        }),
      ]);
      expect(simultaneousSales.map(({ status }) => status).sort((a, b) => a - b)).toEqual([201, 409]);
      const completedConcurrentSale = simultaneousSales.find(({ status }) => status === 201)!;
      saleIds.push(completedConcurrentSale.body.id as string);
      expect((await prisma.stockBalance.findUniqueOrThrow({ where: { productId_warehouseId: { productId, warehouseId } } })).quantityPieces).toBe(1);

      const approvedCount = await request(app.getHttpServer()).post('/stocktakes').set(owner).send({
        warehouseId, reason: 'E2E approved count', items: [{ productId, quantity: 2, unit: 'PIECE' }],
      }).expect(201);
      stocktakeIds.push(approvedCount.body.id as string);
      expect(approvedCount.body.items[0]).toMatchObject({ expectedPieces: 1, countedPieces: 2, adjustmentPieces: 1 });
      await request(app.getHttpServer()).post(`/stocktakes/${approvedCount.body.id}/approve`).set(owner).send({ reason: 'E2E count verified' }).expect(201);
      expect((await prisma.stockBalance.findUniqueOrThrow({ where: { productId_warehouseId: { productId, warehouseId } } })).quantityPieces).toBe(2);

      const rejectedCount = await request(app.getHttpServer()).post('/stocktakes').set(owner).send({
        warehouseId, reason: 'E2E rejected count', items: [{ productId, quantity: 0, unit: 'PIECE' }],
      }).expect(201);
      stocktakeIds.push(rejectedCount.body.id as string);
      await request(app.getHttpServer()).post(`/stocktakes/${rejectedCount.body.id}/approve`).set({ Authorization: `Bearer ${employeeToken}` }).send({ reason: 'Employee cannot approve' }).expect(403);
      await request(app.getHttpServer()).post(`/stocktakes/${rejectedCount.body.id}/reject`).set(owner).send({ reason: 'E2E count rejected' }).expect(201);
      expect((await prisma.stockBalance.findUniqueOrThrow({ where: { productId_warehouseId: { productId, warehouseId } } })).quantityPieces).toBe(2);

      const writeOff = await request(app.getHttpServer()).post('/write-offs').set(owner).send({
        warehouseId, reason: 'E2E damaged item', items: [{ productId, quantity: 1, unit: 'PIECE' }],
      }).expect(201);
      writeOffId = writeOff.body.id as string;
      expect((await request(app.getHttpServer()).get('/write-offs').set(owner).expect(200)).body.some((item: { id: string }) => item.id === writeOffId)).toBe(true);
      expect((await prisma.stockBalance.findUniqueOrThrow({ where: { productId_warehouseId: { productId, warehouseId } } })).quantityPieces).toBe(1);

      await request(app.getHttpServer()).post('/sales').set(owner).send({
        warehouseId, currency: 'XOF', items: [{ productId, quantity: 6, unit: 'PIECE' }],
      }).expect(409);

      await request(app.getHttpServer()).post('/write-offs').set({ Authorization: `Bearer ${employeeToken}` }).send({
        warehouseId, reason: 'Employee access test', items: [{ productId, quantity: 1, unit: 'PIECE' }],
      }).expect(403);

      expect(await prisma.stockMovement.count({ where: { productId, warehouseId } })).toBe(6);
      const ledger = await request(app.getHttpServer()).get('/stock/movements').set(owner).expect(200);
      expect(ledger.body.some((movement: { product: { id: string } }) => movement.product.id === productId)).toBe(true);
      const sales = await request(app.getHttpServer()).get('/sales').set(owner).expect(200);
      expect(sales.body.some((item: { id: string }) => item.id === saleId)).toBe(true);
    } finally {
      const movementReferences = [shipmentId, writeOffId, ...stocktakeIds, ...saleIds].filter((id): id is string => Boolean(id));
      await prisma.auditLog.deleteMany({ where: { OR: [
        { actorId: { in: [ownerId, employeeId] } },
        ...(movementReferences.length ? [{ entityId: { in: movementReferences } }] : []),
      ] } });
      for (const id of saleIds) {
        await prisma.payment.deleteMany({ where: { saleId: id } });
        await prisma.saleItem.deleteMany({ where: { saleId: id } });
        await prisma.sale.deleteMany({ where: { id } });
      }
      if (shipmentId) {
        await prisma.shipmentItem.deleteMany({ where: { shipmentId } });
        await prisma.shipment.deleteMany({ where: { id: shipmentId } });
      }
      if (productId) {
        if (writeOffId) {
          await prisma.writeOffItem.deleteMany({ where: { writeOffId } });
          await prisma.writeOff.deleteMany({ where: { id: writeOffId } });
        }
        if (stocktakeIds.length) {
          await prisma.stocktakeItem.deleteMany({ where: { stocktakeId: { in: stocktakeIds } } });
          await prisma.stocktake.deleteMany({ where: { id: { in: stocktakeIds } } });
        }
        await prisma.stockMovement.deleteMany({ where: { productId, warehouseId } });
        await prisma.stockBalance.deleteMany({ where: { productId, warehouseId } });
      }
      await prisma.session.deleteMany({ where: { userId: { in: [ownerId, employeeId] } } });
      if (productId) {
        await prisma.productPrice.deleteMany({ where: { productId } });
        await prisma.product.deleteMany({ where: { id: productId } });
      }
      if (warehouseId) await prisma.warehouse.deleteMany({ where: { id: warehouseId } });
      await prisma.user.deleteMany({ where: { id: { in: [ownerId, employeeId] } } });
    }
  }, 30_000);
});
