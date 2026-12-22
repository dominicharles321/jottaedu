import { db } from '@/lib/db';

export interface SchemaCapabilities {
  hasYardMediaColumns: boolean;
  hasYardMediaTable: boolean;
  hasCampusUpdateTable: boolean;
  hasConversationTable: boolean;
  hasProfileExtendedColumns: boolean;
  hasCourseDepartmentColumn: boolean;
}

const ALL_TRUE: SchemaCapabilities = {
  hasYardMediaColumns: true,
  hasYardMediaTable: true,
  hasCampusUpdateTable: true,
  hasConversationTable: true,
  hasProfileExtendedColumns: true,
  hasCourseDepartmentColumn: true,
};

let cachedCapabilities: SchemaCapabilities | null = null;
let cacheExpiresAt = 0;
let inFlightCheck: Promise<SchemaCapabilities> | null = null;

const CACHE_TTL_MS = 60_000;

export function invalidateSchemaCapabilitiesCache(): void {
  cachedCapabilities = null;
  cacheExpiresAt = 0;
}

/**
 * Probes PostgreSQL information_schema once per minute so routes can cleanly
 * skip unmigrated additive columns/tables without causing Prisma error logs.
 */
export async function getSchemaCapabilities(): Promise<SchemaCapabilities> {
  if (!process.env.DATABASE_URL) {
    return ALL_TRUE;
  }
  const now = Date.now();
  if (cachedCapabilities && now < cacheExpiresAt) {
    return cachedCapabilities;
  }
  if (inFlightCheck) {
    return inFlightCheck;
  }

  inFlightCheck = (async () => {
    try {
      const client = db as unknown as {
        $queryRaw?: <T = unknown>(strings: TemplateStringsArray, ...values: unknown[]) => Promise<T>;
      };
      if (typeof client.$queryRaw !== 'function') {
        return ALL_TRUE;
      }

      const [tables, columns] = await Promise.all([
        client.$queryRaw<Array<{ table_name: string }>>`
          SELECT table_name
          FROM information_schema.tables
          WHERE table_schema = 'public'
            AND table_name IN ('YardMedia', 'CampusUpdate', 'Conversation')
        `,
        client.$queryRaw<Array<{ table_name: string; column_name: string }>>`
          SELECT table_name, column_name
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND (
              (table_name = 'YardMessage' AND column_name IN ('imageUrl', 'tag', 'mediaId'))
              OR (table_name = 'Profile' AND column_name IN ('bio', 'levelChangePeriodKey', 'levelChangeCount', 'lastSeenAt'))
              OR (table_name = 'Course' AND column_name = 'department')
            )
        `,
      ]);

      const tableSet = new Set(tables.map((row) => row.table_name));
      const yardCols = new Set(
        columns.filter((c) => c.table_name === 'YardMessage').map((c) => c.column_name)
      );
      const profileCols = new Set(
        columns.filter((c) => c.table_name === 'Profile').map((c) => c.column_name)
      );
      const courseCols = new Set(
        columns.filter((c) => c.table_name === 'Course').map((c) => c.column_name)
      );

      const caps: SchemaCapabilities = {
        hasYardMediaColumns:
          yardCols.has('imageUrl') && yardCols.has('tag') && yardCols.has('mediaId'),
        hasYardMediaTable: tableSet.has('YardMedia'),
        hasCampusUpdateTable: tableSet.has('CampusUpdate'),
        hasConversationTable: tableSet.has('Conversation'),
        hasProfileExtendedColumns:
          profileCols.has('bio') &&
          profileCols.has('levelChangePeriodKey') &&
          profileCols.has('levelChangeCount') &&
          profileCols.has('lastSeenAt'),
        hasCourseDepartmentColumn: courseCols.has('department'),
      };

      cachedCapabilities = caps;
      cacheExpiresAt = Date.now() + CACHE_TTL_MS;
      return caps;
    } catch {
      // On any metadata probe failure, avoid spamming errors and retry shortly.
      const fallback: SchemaCapabilities = {
        hasYardMediaColumns: false,
        hasYardMediaTable: false,
        hasCampusUpdateTable: false,
        hasConversationTable: false,
        hasProfileExtendedColumns: false,
        hasCourseDepartmentColumn: false,
      };
      cachedCapabilities = fallback;
      cacheExpiresAt = Date.now() + 15_000;
      return fallback;
    } finally {
      inFlightCheck = null;
    }
  })();

  return inFlightCheck;
}
