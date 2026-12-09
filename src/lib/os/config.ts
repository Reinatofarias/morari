// Configurações do Matheus OS.
//
// Fuso do consultório: o Matheus atende de Rondônia (UTC-4). Fica configurável
// por variável de ambiente para não depender de mudança de código.
// A partir da Fase 1, todo horário novo é gravado em UTC e só é convertido para
// este fuso na hora de mostrar.
export const OS_TIMEZONE = process.env.OS_TIMEZONE?.trim() || 'America/Porto_Velho';

// Hosts em que o OS responde na raiz. Fora deles, o OS fica em /os.
const OS_HOST_PREFIXES = ['os.'];

export function isOsHost(host: string | null | undefined): boolean {
  if (!host) return false;
  const hostname = host.split(':')[0].toLowerCase();
  return OS_HOST_PREFIXES.some((prefix) => hostname.startsWith(prefix));
}

/** Prefixo das rotas do OS: '' no subdomínio, '/os' no domínio principal. */
export function osBaseForHost(host: string | null | undefined): '' | '/os' {
  return isOsHost(host) ? '' : '/os';
}

/** Monta o link de uma tela do OS respeitando o prefixo. */
export function osHref(base: '' | '/os', path: string): string {
  const clean = path === '/' ? '' : path;
  return `${base}${clean}` || '/';
}

/** Data de hoje (AAAA-MM-DD) num fuso. */
export function dateKeyInZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

// A agenda atual (antes da Fase 1) grava data e hora "de parede" no horário de Brasília.
export const LEGACY_AGENDA_ZONE = 'America/Sao_Paulo';

function offsetMinutes(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return Math.round((asUtc - instant.getTime()) / 60000);
}

/** Converte data + hora "de parede" de um fuso para o instante em UTC. */
export function wallTimeToUtc(dateKey: string, time: string, timeZone: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm));
  const first = new Date(guess.getTime() - offsetMinutes(guess, timeZone) * 60000);
  return new Date(guess.getTime() - offsetMinutes(first, timeZone) * 60000);
}

/** Hora (HH:MM) de um instante num fuso. */
export function timeInZone(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
    instant,
  );
}

/** Saudação conforme a hora no fuso do consultório. */
export function greetingFor(date: Date, timeZone: string): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(date),
  );
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

/** Data por extenso em português, ex.: "quarta-feira, 9 de dezembro". */
export function longDate(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
}
