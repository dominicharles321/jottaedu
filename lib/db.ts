import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';

type Row = Record<string, unknown>;
type Store = Record<string, Row[]>;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  mockStore: Store | undefined;
};

function matchesCondition(value: unknown, condition: unknown): boolean {
  if (condition === undefined) return true;
  if (condition === null) return value === null || value === undefined;
  if (
    typeof condition === 'object' &&
    !(condition instanceof Date) &&
    !Array.isArray(condition)
  ) {
    const cond = condition as Record<string, unknown>;
    if ('equals' in cond && value !== cond.equals) return false;
    if ('not' in cond && value === cond.not) return false;
    if ('in' in cond && Array.isArray(cond.in) && !cond.in.includes(value)) return false;
    if ('contains' in cond && typeof cond.contains === 'string') {
      const hay = String(value ?? '').toLowerCase();
      if (!hay.includes(cond.contains.toLowerCase())) return false;
    }
    if ('gt' in cond) {
      const a = value instanceof Date ? value.getTime() : Number(value);
      const b = cond.gt instanceof Date ? cond.gt.getTime() : Number(cond.gt);
      if (!(a > b)) return false;
    }
    if ('gte' in cond) {
      const a = value instanceof Date ? value.getTime() : Number(value);
      const b = cond.gte instanceof Date ? cond.gte.getTime() : Number(cond.gte);
      if (!(a >= b)) return false;
    }
    if ('lt' in cond) {
      const a = value instanceof Date ? value.getTime() : Number(value);
      const b = cond.lt instanceof Date ? cond.lt.getTime() : Number(cond.lt);
      if (!(a < b)) return false;
    }
    if ('lte' in cond) {
      const a = value instanceof Date ? value.getTime() : Number(value);
      const b = cond.lte instanceof Date ? cond.lte.getTime() : Number(cond.lte);
      if (!(a <= b)) return false;
    }
    return true;
  }
  return value === condition;
}

function matchesWhere(row: Row, where?: Row): boolean {
  if (!where) return true;
  for (const [key, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    if (key === 'OR' && Array.isArray(cond)) {
      if (!cond.some((sub) => matchesWhere(row, sub as Row))) return false;
      continue;
    }
    if (key === 'AND' && Array.isArray(cond)) {
      if (!cond.every((sub) => matchesWhere(row, sub as Row))) return false;
      continue;
    }
    if (key === 'NOT' && cond && typeof cond === 'object') {
      if (matchesWhere(row, cond as Row)) return false;
      continue;
    }
    // Support Prisma composite unique keys such as pollId_voterKey or conversationId_userId
    if (cond && typeof cond === 'object' && !(cond instanceof Date) && !Array.isArray(cond)) {
      const subObj = cond as Row;
      const isOperator = ['equals', 'not', 'in', 'contains', 'gt', 'gte', 'lt', 'lte'].some(
        (op) => op in subObj
      );
      if (!isOperator && key.includes('_')) {
        if (!matchesWhere(row, subObj)) return false;
        continue;
      }
    }
    if (!matchesCondition(row[key], cond)) return false;
  }
  return true;
}

function applyDataPatch(target: Row, data: Row): Row {
  const next: Row = { ...target };
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    if (value && typeof value === 'object' && !(value instanceof Date) && !Array.isArray(value)) {
      const op = value as Record<string, unknown>;
      if ('increment' in op && typeof op.increment === 'number') {
        next[key] = Number(next[key] ?? 0) + op.increment;
        continue;
      }
      if ('decrement' in op && typeof op.decrement === 'number') {
        next[key] = Number(next[key] ?? 0) - op.decrement;
        continue;
      }
      if ('set' in op) {
        next[key] = op.set;
        continue;
      }
    }
    next[key] = value;
  }
  next.updatedAt = new Date();
  return next;
}

