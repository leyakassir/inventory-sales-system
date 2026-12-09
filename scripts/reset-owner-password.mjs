import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

const scrypt = promisify(scryptCallback);
const email = process.env.SITEK_RESET_EMAIL?.trim().toLowerCase();
const password = process.env.SITEK_RESET_PASSWORD;
const connectionString = process.env.DATABASE_URL;

if (!email || !password || !connectionString) {
  console.error('Missing reset inputs or DATABASE_URL. Run this from the backend PowerShell instructions.');
  process.exit(1);
}
if (password.length < 12 || password.length > 128) {
  console.error('The new password must be 12–128 characters.');
  process.exit(1);
}

const prompt = createInterface({ input: stdin, output: stdout });
const confirmation = await prompt.question(`Reset the password for active owner ${email}? Type RESET to continue: `);
prompt.close();
if (confirmation !== 'RESET') {
  console.log('Password reset cancelled.');
  process.exit(0);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
try {
  const owner = await prisma.user.findUnique({ where: { email } });
  if (!owner || owner.role !== 'OWNER' || !owner.isActive) {
    console.error('No active owner account found for that email. Nothing was changed.');
    process.exitCode = 1;
  } else {
    const salt = randomBytes(16).toString('hex');
    const derived = await scrypt(password, salt, 64);
    const passwordHash = `scrypt:${salt}:${derived.toString('hex')}`;
    await prisma.$transaction(async (transaction) => {
      await transaction.user.update({ where: { id: owner.id }, data: { passwordHash } });
      await transaction.session.deleteMany({ where: { userId: owner.id } });
      await transaction.auditLog.create({
        data: {
          action: 'OWNER_PASSWORD_RESET',
          entityType: 'user',
          entityId: owner.id,
          actorId: owner.id,
        },
      });
    });
    console.log('Owner password reset. Sign in with the new password. Existing sessions were signed out.');
  }
} catch (error) {
  console.error(`Password reset failed: ${error instanceof Error ? error.message : 'unknown error'}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
