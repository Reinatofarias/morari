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
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      <label className="block">
        <span className="text-xs font-medium text-muted-light">E-mail</span>
        <input
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mt-1.5 h-10 w-full rounded-lg border border-surface-soft bg-background px-3 text-sm text-ice outline-none transition-colors focus:border-gold focus:ring-2 focus:ring-gold/20"
        />
      </label>
      <label className="block">
        <span className="text-xs font-medium text-muted-light">Senha</span>
        <input
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1.5 h-10 w-full rounded-lg border border-surface-soft bg-background px-3 text-sm text-ice outline-none transition-colors focus:border-gold focus:ring-2 focus:ring-gold/20"
        />
      </label>
      {error ? (
        <p role="alert" className="rounded-lg border border-rose-400/40 bg-rose-400/10 px-3 py-2 text-sm text-rose-100">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={loading}
        className="h-10 w-full rounded-lg bg-gold px-4 text-sm font-semibold text-background os-shadow transition-colors hover:bg-gold-soft disabled:opacity-60"
      >
        {loading ? 'Entrando...' : 'Entrar'}
      </button>
    </form>
  );
}