function sortRows(rows: Row[], orderBy?: unknown): Row[] {
  if (!orderBy) return rows;
  const orders = Array.isArray(orderBy) ? orderBy : [orderBy];
  return [...rows].sort((a, b) => {
    for (const spec of orders) {
      if (!spec || typeof spec !== 'object') continue;
      for (const [field, dir] of Object.entries(spec as Record<string, string>)) {
        const av = a[field];
        const bv = b[field];
        const aVal = av instanceof Date ? av.getTime() : av;
        const bVal = bv instanceof Date ? bv.getTime() : bv;
        if (aVal === bVal) continue;
        const cmp = (aVal ?? '') > (bVal ?? '') ? 1 : -1;
        return dir === 'desc' ? -cmp : cmp;
      }
    }
    return 0;
  });
}

function createInitialMockStore(): Store {
  const now = new Date();
  return {
    school: [
      { id: 'school-unilag', shortName: 'UNILAG', fullName: 'University of Lagos', points: 4820, isActive: true, createdAt: now },
      { id: 'school-unn', shortName: 'UNN', fullName: 'University of Nigeria, Nsukka', points: 4610, isActive: true, createdAt: now },
      { id: 'school-oau', shortName: 'OAU', fullName: 'Obafemi Awolowo University', points: 4390, isActive: true, createdAt: now },
      { id: 'school-ui', shortName: 'UI', fullName: 'University of Ibadan', points: 4215, isActive: true, createdAt: now },
      { id: 'school-lasu', shortName: 'LASU', fullName: 'Lagos State University', points: 3980, isActive: true, createdAt: now },
      { id: 'school-uniben', shortName: 'UNIBEN', fullName: 'University of Benin', points: 3740, isActive: true, createdAt: now },
    ],
    user: [],
    profile: [],
    access: [],
    accessCode: [],
    payment: [],
    foundingOfferSeat: [],
    referral: [],
    course: [
      {
        id: 'course-gst101',
        code: 'GST 101',
        title: 'Use of English & Communication Skills',
        description: 'Grammar, comprehension, essay structure, and CBT exam drills.',
        level: 'L100',
        subjectType: 'LANGUAGE',
        isNational: true,
        schoolId: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'course-mth101',
        code: 'MTH 101',
        title: 'Elementary Mathematics I',
        description: 'Sets, indices, logarithms, sequences, and quadratics simplified.',
        level: 'L100',
        subjectType: 'MATHS',
        isNational: true,
        schoolId: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
    topic: [
      {
        id: 'topic-gst101-1',
        courseId: 'course-gst101',
        chapter: 'Module 1: Foundations',
        title: 'Sentence Structure & Concord Rules',
        order: 1,
        content: '# Sentence Structure & Concord\n\nSubject-verb agreement is tested heavily in GST 101 CBT exams.\n\n## Core Rule\nA singular subject takes a singular verb, while a plural subject takes a plural verb.\n\n## Quick Exam Trap\nWords like **everyone**, **each**, and **neither** take singular verbs.',
        gistSummary: 'Singular subjects pair with singular verbs.\nIndefinite pronouns like everyone/each are singular.\nIgnore phrases between subject and verb.',
        sources: [],
        sizeBytes: 1420,
        status: 'PUBLISHED',
        isFreePreview: true,
        verifiedBy: 'Jotta Editorial',
        verifiedAt: now,
        version: 1,
        createdAt: now,
        updatedAt: now,
      },
    ],
    campusPoll: [],
    pollVote: [],
    blitzCard: [],
    blitzAttempt: [],
    yardMessage: [],
    campusUpdate: [],
    conversation: [],
    conversationMember: [],
    chatMessage: [],
    userBlock: [],
    contentReport: [],
    rateLimitEvent: [],
    systemSetting: [],
    adminAllowlist: [],
    adminLog: [],
    dailyUsage: [],
    quizScore: [],
    mistakeReport: [],
    yardMedia: [],
  };
}

function hydrateRow(store: Store, model: string, row: Row, spec?: Row): Row {
  const out: Row = { ...row };
  const include = spec?.include as Row | undefined;
  const select = spec?.select as Row | undefined;

  const resolveRel = (relName: string, relSpec: unknown) => {
    const childSpec = relSpec && typeof relSpec === 'object' ? (relSpec as Row) : undefined;
    if (relName === 'school' && typeof row.schoolId === 'string') {
      const s = (store.school ?? []).find((x) => x.id === row.schoolId) ?? null;
      return s && childSpec ? hydrateRow(store, 'school', s, childSpec) : s;
    }
    if (relName === 'profile' && model === 'user') {
      const p = (store.profile ?? []).find((x) => x.userId === row.id) ?? null;
      return p && childSpec ? hydrateRow(store, 'profile', p, childSpec) : p;
    }
    if (relName === 'topics' && model === 'course') {
      const where = (childSpec?.where as Row | undefined) ?? undefined;
      const items = (store.topic ?? []).filter(
        (t) => t.courseId === row.id && matchesWhere(t, where)
      );
      return items.map((t) => (childSpec ? hydrateRow(store, 'topic', t, childSpec) : t));
    }
    if (relName === 'replies' && model === 'yardMessage') {
      const where = (childSpec?.where as Row | undefined) ?? undefined;
      const items = sortRows(
        (store.yardMessage ?? []).filter(
          (m) => m.parentId === row.id && matchesWhere(m, where)
        ),
        childSpec?.orderBy
      );
      return items.map((m) =>
        childSpec ? hydrateRow(store, 'yardMessage', m, childSpec) : m
      );
    }
    if (relName === 'replyTo' && model === 'chatMessage') {
      const target =
        typeof row.replyToId === 'string'
          ? (store.chatMessage ?? []).find((m) => m.id === row.replyToId) ?? null
          : null;
      return target && childSpec ? hydrateRow(store, 'chatMessage', target, childSpec) : target;
    }
    if (relName === 'sender' && model === 'chatMessage') {
      const u =
        typeof row.senderId === 'string'
          ? (store.user ?? []).find((x) => x.id === row.senderId) ?? null
          : null;
      return u && childSpec ? hydrateRow(store, 'user', u, childSpec) : u;
    }
    if (relName === '_count' && model === 'course') {
      const topicWhere = (childSpec?.select as Row | undefined)?.topics as Row | undefined;
      const count = (store.topic ?? []).filter(
        (t) => t.courseId === row.id && matchesWhere(t, topicWhere?.where as Row | undefined)
      ).length;
      return { topics: count };
    }
    return undefined;
  };

  if (select) {
    const picked: Row = {};
    for (const [k, v] of Object.entries(select)) {
      if (!v) continue;
      if (v && typeof v === 'object') {
        picked[k] = resolveRel(k, v);
      } else {
        picked[k] = row[k];
      }
    }
    return picked;
  }

  if (include) {
    for (const [k, v] of Object.entries(include)) {
      if (!v) continue;
      out[k] = resolveRel(k, v);
    }
  }
  return out;
}

function createMockPrisma(): PrismaClient {
  if (!globalForPrisma.mockStore) {
    console.warn('[Preview] DATABASE_URL not set — using stateful in-memory database');
    globalForPrisma.mockStore = createInitialMockStore();
  }
  const store = globalForPrisma.mockStore;

  const getTable = (name: string): Row[] => {
    if (!store[name]) store[name] = [];
    return store[name];
  };

  const buildModel = (name: string) => ({
    findMany: async (args?: Row) => {
      const table = getTable(name);
      let rows = table.filter((r) => matchesWhere(r, args?.where as Row | undefined));
      rows = sortRows(rows, args?.orderBy);
      if (typeof args?.skip === 'number') rows = rows.slice(args.skip);
      if (typeof args?.take === 'number') rows = rows.slice(0, args.take);
      return rows.map((r) => hydrateRow(store, name, r, args));
    },
    findFirst: async (args?: Row) => {
      const table = getTable(name);
      let rows = table.filter((r) => matchesWhere(r, args?.where as Row | undefined));
      rows = sortRows(rows, args?.orderBy);
      return rows[0] ? hydrateRow(store, name, rows[0], args) : null;
    },
    findUnique: async (args?: Row) => {
      const table = getTable(name);
      const found = table.find((r) => matchesWhere(r, args?.where as Row | undefined));
      return found ? hydrateRow(store, name, found, args) : null;
    },
    create: async (args?: Row) => {
      const table = getTable(name);
      const data = (args?.data as Row) ?? {};
      const now = new Date();
      const row: Row = {
        id: (typeof data.id === 'string' && data.id) || randomUUID(),
        createdAt: now,
        updatedAt: now,
        ...data,
      };
      table.push(row);
      return hydrateRow(store, name, row, args);
    },
    update: async (args?: Row) => {
      const table = getTable(name);
      const idx = table.findIndex((r) => matchesWhere(r, args?.where as Row | undefined));
      if (idx === -1) throw new Error(`Record not found in ${name}`);
      const next = applyDataPatch(table[idx], (args?.data as Row) ?? {});
      table[idx] = next;
      return hydrateRow(store, name, next, args);
    },
    updateMany: async (args?: Row) => {
      const table = getTable(name);
      let count = 0;
      for (let i = 0; i < table.length; i++) {
        if (matchesWhere(table[i], args?.where as Row | undefined)) {
          table[i] = applyDataPatch(table[i], (args?.data as Row) ?? {});
          count++;
        }
      }
      return { count };
    },
    upsert: async (args?: Row) => {
      const table = getTable(name);
      const idx = table.findIndex((r) => matchesWhere(r, args?.where as Row | undefined));
      if (idx !== -1) {
        const next = applyDataPatch(table[idx], (args?.update as Row) ?? {});
        table[idx] = next;
        return hydrateRow(store, name, next, args);
      }
      const createData = (args?.create as Row) ?? {};
      const now = new Date();
      const row: Row = {
        id: (typeof createData.id === 'string' && createData.id) || randomUUID(),
        createdAt: now,
        updatedAt: now,
        ...createData,
      };
      table.push(row);
      return hydrateRow(store, name, row, args);
    },
    delete: async (args?: Row) => {
      const table = getTable(name);
      const idx = table.findIndex((r) => matchesWhere(r, args?.where as Row | undefined));
      if (idx === -1) return {};
      const [removed] = table.splice(idx, 1);
      return removed;
    },
    deleteMany: async (args?: Row) => {
      const table = getTable(name);
      const kept = table.filter((r) => !matchesWhere(r, args?.where as Row | undefined));
      const count = table.length - kept.length;
      store[name] = kept;
      return { count };
    },
    count: async (args?: Row) => {
      const table = getTable(name);
      return table.filter((r) => matchesWhere(r, args?.where as Row | undefined)).length;
    },
    groupBy: async (args?: Row) => {
      const table = getTable(name);
      const by = Array.isArray(args?.by) ? (args.by as string[]) : [];
      const rows = table.filter((r) => matchesWhere(r, args?.where as Row | undefined));
      const field = by[0];
      if (!field) return [];
      const groups = new Map<unknown, number>();
      for (const r of rows) {
        const k = r[field];
        groups.set(k, (groups.get(k) ?? 0) + 1);
      }
      return Array.from(groups.entries()).map(([key, count]) => ({
        [field]: key,
        _count: { [field]: count },
      }));
    },
    aggregate: async (args?: Row) => {
      const table = getTable(name);
      const rows = table.filter((r) => matchesWhere(r, args?.where as Row | undefined));
      const amountKobo = rows.reduce((sum, r) => sum + Number(r.amountKobo ?? 0), 0);
      const count = rows.reduce((sum, r) => sum + Number(r.count ?? 0), 0);
      return { _sum: { amountKobo, count }, _count: rows.length };
    },
  });

  const modelCache = new Map<string, ReturnType<typeof buildModel>>();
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
      if (typeof prop !== 'string') return undefined;
      if (prop in target) return target[prop];
      if (!modelCache.has(prop)) {
        modelCache.set(prop, buildModel(prop));
      }
      return modelCache.get(prop);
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
