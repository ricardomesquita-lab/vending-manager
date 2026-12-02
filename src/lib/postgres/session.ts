import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { database } from './connection';

const cookie = 'vending_session';
const duration = 60 * 60 * 24 * 30;

export function tokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export async function hasSession() {
  const token = (await cookies()).get(cookie)?.value;
  if (!token || !process.env.DATABASE_URL) return false;
  const sql = database();
  const rows = await sql`select 1 from vending_private.sessions where token_hash = ${tokenHash(token)} and expires_at > now()`;
  return rows.length === 1;
}

export async function openSession() {
  const token = randomBytes(32).toString('base64url');
  const sql = database();
  await sql`insert into vending_private.sessions (token_hash, expires_at) values (${tokenHash(token)}, now() + ${duration} * interval '1 second')`;
  (await cookies()).set(cookie, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: duration });
}

export async function closeSession() {
  const jar = await cookies();
  const token = jar.get(cookie)?.value;
  if (token && process.env.DATABASE_URL) {
    const sql = database();
    await sql`delete from vending_private.sessions where token_hash = ${tokenHash(token)}`;
  }
  jar.delete(cookie);
}
