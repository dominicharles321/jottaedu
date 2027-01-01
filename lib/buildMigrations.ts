export interface MigrationEnv {
  DATABASE_URL?: string;
  DIRECT_URL?: string;
  VERCEL?: string;
  RUN_MIGRATIONS?: string;
  SKIP_DB_MIGRATIONS?: string;
}

export function shouldRunPrismaMigrations(env: MigrationEnv): {
  run: boolean;
  reason: string;
  databaseUrl?: string;
} {
  const skip = (env.SKIP_DB_MIGRATIONS ?? '').trim().toLowerCase();
  if (skip === '1' || skip === 'true' || skip === 'yes') {
    return { run: false, reason: 'SKIP_DB_MIGRATIONS is enabled' };
  }

  const explicitRun = (env.RUN_MIGRATIONS ?? '').trim().toLowerCase();
  const isVercel = (env.VERCEL ?? '').trim() === '1';
  if (!isVercel && explicitRun !== '1' && explicitRun !== 'true') {
    return { run: false, reason: 'not a Vercel deploy (set RUN_MIGRATIONS=1 to opt in)' };
  }

  const directUrl = (env.DIRECT_URL ?? '').trim();
  const pooledUrl = (env.DATABASE_URL ?? '').trim();
  const targetUrl = directUrl || pooledUrl;

  if (!targetUrl) {
    return { run: false, reason: 'DATABASE_URL is not set' };
  }

  if (!/^postgres(ql)?:\/\//i.test(targetUrl)) {
    return { run: false, reason: 'database URL is not a PostgreSQL URL' };
  }

  const isPgBouncer =
    /[?&]pgbouncer=true(&|$)/i.test(targetUrl) || /:6543(\/|\?|$)/.test(targetUrl);
  if (isPgBouncer) {
    return {
      run: false,
      reason: 'pooler URL detected (pgbouncer/6543) — set DIRECT_URL or run npm run db:migrate with a direct Postgres connection',
    };
  }

  return { run: true, reason: 'direct PostgreSQL URL detected', databaseUrl: targetUrl };
}
