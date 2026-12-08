import path from 'path';
import { PrismaClient } from '@prisma/client';

const defaultSqliteUrl = `file:${path.resolve(process.cwd(), 'prisma', 'dev.db')}`;
const resolvedDatabaseUrl = process.env.DATABASE_URL?.trim() || defaultSqliteUrl;

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = resolvedDatabaseUrl;
}

const prismaClientSingleton = () => {
  return new PrismaClient({
    datasources: {
      db: {
        url: resolvedDatabaseUrl,
      },
    },
  });
};

declare global {
  var prisma: undefined | ReturnType<typeof prismaClientSingleton>;
}

const prisma = globalThis.prisma ?? prismaClientSingleton();

export default prisma;

if (process.env.NODE_ENV !== 'production') globalThis.prisma = prisma;
