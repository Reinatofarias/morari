'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { Button } from '@/components/os/ui';
import { BRAND } from '@/lib/os/brand';
import { osHref } from '@/lib/os/config';
import { GUIDE, isOnStepPath, nextPosition, previousPosition, type GuidePosition, type GuideTarget } from '@/lib/os/guide';
import { closeGuide, dismissWelcome, getServerState, getState, markDone, moveGuide, startGuide, subscribe } from './store';

type Base = '' | '/os';
type Rect = { x: number; y: number; w: number; h: number };

const visible = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

function findTarget(target: GuideTarget, base: Base): Element | null {
  if ('nav' in target) {
    const href = osHref(base, target.nav);
    return [...document.querySelectorAll('aside a, header a, nav a')].find((a) => a.getAttribute('href') === href && visible(a)) ?? null;
  }
  if ('css' in target) return [...document.querySelectorAll(`main ${target.css}`)].find(visible) ?? null;
  const title = [...document.querySelectorAll('main h2')].find((h) => h.textContent?.trim().startsWith(target.card) && visible(h));
  return title?.closest('section') ?? null;
}

function measure(el: Element): Rect | null {
  const r = el.getBoundingClientRect();
  const pad = 6;
  const x = Math.max(4, r.left - pad);
  const y = Math.max(4, r.top - pad);
  const w = Math.min(innerWidth - 4, r.right + pad) - x;
  const h = Math.min(innerHeight - 4, r.bottom + pad) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

/** Onde pôr o cartão: ao lado do destaque se couber, senão no lado com mais espaço. */
function place(rect: Rect | null, w: number, h: number) {
  const gap = 14;
  const clampX = (x: number) => Math.min(Math.max(12, x), innerWidth - w - 12);
  const clampY = (y: number) => Math.min(Math.max(12, y), innerHeight - h - 12);
  if (!rect) return { left: clampX((innerWidth - w) / 2), top: clampY((innerHeight - h) / 2) };
  if (innerWidth >= 768) {
    if (rect.x + rect.w + gap + w <= innerWidth - 12) return { left: rect.x + rect.w + gap, top: clampY(rect.y) };
    if (rect.x - gap - w >= 12) return { left: rect.x - gap - w, top: clampY(rect.y) };
  }
  if (rect.y + rect.h + gap + h <= innerHeight - 12) return { left: clampX(rect.x), top: rect.y + rect.h + gap };
  if (rect.y - gap - h >= 12) return { left: clampX(rect.x), top: rect.y - gap - h };
  return { left: clampX(innerWidth), top: clampY(innerHeight) };
}

export function GuideTour({ base }: { base: Base }) {
  const { position, seen } = useSyncExternalStore(subscribe, getState, getServerState);
  const pathname = usePathname() ?? '';
  if (position) return <Tour key={`${position.chapter}-${position.step}`} position={position} base={base} />;
  if (!seen && isOnStepPath(osHref(base, '/'), pathname, '')) return <Welcome />;
  return null;
}

function Welcome() {
  return (
    <section
      aria-label="Convite para o guia"
      className="fixed inset-x-4 bottom-24 z-40 rounded-xl border border-surface-soft bg-surface p-5 md:inset-x-auto md:bottom-6 md:right-6 md:w-[360px]"
      style={{ boxShadow: 'var(--os-shadow-lg)' }}
    >
      <h2 className="text-base font-semibold tracking-tight text-ice">Quer conhecer o {BRAND.name}?</h2>
      <p className="mt-1.5 text-sm text-muted-light">O guia mostra cada tela, passo a passo. Ele também fica no menu, em Como usar.</p>
      <div className="mt-4 flex gap-2">
        <Button type="button" onClick={() => startGuide('inicio', true)}>
          Começar o guia
        </Button>
        <Button type="button" variant="ghost" onClick={dismissWelcome}>
          Agora não
        </Button>
      </div>
    </section>
  );
}

function Tour({ position, base }: { position: GuidePosition; base: Base }) {
  const router = useRouter();
  const chapter = GUIDE.find((c) => c.id === position.chapter)!;
  const step = chapter.steps[position.step];
  const [rect, setRect] = useState<Rect | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const next = nextPosition(position);
  const previous = previousPosition(position);

  const forward = useCallback(() => {
    if (!next || next.chapter !== position.chapter) markDone(position.chapter);
    if (next) moveGuide(next);
    else closeGuide();
  }, [next, position.chapter]);

  // Abre a tela do passo e acompanha a parte em destaque enquanto ela carrega, rola ou muda.
  useEffect(() => {
    const href = osHref(base, step.path);
    const there = () => isOnStepPath(href, location.pathname, location.search);
    if (!there()) router.push(href);
    let scrolled = false;
    let last = '';
    const tick = () => {
      const el = step.target && there() ? findTarget(step.target, base) : null;
      if (el && !scrolled) {
        scrolled = true;
        const tall = el.getBoundingClientRect().height > innerHeight * 0.55;
        if (!('nav' in step.target!)) {
          if (tall) scrollTo({ top: scrollY + el.getBoundingClientRect().top - 80, behavior: 'instant' });
          else el.scrollIntoView({ block: 'center', behavior: 'instant' });
        }
      }
      const r = el ? measure(el) : null;
      const key = JSON.stringify(r);
      if (key !== last) {
        last = key;
        setRect(r);
      }
    };
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 150);
    addEventListener('scroll', tick, { passive: true });
    addEventListener('resize', tick);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      removeEventListener('scroll', tick);
      removeEventListener('resize', tick);
    };
  }, [base, router, step]);

  useLayoutEffect(() => {
    const update = () => {
      const c = card.current;
      if (c) setPos(place(rect, c.offsetWidth, c.offsetHeight));
    };
    update();
    addEventListener('resize', update);
    return () => removeEventListener('resize', update);
  }, [rect]);

  useEffect(() => {
    card.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeGuide();
      else if (e.key === 'ArrowRight') forward();
      else if (e.key === 'ArrowLeft' && previous) moveGuide(previous);
      else if (e.key === 'Tab') {
        // O foco fica no cartão: a tela por trás está só em exibição.
        const items = [...(card.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])];
        const i = items.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
      } else return;
      if (e.key !== 'Tab') e.preventDefault();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [forward, previous]);

  return (
    <div className="fixed inset-0 z-[60]">
      {rect ? (
        <div
          aria-hidden
          data-guide-highlight
          className="absolute rounded-xl border-2 border-gold"
          style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, boxShadow: '0 0 0 9999px rgb(8 9 11 / 0.6)' }}
        />
      ) : (
        <div aria-hidden className="absolute inset-0" style={{ background: 'rgb(8 9 11 / 0.6)' }} />
      )}
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="guia-titulo"
        aria-describedby="guia-texto"
        tabIndex={-1}
        className="absolute w-[min(360px,calc(100vw-24px))] rounded-xl border border-surface-soft bg-surface p-5 outline-none"
        style={{ boxShadow: 'var(--os-shadow-lg)', visibility: pos ? 'visible' : 'hidden', ...(pos ?? { left: 0, top: 0 }) }}
      >
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-medium text-muted-light">
            {chapter.title}, passo {position.step + 1} de {chapter.steps.length}
          </p>
          <button
            type="button"
            onClick={closeGuide}
            aria-label="Fechar o guia"
            className="-mr-2 -mt-2 grid h-9 w-9 shrink-0 place-items-center rounded-md text-muted-light transition-colors hover:bg-surface-soft/50 hover:text-ice"
          >
            <X aria-hidden className="h-4 w-4" />
          </button>
        </div>
        <h2 id="guia-titulo" className="mt-1 text-lg font-semibold leading-snug tracking-tight text-ice">
          {step.title}
        </h2>
        <p id="guia-texto" className="mt-2 text-sm leading-relaxed text-muted-light">
          {step.text}
        </p>
        <div className="mt-5 flex items-center justify-between gap-2">
          <Button type="button" variant="ghost" disabled={!previous} onClick={() => previous && moveGuide(previous)}>
            <ArrowLeft aria-hidden className="h-4 w-4" />
            Voltar
          </Button>
          <Button type="button" onClick={forward}>
            {next ? 'Próximo' : 'Concluir'}
            {next ? <ArrowRight aria-hidden className="h-4 w-4" /> : null}
          </Button>
        </div>
      </div>
    </div>
  );
}
