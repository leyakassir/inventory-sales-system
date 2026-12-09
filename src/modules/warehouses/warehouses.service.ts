import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuthenticatedUser } from '../../common/authenticated-user.js';
import type { CreateWarehouseDto } from './dto/create-warehouse.dto.js';

@Injectable()
export class WarehousesService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.warehouse.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async create(input: CreateWarehouseDto, actor: AuthenticatedUser) {
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const warehouse = await transaction.warehouse.create({
          data: { name: input.name.trim() },
        });
        await transaction.auditLog.create({
          data: {
            action: 'WAREHOUSE_CREATED',
            entityType: 'warehouse',
            entityId: warehouse.id,
            actorId: actor.id,
          },
        });
        return warehouse;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A warehouse with this name already exists');
      }
      throw error;
    }
  }
}
