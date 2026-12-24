export interface MappedCourseError {
  status: number;
  error: string;
  code: string | null;
}

export function extractPrismaErrorCode(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && code.length > 0 ? code : null;
}

export function extractMissingColumnName(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const meta = (error as { meta?: unknown }).meta;
  if (meta && typeof meta === 'object') {
    const col = (meta as { column?: unknown }).column;
    if (typeof col === 'string' && col.trim()) return col.trim();
  }
  const msg = error instanceof Error ? error.message : String(error);
  const match = msg.match(/column\s+(?:"?[\w]+"?\.)?"?([\w]+)"?\s+does not exist/i);
  return match?.[1] ?? null;
}

export function mapAdminCourseError(
  error: unknown,
  fallbackMessage: string
): MappedCourseError {
  const code = extractPrismaErrorCode(error);
  const metaCode =
    error &&
    typeof error === 'object' &&
    'meta' in error &&
    (error as { meta?: unknown }).meta &&
    typeof (error as { meta: { code?: unknown } }).meta === 'object'
      ? String((error as { meta: { code?: unknown } }).meta.code ?? '')
      : '';

  if (code === 'P2002' || (code === 'P2010' && metaCode === '23505')) {
    return {
      status: 409,
      error: 'A course with that code already exists.',
      code: code === 'P2010' ? 'P2002' : code,
    };
  }
  if (code === 'P2003' || (code === 'P2010' && metaCode === '23503')) {
    return {
      status: 400,
      error: 'Selected school was not found. Refresh the page and choose a school again.',
      code: code === 'P2010' ? 'P2003' : code,
    };
  }
  if (code === 'P2025') {
    return {
      status: 404,
      error: 'The selected course or school could not be found.',
      code,
    };
  }
  if (code === 'P2022' || code === 'P2021') {
    const column = extractMissingColumnName(error);
    return {
      status: 500,
      error: column
        ? `Database schema is missing "${column}". Run your latest Prisma schema sync and try again.`
        : 'Database schema is out of date for courses. Run your latest Prisma schema sync and try again.',
      code,
    };
  }
  if (code === 'P1001' || code === 'P1002' || code === 'P1008' || code === 'P2024') {
    return {
      status: 503,
      error: 'Database is temporarily unreachable. Wait a moment and try again.',
      code,
    };
  }
  if (error instanceof Error && error.message.includes('Invalid `') && error.message.includes('Unknown argument')) {
    return {
      status: 500,
      error: 'Server database client is out of sync with the schema. Redeploy after running prisma generate.',
      code,
    };
  }
  return {
    status: 500,
    error: code ? `${fallbackMessage} (code: ${code})` : fallbackMessage,
    code,
  };
}
