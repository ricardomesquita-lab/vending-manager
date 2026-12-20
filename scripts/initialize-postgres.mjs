import { readFile } from 'node:fs/promises';
import { Pool } from '@neondatabase/serverless';
import { readPostgresMigration, schemaSql } from './prepare-postgres-schema.mjs';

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
    const pending = [
      ['has_volta', '202612180001_product_volta.sql'],
      ['removed_at', '202612190001_product_removal.sql'],
    ];
    await client.query("set local lock_timeout = '5s'");
    for (const [column, filename] of pending) {
      const { rows: [{ present }] } = await client.query(`
        select exists (
          select 1 from pg_attribute
          where attrelid = 'public.products'::regclass
            and attname = $1 and not attisdropped
        ) as present
      `, [column]);
      if (!present) {
        const migration = new URL(`../supabase/migrations/${filename}`, import.meta.url);
        await client.query(await readFile(migration, 'utf8'));
        console.log(`Vending Manager schema updated: ${column}.`);
      }
    }
    const { rows: [{ present: clearsCountedSlots }] } = await client.query(
      "select to_regprocedure('public.clear_counted_machine_slots()') is not null as present"
    );
    if (!clearsCountedSlots) {
      const migration = new URL('../supabase/migrations/202612190004_clear_counted_machine_slots.sql', import.meta.url);
      await client.query(await readFile(migration, 'utf8'));
    }
    const { rows: [{ present: directStockCorrection }] } = await client.query(
      "select to_regprocedure('public.correct_direct_stock(uuid,uuid,integer,integer)') is not null as present"
    );
    if (!directStockCorrection) {
      const migration = new URL('../supabase/migrations/202612200001_direct_stock_correction.sql', import.meta.url);
      await client.query(await readFile(migration, 'utf8'));
    }
    const { rows: [{ present: usesMachineSalePrice }] } = await client.query(
      "select position('public.machine_product_prices' in pg_get_functiondef('public.register_sale(uuid,date,jsonb,uuid)'::regprocedure)) > 0 as present"
    );
    if (usesMachineSalePrice) {
      await client.query(await readPostgresMigration('202612200002_use_product_sale_price.sql'));
    }
    // These idempotent data migrations preserve existing stock and assignments.
    for (const filename of [
      '202612190002_brown_machine_slot_28.sql',
      '202612190003_reactivate_brown_machine_slot_27.sql',
      '202612190005_product_category_gomas.sql',
    ]) {
      const migration = new URL(`../supabase/migrations/${filename}`, import.meta.url);
      await client.query(await readFile(migration, 'utf8'));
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
