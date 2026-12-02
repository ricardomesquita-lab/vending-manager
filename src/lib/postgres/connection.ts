import { neon } from '@neondatabase/serverless';

export const OWNER_ID = '00000000-0000-4000-8000-000000000001';

export function database() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('A base de dados ainda não está configurada.');
  return neon(url);
}
