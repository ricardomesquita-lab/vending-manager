import { randomBytes, timingSafeEqual } from 'node:crypto';
import {
  generateAuthenticationOptions, generateRegistrationOptions,
  verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { database } from '@/lib/postgres/connection';
import { hasSession, openSession, tokenHash } from '@/lib/postgres/session';

const challengeCookie = 'vending_passkey_challenge';
const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' as const, path: '/auth/passkey', maxAge: 300 };

function originFor(request: Request) {
  const configured = process.env.VENDING_ORIGIN ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined);
  const origin = new URL(configured ?? 'http://localhost:3000');
  if (request.headers.get('origin') !== origin.origin) throw new Error('Origem inválida.');
  return origin;
}

function validSetupCode(code: unknown) {
  const configured = process.env.VENDING_SETUP_CODE_HASH;
  if (typeof code !== 'string' || !configured || !/^[0-9a-f]{64}$/.test(configured)) return false;
  return timingSafeEqual(Buffer.from(tokenHash(code), 'hex'), Buffer.from(configured, 'hex'));
}

export async function POST(request: Request) {
  try {
    const origin = originFor(request);
    const input = await request.json();
    const sql = database();
    const jar = await cookies();
    const kind = input.kind;
    if (kind !== 'register' && kind !== 'authenticate') return NextResponse.json({ error: 'Operação inválida.' }, { status: 400 });

    if (input.step === 'begin') {
      const ownerSession = kind === 'register' && await hasSession();
      if (kind === 'register' && !ownerSession) {
        const keys = await sql`select 1 from vending_private.passkeys limit 1`;
        if (keys.length || !validSetupCode(input.code)) {
          return NextResponse.json({ error: 'O código de configuração é inválido ou a primeira chave já foi registada.' }, { status: 403 });
        }
      }
      const options = kind === 'register'
        ? await generateRegistrationOptions({ rpName: 'Vending Manager', rpID: origin.hostname, userName: 'Proprietário', userID: new TextEncoder().encode('vending-owner'), authenticatorSelection: { residentKey: 'required', userVerification: 'required' } })
        : await generateAuthenticationOptions({ rpID: origin.hostname, userVerification: 'required' });
      const token = randomBytes(32).toString('base64url');
      await sql.transaction([
        sql`delete from vending_private.challenges where expires_at <= now()`,
        sql`insert into vending_private.challenges (token_hash, challenge, kind, expires_at) values (${tokenHash(token)}, ${options.challenge}, ${kind}, now() + interval '5 minutes')`,
      ]);
      jar.set(challengeCookie, token, cookieOptions);
      return NextResponse.json(options);
    }

    const token = jar.get(challengeCookie)?.value;
    if (input.step !== 'finish' || !token) throw new Error('Pedido expirado.');
    jar.set(challengeCookie, '', { ...cookieOptions, maxAge: 0 });
    const [pending] = await sql`delete from vending_private.challenges where token_hash = ${tokenHash(token)} and kind = ${kind} and expires_at > now() returning challenge`;
    if (!pending) throw new Error('Pedido expirado.');

    if (kind === 'register') {
      const result = await verifyRegistrationResponse({ response: input.response, expectedChallenge: pending.challenge, expectedOrigin: origin.origin, expectedRPID: origin.hostname, requireUserVerification: true });
      if (!result.verified || !result.registrationInfo) throw new Error('Chave inválida.');
      const { id, publicKey, counter, transports } = result.registrationInfo.credential;
      const ownerSession = await hasSession();
      const [, inserted] = await sql.transaction([
        sql`lock table vending_private.passkeys in share row exclusive mode`,
        sql`insert into vending_private.passkeys (credential_id, public_key, counter, transports)
            select ${id}, decode(${Buffer.from(publicKey).toString('base64')}, 'base64'), ${counter}, ${transports ?? []}::text[]
            where ${ownerSession} or not exists (select 1 from vending_private.passkeys)
            on conflict do nothing returning credential_id`,
      ]);
      if (!inserted.length) throw new Error('A chave inicial já foi registada.');
    } else {
      const [key] = await sql`select credential_id, encode(public_key, 'base64') as public_key, counter, transports from vending_private.passkeys where credential_id = ${input.response?.id ?? ''}`;
      if (!key) throw new Error('Chave desconhecida.');
      const result = await verifyAuthenticationResponse({ response: input.response, expectedChallenge: pending.challenge, expectedOrigin: origin.origin, expectedRPID: origin.hostname, requireUserVerification: true,
        credential: { id: key.credential_id, publicKey: Buffer.from(key.public_key, 'base64'), counter: Number(key.counter), transports: key.transports },
      });
      if (!result.verified) throw new Error('Chave inválida.');
      const updated = await sql`update vending_private.passkeys set counter = ${result.authenticationInfo.newCounter} where credential_id = ${key.credential_id} and counter = ${key.counter} returning credential_id`;
      if (!updated.length) throw new Error('A chave já foi utilizada.');
    }

    await openSession();
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Passkey verification failed', error instanceof Error ? error.message : 'unknown error');
    return NextResponse.json({ error: 'Não foi possível validar a chave de acesso. Volta a tentar.' }, { status: 400 });
  }
}
