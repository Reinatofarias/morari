'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function LoginForm({ home }: { home: string }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setError(data.error || 'E-mail ou senha incorretos.');
        setLoading(false);
        return;
      }
      router.replace(home);
      router.refresh();
    } catch {
      setError('Não consegui falar com o servidor. Tente de novo.');
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-8 space-y-4">
      <label className="block">
        <span className="text-sm text-ice">E-mail</span>
        <input
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mt-1 w-full rounded-lg border border-surface-soft bg-surface px-4 py-3 text-base text-ice outline-none focus:border-gold"
        />
      </label>
      <label className="block">
        <span className="text-sm text-ice">Senha</span>
        <input
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1 w-full rounded-lg border border-surface-soft bg-surface px-4 py-3 text-base text-ice outline-none focus:border-gold"
        />
      </label>
      {error ? (
        <p role="alert" className="text-sm text-ice">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-lg bg-gold px-4 py-3 text-base font-semibold text-background disabled:opacity-60"
      >
        {loading ? 'Entrando...' : 'Entrar'}
      </button>
    </form>
  );
}
