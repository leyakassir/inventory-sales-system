import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { PrismaService } from '../../database/prisma.service.js';
import type { FirstOwnerDto } from './dto/first-owner.dto.js';
import type { LoginDto } from './dto/login.dto.js';
import type { UpdateAccountDto } from './dto/update-account.dto.js';

const scrypt = promisify(scryptCallback);
const SESSION_DURATION_MS = 12 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  async createFirstOwner(input: FirstOwnerDto) {
    const passwordHash = await hashPassword(input.password);
    const user = await this.prisma.$transaction(async (transaction) => {
      const userExists = await transaction.user.count();
      if (userExists) throw new ConflictException('Initial owner setup is already complete');
      const owner = await transaction.user.create({
        data: {
          name: input.name.trim(),
          email: input.email.trim().toLowerCase(),
          passwordHash,
          role: 'OWNER',
        },
        select: { id: true, name: true, email: true, role: true },
      });
      await transaction.auditLog.create({
        data: {
          action: 'LOGIN',
          entityType: 'user',
          entityId: owner.id,
          actorId: owner.id,
          metadata: { method: 'initial_setup' },
        },
      });
      return owner;
    }, { isolationLevel: 'Serializable' });
    return { user, ...(await this.createSession(user.id)) };
  }

  async login(input: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: input.email.trim().toLowerCase() },
    });
    if (!user || !user.isActive || !(await verifyPassword(input.password, user.passwordHash))) {
      throw new UnauthorizedException('Email or password is incorrect');
    }
    await this.prisma.auditLog.create({
      data: {
        action: 'LOGIN',
        entityType: 'user',
        entityId: user.id,
        actorId: user.id,
      },
    });
    return {
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      ...(await this.createSession(user.id)),
    };
  }

  async logout(token: string): Promise<void> {
    await this.prisma.session.deleteMany({
      where: { tokenHash: hashToken(token) },
    });
  }

  async updateAccount(userId: string, input: UpdateAccountDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive) throw new UnauthorizedException('Account is inactive');

    try {
      const updatedUser = await this.prisma.$transaction(async (transaction) => {
        const updated = await transaction.user.update({
          where: { id: userId },
          data: {
            name: input.name.trim(),
            email: input.email.trim().toLowerCase(),
            passwordHash: await hashPassword(input.newPassword),
          },
          select: { id: true, name: true, email: true, role: true },
        });
        await transaction.session.deleteMany({ where: { userId } });
        await transaction.auditLog.create({
          data: {
            action: 'ACCOUNT_UPDATED',
            entityType: 'user',
            entityId: userId,
            actorId: userId,
          },
        });
        return updated;
      });
      return { user: updatedUser, ...(await this.createSession(userId)) };
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'P2002') {
        throw new ConflictException('An account with this email already exists');
      }
      throw error;
    }
  }

  async getSetupStatus(): Promise<{ setupRequired: boolean }> {
    return { setupRequired: (await this.prisma.user.count()) === 0 };
  }

  private async createSession(userId: string) {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);
    await this.prisma.session.create({
      data: { tokenHash: hashToken(token), userId, expiresAt },
    });
    return { token, expiresAt };
  }
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt:${salt}:${derived.toString('hex')}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [algorithm, salt, expectedHex] = storedHash.split(':');
  if (algorithm !== 'scrypt' || !salt || !expectedHex || !/^[a-f0-9]{128}$/i.test(expectedHex)) {
    return false;
  }
  const expected = Buffer.from(expectedHex, 'hex');
  const actual = (await scrypt(password, salt, expected.length)) as Buffer;
  return timingSafeEqual(actual, expected);
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
