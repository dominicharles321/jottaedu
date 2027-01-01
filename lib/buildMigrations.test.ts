import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldRunPrismaMigrations } from './buildMigrations';

test('skips migrations outside Vercel unless RUN_MIGRATIONS=1', () => {
  assert.equal(
    shouldRunPrismaMigrations({
      DATABASE_URL: 'postgresql://user:pass@host:5432/jotta',
    }).run,
    false
  );
  assert.equal(
    shouldRunPrismaMigrations({
      DATABASE_URL: 'postgresql://user:pass@host:5432/jotta',
      RUN_MIGRATIONS: '1',
    }).run,
    true
  );
});

test('skips migrations when DATABASE_URL is unset or non-PostgreSQL', () => {
  assert.equal(shouldRunPrismaMigrations({ VERCEL: '1' }).run, false);
  assert.equal(
    shouldRunPrismaMigrations({ VERCEL: '1', DATABASE_URL: 'file:./dev.db' }).run,
    false
  );
});

test('skips migrations when SKIP_DB_MIGRATIONS is enabled', () => {
  assert.equal(
    shouldRunPrismaMigrations({
      VERCEL: '1',
      DATABASE_URL: 'postgresql://user:pass@host:5432/jotta',
      SKIP_DB_MIGRATIONS: '1',
    }).run,
    false
  );
});

test('skips PgBouncer transaction pooler URLs unless DIRECT_URL is provided', () => {
  assert.equal(
    shouldRunPrismaMigrations({
      VERCEL: '1',
      DATABASE_URL: 'postgresql://user:pass@pooler.example.com:6543/postgres?pgbouncer=true',
    }).run,
    false
  );
  const withDirect = shouldRunPrismaMigrations({
    VERCEL: '1',
    DATABASE_URL: 'postgresql://user:pass@pooler.example.com:6543/postgres?pgbouncer=true',
    DIRECT_URL: 'postgresql://user:pass@db.example.com:5432/postgres',
  });
  assert.equal(withDirect.run, true);
  assert.equal(withDirect.databaseUrl, 'postgresql://user:pass@db.example.com:5432/postgres');
});

test('runs migrations on Vercel with a direct PostgreSQL URL', () => {
  assert.equal(
    shouldRunPrismaMigrations({
      VERCEL: '1',
      DATABASE_URL: 'postgresql://user:pass@host:5432/jotta?sslmode=require',
    }).run,
    true
  );
});
