import { readFile } from 'node:fs/promises';
import { Pool } from '@neondatabase/serverless';
import { schemaSql } from './prepare-postgres-schema.mjs';

if (process.argv.includes('--vercel-build') && process.env.VERCEL_ENV !== 'production') process.exit(0);

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required.');

const pool = new Pool({ connectionString, max: 1 });
let client;
try {
  client = await pool.connect();
  await client.query('begin');
  await client.query('select pg_advisory_xact_lock(307118490)');
  const { rows: [schema] } = await client.query("select to_regclass('vending_private.sessions') as sessions, to_regclass('public.machines') as machines");
  if (!schema.sessions && schema.machines) throw new Error('This database already contains a different vending schema.');
  if (!schema.sessions) {
    await client.query(schemaSql);
    console.log('Vending Manager schema initialized.');
  } else {
    const { rows: [{ present }] } = await client.query(`
      select exists (
        select 1 from pg_attribute
        where attrelid = 'public.products'::regclass
          and attname = 'has_volta' and not attisdropped
      ) as present
    `);
    if (!present) {
      await client.query("set local lock_timeout = '5s'");
      const migration = new URL('../supabase/migrations/202612180001_product_volta.sql', import.meta.url);
      await client.query(await readFile(migration, 'utf8'));
      console.log('Vending Manager VOLTA column added.');
    } else {
      console.log('Vending Manager schema already initialized.');
    }
  }
  await client.query('commit');
} catch (error) {
  if (client) await client.query('rollback').catch(() => undefined);
  throw error;
} finally {
  client?.release();
  await pool.end();
}
