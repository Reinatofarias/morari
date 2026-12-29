'use client';

import { GUIDE, type GuideChapterId, type GuidePosition } from '@/lib/os/guide';

// Posição do guia fica na aba (sobrevive à troca de tela e a recarregar).
// Capítulos vistos ficam no aparelho.
const POSITION = 'os-guia';
const DONE = 'os-guia-feitos';
const SEEN = 'os-guia-visto';

type State = { position: GuidePosition | null; done: GuideChapterId[]; seen: boolean };
const SERVER: State = { position: null, done: [], seen: true };
let state: State | null = null;
const listeners = new Set<() => void>();

function read(): State {
  try {
    const raw = JSON.parse(sessionStorage.getItem(POSITION) ?? 'null') as GuidePosition | null;
    const valid = raw && GUIDE.find((c) => c.id === raw.chapter)?.steps[raw.step] ? raw : null;
    const done = JSON.parse(localStorage.getItem(DONE) ?? '[]') as unknown;
    return { position: valid, done: Array.isArray(done) ? done.filter((d) => GUIDE.some((c) => c.id === d)) : [], seen: localStorage.getItem(SEEN) === '1' };
  } catch {
    return SERVER;
  }
}

function set(patch: Partial<State>) {
  state = { ...getState(), ...patch };
  try {
    if (state.position) sessionStorage.setItem(POSITION, JSON.stringify(state.position));
    else sessionStorage.removeItem(POSITION);
    localStorage.setItem(DONE, JSON.stringify(state.done));
    if (state.seen) localStorage.setItem(SEEN, '1');
  } catch {}
  listeners.forEach((cb) => cb());
}

export function getState(): State {
  return (state ??= read());
}
export const getServerState = () => SERVER;
export function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export const startGuide = (chapter: GuideChapterId, all = false) => set({ position: { chapter, step: 0, all }, seen: true });
export const moveGuide = (position: GuidePosition) => set({ position });
export const closeGuide = () => set({ position: null });
export const dismissWelcome = () => set({ seen: true });
export function markDone(chapter: GuideChapterId) {
  const { done } = getState();
  if (!done.includes(chapter)) set({ done: [...done, chapter] });
}
