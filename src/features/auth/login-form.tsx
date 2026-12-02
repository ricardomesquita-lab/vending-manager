"use client";

import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { useState } from 'react';

async function passkeyRequest(payload: object) {
  const response = await fetch('/auth/passkey', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'Não foi possível continuar.');
  return data;
}

export function LoginForm({ setup, addKey }: { setup: boolean; addKey: boolean }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const registration = setup || addKey;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const kind = registration ? 'register' : 'authenticate';
      const optionsJSON = await passkeyRequest({ kind, step: 'begin', ...(setup ? { code } : {}) });
      const response = registration ? await startRegistration({ optionsJSON }) : await startAuthentication({ optionsJSON });
      await passkeyRequest({ kind, step: 'finish', response });
      window.location.replace('/dashboard');
    } catch (failure) {
      setError(failure instanceof Error && failure.name !== 'NotAllowedError' ? failure.message : 'A operação foi cancelada ou a chave não está disponível.');
      setPending(false);
    }
  }

  return (
    <form className="mt-7 space-y-5" onSubmit={submit}>
      {setup && <label className="block text-sm font-medium">Código de configuração
        <input required type="password" autoComplete="off" value={code} onChange={(event) => setCode(event.target.value)} className="mt-2 h-12 w-full rounded-xl border border-[var(--line)] px-4" />
      </label>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button disabled={pending} className="h-12 w-full rounded-xl bg-[var(--brand)] font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">
        {pending ? 'A validar…' : registration ? 'Criar chave de acesso' : 'Entrar com chave de acesso'}
      </button>
    </form>
  );
}
