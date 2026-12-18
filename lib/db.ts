import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined };

function createMockPrisma(): PrismaClient {
  console.warn('[AI Studio] Database not connected — using mock');
  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d?: { data?: unknown }) => d?.data ?? {},
    update: async (d?: { data?: unknown }) => d?.data ?? {},
    updateMany: async () => ({ count: 0 }),
    upsert: async (d?: { create?: unknown; update?: unknown }) => d?.create ?? d?.update ?? {},
    delete: async () => ({}),
    deleteMany: async () => ({ count: 0 }),
    count: async () => 0,
    groupBy: async () => [],
    aggregate: async () => ({ _sum: { amountKobo: 0, count: 0 }, _count: 0 }),
  };

  const mockClient: Record<string, unknown> = {
    $transaction: async (fnOrOps: unknown) => {
      if (typeof fnOrOps === 'function') {
        return (fnOrOps as (tx: PrismaClient) => Promise<unknown>)(proxy);
      }
      if (Array.isArray(fnOrOps)) {
        return Promise.all(fnOrOps);
      }
      return [];
    },
    $connect: async () => {},
    $disconnect: async () => {},
  };

  const proxy = new Proxy(mockClient, {
    get(target, prop) {
      if (typeof prop === 'string' && prop in target) {
        return target[prop];
      }
      return noOp;
    },
  }) as unknown as PrismaClient;

  return proxy;
}

function createPrismaClient(): PrismaClient {
  if (!process.env.DATABASE_URL) {
    return createMockPrisma();
  }
  try {
    return new PrismaClient({
      log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
    });
  } catch {
    return createMockPrisma();
  }
}

export const db = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db;
