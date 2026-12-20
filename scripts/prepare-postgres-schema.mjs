import { readdir, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const directory = new URL('../supabase/migrations/', import.meta.url);
const migrations = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort();
const ownerId = '00000000-0000-4000-8000-000000000001';

// The server must set vending.actor_id locally in each authenticated transaction.
const statements = [`create schema vending_private;
revoke all on schema vending_private from public;

create function vending_private.actor_id() returns uuid
language sql stable set search_path = pg_catalog
as $$ select nullif(current_setting('vending.actor_id', true), '')::uuid $$;
`];

export async function readPostgresMigration(name) {
  const source = await readFile(new URL(name, directory), 'utf8');
  const sql = source
    .replace(/^\s*begin;\s*\n/i, '')
    .replace(/\ncommit;\s*$/i, '')
    .replace(/^create function public\.handle_new_user\(\)[\s\S]*?^\$\$;/m, '')
    .replace(/^create trigger on_auth_user_created\b[^;]*;/m, '')
    .replace(/^\s*create policy\b[^;]*;/gim, '')
    .replace(/^\s*alter table [^;]* enable row level security;/gim, '')
    .replace(/^\s*grant\b[^;]* to authenticated;/gim, '')
    .replace(/ references auth\.users\(id\) on delete cascade/g, '')
    .replace(/references auth\.users\(id\)/g, 'references public.profiles(id)')
    .replace(/auth\.uid\(\)/g, 'vending_private.actor_id()');

  if (/\b(?:auth|storage)\.|\bto authenticated\b/i.test(sql)) {
    throw new Error(`Unsupported provider-specific SQL in ${name}`);
  }

  return sql.trim();
}

for (const name of migrations) {
  if (name.endsWith('_product_image_storage.sql')) continue;
  statements.push(`-- ${name}\n${await readPostgresMigration(name)}`);
}

statements.push(`insert into public.profiles (id, full_name, role)
values ('${ownerId}', 'Proprietário', 'administrator');

create table vending_private.passkeys (
  credential_id text primary key,
  public_key bytea not null,
  counter bigint not null check (counter >= 0),
  transports text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table vending_private.sessions (
  token_hash text primary key,
  expires_at timestamptz not null
);

create table vending_private.challenges (
  token_hash text primary key,
  challenge text not null,
  kind text not null check (kind in ('register', 'authenticate')),
  expires_at timestamptz not null
);

create table vending_private.product_images (
  id uuid primary key default gen_random_uuid(),
  mime_type text not null,
  contents bytea not null,
  created_at timestamptz not null default now()
);

revoke execute on all functions in schema public from public;`);

export const schemaSql = statements.join('\n\n');

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(`begin;\n${schemaSql}\ncommit;\n`);
}
