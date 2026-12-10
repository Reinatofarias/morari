'use client';

import { useEffect, useMemo, useState } from 'react';

type Slot = { start: string; date: string; time: string };
type SlotsResponse = { status: 'aberto' | 'fechado' | 'atualizando'; slots: Slot[] };

const dayLabel = (key: string) =>
  new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' })
    .format(new Date(`${key}T12:00:00Z`))
    .replace('.', '');

function newKey() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

async function fetchSlots(): Promise<SlotsResponse> {
  try {
    const res = await fetch('/api/os/public/slots?days=21', { cache: 'no-store' });
    return (await res.json()) as SlotsResponse;
  } catch {
    return { status: 'atualizando', slots: [] };
  }
}

export function PublicBooking() {
  const [data, setData] = useState<SlotsResponse | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [name, setName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [key] = useState(newKey);

  function apply(json: SlotsResponse) {
    setData(json);
    setDay(json.slots[0]?.date ?? null);
  }

  function load() {
    setData(null);
    fetchSlots().then(apply);
  }

  useEffect(() => {
    let alive = true;
    fetchSlots().then((json) => {
      if (alive) apply(json);
    });
    return () => {
      alive = false;
    };
  }, []);

  const days = useMemo(() => [...new Set((data?.slots ?? []).map((s) => s.date))], [data]);
  const times = (data?.slots ?? []).filter((s) => s.date === day);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!slot) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/os/public/book', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ start: slot.start, name, whatsapp, consent, key, website }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string; when?: string };
      if (json.ok) setDone(json.when ?? `${dayLabel(slot.date)} às ${slot.time}`);
      else {
        setError(json.error ?? 'Não foi possível agendar.');
        if (res.status === 409) {
          setSlot(null);
          load();
        }
      }
    } catch {
      setError('Sem conexão. Tente de novo.');
    } finally {
      setSending(false);
    }
  }

  const box = 'rounded-2xl border border-white/10 bg-background/80 p-6 backdrop-blur';
  const input = 'w-full rounded-lg border border-white/15 bg-background/60 px-3 py-2.5 text-ice placeholder:text-muted focus:border-gold focus:outline-none';

  if (done) {
    return (
      <div className={box}>
        <p className="text-xs uppercase tracking-[0.25em] text-gold">Agendado</p>
        <h2 className="mt-3 font-display text-2xl text-ice">{done}</h2>
        <p className="mt-3 text-sm text-muted-light">Você vai receber a confirmação e o link da sessão pelo WhatsApp. Se precisar remarcar, é só responder por lá.</p>
      </div>
    );
  }

  if (!data) return <div className={`${box} text-sm text-muted-light`}>Carregando horários…</div>;

  if (data.status !== 'aberto' || data.slots.length === 0) {
    return (
      <div className={box}>
        <p className="text-sm text-ice">
          {data.status === 'fechado'
            ? 'O agendamento online está pausado no momento.'
            : data.status === 'atualizando'
              ? 'A agenda está sendo atualizada. Tente de novo em alguns minutos.'
              : 'Nenhum horário livre nas próximas semanas.'}
        </p>
        <p className="mt-2 text-sm text-muted-light">Se preferir, fale pelo WhatsApp do site.</p>
        {data.status === 'atualizando' ? (
          <button onClick={load} className="mt-4 rounded-lg border border-white/15 px-4 py-2 text-sm text-ice hover:border-gold">
            Tentar de novo
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className={`${box} space-y-5`}>
      <div>
        <p className="mb-2 text-xs uppercase tracking-[0.2em] text-muted-light">1. Dia</p>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {days.map((d) => (
            <button
              type="button"
              key={d}
              onClick={() => {
                setDay(d);
                setSlot(null);
              }}
              className={`shrink-0 rounded-lg border px-3 py-2 text-sm capitalize ${day === d ? 'border-gold bg-gold/15 text-ice' : 'border-white/15 text-muted-light hover:text-ice'}`}
            >
              {dayLabel(d)}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs uppercase tracking-[0.2em] text-muted-light">2. Horário (horário de Rondônia)</p>
        <div className="grid grid-cols-4 gap-2">
          {times.map((t) => (
            <button
              type="button"
              key={t.start}
              onClick={() => setSlot(t)}
              className={`rounded-lg border py-2 text-sm tabular-nums ${slot?.start === t.start ? 'border-gold bg-gold text-background' : 'border-white/15 text-ice hover:border-gold/60'}`}
            >
              {t.time}
            </button>
          ))}
        </div>
      </div>

      {slot ? (
        <div className="space-y-3">
          <p className="text-xs uppercase tracking-[0.2em] text-muted-light">3. Seus dados</p>
          <input className={input} placeholder="Nome" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
          <input className={input} placeholder="WhatsApp com DDD" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} required inputMode="tel" autoComplete="tel" />
          <input tabIndex={-1} aria-hidden className="hidden" value={website} onChange={(e) => setWebsite(e.target.value)} name="website" autoComplete="off" />
          <label className="flex items-start gap-2 text-xs text-muted-light">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 accent-[var(--color-gold)]" required />
            Autorizo o uso do meu nome e WhatsApp para confirmar e lembrar este agendamento, conforme a política de privacidade.
          </label>
          {error ? <p className="text-sm text-rose-300">{error}</p> : null}
          <button disabled={sending} className="w-full rounded-lg bg-gold py-3 font-medium text-background hover:bg-gold-soft disabled:opacity-60">
            {sending ? 'Agendando…' : `Agendar ${dayLabel(slot.date)} às ${slot.time}`}
          </button>
        </div>
      ) : error ? (
        <p className="text-sm text-rose-300">{error}</p>
      ) : null}
    </form>
  );
}
